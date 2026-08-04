/**
 * ABONELIK BILLING SİSTEMİ — Davranış Özeti
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 2 SATIN ALMA MODELİ
 *
 *  1) ONE-TIME (peşin): "1500₺ × 3 ay" → tek seferde tüm para alınır
 *     - endDate = today + 3 ay (sabit)
 *     - İptal → endDate korunur, expire job o günde EXPIRED yapar
 *     - Mevcut abonelikte kalan gün varsa: yeni N ay onun üstüne eklenir
 *       (PAID DAYS KAYBOLMAZ)
 *
 *  2) RECURRING (aylık): "500₺ × 3 ay" → Stripe her ay çeker
 *     - İlk endDate = stripe.current_period_end (≈ 1 ay)
 *     - Her başarılı webhook ödemesi endDate'i bir ay uzatır
 *     - Stripe cancel_at = +3 ay → 3. aydan sonra otomatik durur
 *     - Manuel iptal → cancel_at_period_end=true, endDate sabit
 *     - PAID DAYS KORUMA: var olan abonelikte kalan gün varsa, ilk endDate
 *       max(existing.endDate, stripe.period_end) ile başlar
 *
 * STATUS MAKINESİ
 *
 *  ACTIVE   → kullanılabilir, recurring ise her ay çekilecek
 *  CANCELLED → bir daha çekilmeyecek ama paid period sonuna kadar erişim
 *  EXPIRED  → erişim kapalı, business.isActive=false
 *
 *  Geçişler:
 *   - ACTIVE   + cancel()        → CANCELLED (endDate sabit)
 *   - ACTIVE   + endDate < now   → EXPIRED  (expireOverdue job)
 *   - CANCELLED + endDate < now  → EXPIRED  (expireOverdue job)
 *   - CANCELLED + reactivate()   → ACTIVE   (endDate > now ise)
 *
 * KRİTİK KURAL — PAID DAYS KAYBOLMAZ
 *
 *  Hiçbir koşulda, kullanıcının parasını verdiği gün/hafta/ay silinmez.
 *  Bu, hem one-time hem recurring hem cancel hem reactivate akışlarında
 *  test edilmesi gereken aksiyom.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { prisma } from '@appointly/database';
import {
  SubscriptionPlan,
  SubscriptionStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentProvider,
  SubscriptionSource,
} from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { getStripe } from '../../lib/payment/stripe.client.js';
import { IyzicoPaymentProvider } from '../../lib/payment/iyzico.provider.js';
import { addCalendarMonths, planMonthsForKey } from './subscription-policy.js';

export interface CreateSubscriptionInput {
  businessId: string;
  plan: SubscriptionPlan;
  price: number;
  method: PaymentMethod;
  customMonths?: number;
  provider?: PaymentProvider;
  providerPaymentId?: string;
  stripePaymentIntentId?: string;
  stripeSessionId?: string;
  isRecurring?: boolean;
  stripeSubscriptionId?: string;
  stripeCustomerId?: string;
}

export class SubscriptionsService {
  // Ödeme geçmişi artık panelde gösterilmiyor (admin panelinden okunuyor), ama
  // `payments` alanı response'tan TAMAMEN kaldırılamaz: mağazadaki eski mobil
  // build'ler `sub.payments.length` okuyor ve alan yoksa abonelik ekranı
  // çöküyor. runtimeVersion policy'si appVersion olduğu için o build'ler OTA
  // güncellemesi de alamıyor. Alan kalsın, ama sınırsız büyümesin.
  async getByBusiness(businessId: string) {
    return prisma.subscription.findUnique({
      where: { businessId },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 24 },
      },
    });
  }

  async create(input: CreateSubscriptionInput) {
    const business = await prisma.business.findUnique({
      where: { id: input.businessId },
      include: { subscription: true },
    });

    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    const months =
      input.plan === SubscriptionPlan.CUSTOM
        ? (input.customMonths ?? 1)
        : planMonthsForKey(input.plan);

    const startDate = new Date();

    // KRİTİK BILLING KURALI:
    // Kullanıcının ödediği günler hiçbir koşulda KAYBOLMAZ.
    //
    // Yeni abonelik satın alınırken:
    //  - existing.endDate gelecekteyse (henüz para verdiği gün var)
    //    → status ne olursa olsun (ACTIVE veya CANCELLED) o tarihten uzat
    //  - existing yok veya endDate geçmişse (EXPIRED durum)
    //    → bugünden başlat
    //
    // Örnek: 3 aylık alıp 1 ay sonra iptal eden kullanıcı, geri kalan 2 ay
    // boyunca 1 aylık satın alırsa → toplam 3 ay (2 kalan + 1 yeni) olur.
    const existing = business.subscription;
    const hasPaidPeriodRemaining =
      existing &&
      existing.status !== SubscriptionStatus.EXPIRED &&
      existing.endDate > startDate;

    const baseDate = hasPaidPeriodRemaining
      ? new Date(existing!.endDate)
      : new Date(startDate);

    const endDate = addCalendarMonths(baseDate, months);

    const paymentProvider = input.provider ?? PaymentProvider.IYZICO;
    const subscriptionSource = paymentProvider === PaymentProvider.APPLE
      ? SubscriptionSource.APPLE
      : paymentProvider === PaymentProvider.GOOGLE_PLAY
        ? SubscriptionSource.GOOGLE_PLAY
      : paymentProvider === PaymentProvider.IYZICO
        ? SubscriptionSource.IYZICO
        : paymentProvider === PaymentProvider.TAMI
          ? SubscriptionSource.TAMI
          : SubscriptionSource.IYZICO;
    const providerPaymentId =
      input.providerPaymentId ?? input.stripeSessionId ?? input.stripePaymentIntentId;
    const stripePaymentId = input.stripeSessionId ?? input.stripePaymentIntentId;

    if (business.subscription) {
      const updated = await prisma.subscription.update({
        where: { businessId: input.businessId },
        data: {
          plan: input.plan,
          status: SubscriptionStatus.ACTIVE,
          // Eğer mevcut abonelik (active veya cancelled) hâlâ devam ediyorsa
          // orijinal startDate'i koru — yoksa bugünden başla
          startDate: hasPaidPeriodRemaining ? existing!.startDate : startDate,
          endDate,
          price: input.price,
          // Yeni manuel satın alma → otomatik yenileme kapalı (kullanıcı
          // tekrar iptal etmesin diye). Recurring isteniyorsa ayrı akış.
          isRecurring: input.isRecurring ?? false,
          source: subscriptionSource,
          ...(input.stripeSubscriptionId ? { stripeSubscriptionId: input.stripeSubscriptionId } : {}),
          ...(input.stripeCustomerId ? { stripeCustomerId: input.stripeCustomerId } : {}),
          cancelledAt: null, // iptal kaydı temizlenir
          payments: {
            create: {
              amount: input.price,
              currency: 'try',
              method: input.method,
              provider: paymentProvider,
              providerPaymentId,
              stripePaymentId,
              status: PaymentStatus.SUCCESS,
              paidAt: new Date(),
            },
          },
        },
        include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      return updated;
    }

    const subscription = await prisma.subscription.create({
      data: {
        businessId: input.businessId,
        plan: input.plan,
        status: SubscriptionStatus.ACTIVE,
        startDate,
        endDate,
        price: input.price,
        isRecurring: input.isRecurring ?? false,
        source: subscriptionSource,
        ...(input.stripeSubscriptionId ? { stripeSubscriptionId: input.stripeSubscriptionId } : {}),
        ...(input.stripeCustomerId ? { stripeCustomerId: input.stripeCustomerId } : {}),
        payments: {
          create: {
            amount: input.price,
            currency: 'try',
            method: input.method,
            provider: paymentProvider,
            providerPaymentId,
            stripePaymentId,
            status: PaymentStatus.SUCCESS,
            paidAt: new Date(),
          },
        },
      },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    return subscription;
  }

  /**
   * iyzico Subscription API'den dogrulanmis bir odeme donemini uygular.
   * Donem bitisi iyzico order kaydindan gelir; webhook tekrar oynatilsa bile
   * max(endDate) ve provider+order unique anahtari sayesinde sure iki kez uzamaz.
   */
  async activateIyzico(input: {
    businessId: string;
    plan: SubscriptionPlan;
    price: number;
    subscriptionReferenceCode: string;
    customerReferenceCode: string;
    pricingPlanReferenceCode: string;
    providerStatus: string;
    startDate: Date;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    orderReferenceCode: string;
  }) {
    if (input.currentPeriodEnd <= input.currentPeriodStart) {
      throw new AppError('iyzico odeme donemi gecersiz', 409, ErrorCodes.CONFLICT);
    }

    return prisma.$transaction(async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: input.businessId },
        include: { subscription: true },
      });
      if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

      const existing = business.subscription;
      if (
        existing
        && existing.source !== SubscriptionSource.IYZICO
        && existing.status !== SubscriptionStatus.EXPIRED
        && existing.endDate > new Date()
      ) {
        throw new AppError(
          'Bu işletmenin aktif aboneliği farklı bir kanaldan yönetiliyor',
          409,
          ErrorCodes.CONFLICT,
        );
      }
      if (
        existing?.source === SubscriptionSource.IYZICO
        && existing.iyzicoSubscriptionReferenceCode
        && existing.iyzicoSubscriptionReferenceCode !== input.subscriptionReferenceCode
        && existing.status !== SubscriptionStatus.EXPIRED
        && existing.endDate > new Date()
      ) {
        throw new AppError('Bu işletmenin başka bir iyzico aboneliği zaten aktif', 409, ErrorCodes.CONFLICT);
      }

      const effectiveStart = existing && existing.startDate < input.startDate
        ? existing.startDate
        : input.startDate;
      const effectiveEnd = existing && existing.endDate > input.currentPeriodEnd
        ? existing.endDate
        : input.currentPeriodEnd;
      const subscriptionData = {
        plan: input.plan,
        status: SubscriptionStatus.ACTIVE,
        startDate: effectiveStart,
        endDate: effectiveEnd,
        price: input.price,
        isRecurring: true,
        source: SubscriptionSource.IYZICO,
        iyzicoSubscriptionReferenceCode: input.subscriptionReferenceCode,
        iyzicoCustomerReferenceCode: input.customerReferenceCode,
        iyzicoPricingPlanReferenceCode: input.pricingPlanReferenceCode,
        iyzicoSubscriptionStatus: input.providerStatus,
        nextChargeAt: input.currentPeriodEnd,
        cancelledAt: null,
        lastPaymentFailedAt: null,
        lastPaymentFailureReason: null,
        paymentFailureCount: 0,
      };

      const subscription = existing
        ? await tx.subscription.update({
          where: { businessId: input.businessId }, data: subscriptionData,
        })
        : await tx.subscription.create({
          data: { businessId: input.businessId, ...subscriptionData },
        });

      const existingPayment = await tx.payment.findUnique({
        where: {
          provider_providerPaymentId: {
            provider: PaymentProvider.IYZICO,
            providerPaymentId: input.orderReferenceCode,
          },
        },
      });
      if (existingPayment && existingPayment.subscriptionId !== subscription.id) {
        throw new AppError('iyzico siparisi baska bir abonelige ait', 409, ErrorCodes.CONFLICT);
      }
      if (existingPayment) {
        await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            status: PaymentStatus.SUCCESS,
            amount: input.price,
            currency: 'try',
            failureReason: null,
            paidAt: input.currentPeriodStart,
            metadata: {
              source: 'iyzico_subscription',
              subscriptionReferenceCode: input.subscriptionReferenceCode,
              customerReferenceCode: input.customerReferenceCode,
              pricingPlanReferenceCode: input.pricingPlanReferenceCode,
              periodStart: input.currentPeriodStart.toISOString(),
              periodEnd: input.currentPeriodEnd.toISOString(),
            },
          },
        });
      } else {
        await tx.payment.create({
          data: {
            subscriptionId: subscription.id,
            provider: PaymentProvider.IYZICO,
            providerPaymentId: input.orderReferenceCode,
            amount: input.price,
            currency: 'try',
            method: PaymentMethod.CARD,
            status: PaymentStatus.SUCCESS,
            paidAt: input.currentPeriodStart,
            metadata: {
              source: 'iyzico_subscription',
              subscriptionReferenceCode: input.subscriptionReferenceCode,
              customerReferenceCode: input.customerReferenceCode,
              pricingPlanReferenceCode: input.pricingPlanReferenceCode,
              periodStart: input.currentPeriodStart.toISOString(),
              periodEnd: input.currentPeriodEnd.toISOString(),
            },
          },
        });
      }

      await tx.business.update({ where: { id: input.businessId }, data: { isActive: true } });
      return tx.subscription.findUniqueOrThrow({
        where: { id: subscription.id },
        include: { payments: { orderBy: { createdAt: 'desc' } } },
      });
    });
  }

  async recordIyzicoPaymentFailure(input: {
    businessId: string;
    orderReferenceCode: string;
    reason: string;
    amount: number;
    currency: string;
    eventReferenceCode: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findUnique({ where: { businessId: input.businessId } });
      if (!subscription || subscription.source !== SubscriptionSource.IYZICO) {
        throw new AppError('iyzico aboneligi bulunamadi', 404, ErrorCodes.NOT_FOUND);
      }

      const existingPayment = await tx.payment.findUnique({
        where: {
          provider_providerPaymentId: {
            provider: PaymentProvider.IYZICO,
            providerPaymentId: input.orderReferenceCode,
          },
        },
      });
      if (existingPayment) {
        await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            status: PaymentStatus.FAILED,
            failureReason: input.reason,
            metadata: { source: 'iyzico_subscription_webhook', eventReferenceCode: input.eventReferenceCode },
          },
        });
      } else {
        await tx.payment.create({
          data: {
            subscriptionId: subscription.id,
            provider: PaymentProvider.IYZICO,
            providerPaymentId: input.orderReferenceCode,
            amount: input.amount,
            currency: input.currency.toLowerCase(),
            method: PaymentMethod.CARD,
            status: PaymentStatus.FAILED,
            failureReason: input.reason,
            metadata: { source: 'iyzico_subscription_webhook', eventReferenceCode: input.eventReferenceCode },
          },
        });
      }

      const paidAccessExpired = subscription.endDate <= new Date();
      const updated = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          ...(paidAccessExpired ? { status: SubscriptionStatus.EXPIRED } : {}),
          iyzicoSubscriptionStatus: 'UNPAID',
          lastPaymentFailedAt: new Date(),
          lastPaymentFailureReason: input.reason,
          paymentFailureCount: { increment: 1 },
        },
      });
      if (paidAccessExpired) {
        await tx.business.update({ where: { id: subscription.businessId }, data: { isActive: false } });
      }
      return updated;
    });
  }

  async activateApple(input: {
    businessId: string;
    plan: SubscriptionPlan;
    price: number;
    transactionId: string;
    originalTransactionId?: string | null;
    productId: string;
    purchaseDate: Date;
    expiresDate: Date;
    environment?: string | null;
    signedTransactionInfo: string;
  }) {
    const business = await prisma.business.findUnique({
      where: { id: input.businessId },
      include: { subscription: true },
    });

    if (!business) {
      throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }
    if (
      business.subscription
      && business.subscription.source !== SubscriptionSource.APPLE
      && business.subscription.status !== SubscriptionStatus.EXPIRED
      && business.subscription.endDate > new Date()
    ) {
      throw new AppError(
        'Bu işletmenin aktif aboneliği farklı bir kanaldan yönetiliyor',
        409,
        ErrorCodes.CONFLICT,
      );
    }

    const existingPayment = await prisma.payment.findUnique({
      where: {
        provider_providerPaymentId: {
          provider: PaymentProvider.APPLE,
          providerPaymentId: input.transactionId,
        },
      },
      include: {
        subscription: { include: { payments: { orderBy: { createdAt: 'desc' } } } },
      },
    });
    if (existingPayment?.subscription) {
      const existingSub = existingPayment.subscription;
      // GÜVENLİK: işlem başka bir işletmeye aitse burada durmak zorundayız.
      // Karşı işletmenin subscription kaydını döndürmek hem veri sızıntısıdır
      // hem de çağırana "aboneliğin aktifleşti" yanılgısı verir.
      if (existingSub.businessId !== input.businessId) {
        throw new AppError(
          'Bu Apple işlemi başka bir işletmenin aboneliğine ait',
          409,
          ErrorCodes.CONFLICT,
        );
      }
      // Bu Apple işlemi daha önce doğrulandı. Ama abonelik bu arada (örn. admin
      // tarafından) pasifleştirildiyse ve Apple işlemi hâlâ geçerliyse, YENİ ödeme
      // oluşturmadan aboneliği tekrar aktifleştir. Aksi halde EXPIRED satır döner
      // ve kullanıcı geçerli bir Apple aboneliğine sahip olduğu halde erişemez.
      if (existingSub.status !== SubscriptionStatus.ACTIVE) {
        return prisma.subscription.update({
          where: { businessId: input.businessId },
          data: {
            plan: input.plan,
            status: SubscriptionStatus.ACTIVE,
            endDate: input.expiresDate,
            price: input.price,
            isRecurring: true,
            source: SubscriptionSource.APPLE,
            cancelledAt: null,
          },
          include: { payments: { orderBy: { createdAt: 'desc' } } },
        });
      }
      return existingSub;
    }

    // GÜVENLİK: her yenileme yeni bir transactionId üretir. Yalnızca
    // transactionId'ye bakmak yetmez — aynı Apple aboneliğinin (aynı
    // originalTransactionId) yenileme işlemleriyle her ay başka bir işletme
    // abone yapılabilirdi. Bu abonelik zinciri başka bir işletmeye bağlıysa
    // reddet. RevenueCat webhook'u da aynı alanı metadata'ya yazdığı için
    // kontrol her iki aktivasyon yolunu da kapsar.
    if (input.originalTransactionId) {
      const chainOwnedElsewhere = await prisma.payment.findFirst({
        where: {
          provider: PaymentProvider.APPLE,
          metadata: { path: ['originalTransactionId'], equals: input.originalTransactionId },
          subscription: { businessId: { not: input.businessId } },
        },
        select: { id: true },
      });
      if (chainOwnedElsewhere) {
        throw new AppError(
          'Bu Apple aboneliği başka bir işletmeye tanımlı',
          409,
          ErrorCodes.CONFLICT,
        );
      }
    }

    const paymentMetadata = {
      productId: input.productId,
      originalTransactionId: input.originalTransactionId ?? null,
      environment: input.environment ?? null,
      signedTransactionInfo: input.signedTransactionInfo,
    };

    if (business.subscription) {
      return prisma.subscription.update({
        where: { businessId: input.businessId },
        data: {
          plan: input.plan,
          status: SubscriptionStatus.ACTIVE,
          startDate: business.subscription.startDate < input.purchaseDate
            ? business.subscription.startDate
            : input.purchaseDate,
          endDate: input.expiresDate,
          price: input.price,
          isRecurring: true,
          source: SubscriptionSource.APPLE,
          cancelledAt: null,
          payments: {
            create: {
              amount: input.price,
              currency: 'try',
              method: PaymentMethod.CARD,
              provider: PaymentProvider.APPLE,
              providerPaymentId: input.transactionId,
              status: PaymentStatus.SUCCESS,
              paidAt: input.purchaseDate,
              metadata: paymentMetadata,
            },
          },
        },
        include: { payments: { orderBy: { createdAt: 'desc' } } },
      });
    }

    return prisma.subscription.create({
      data: {
        businessId: input.businessId,
        plan: input.plan,
        status: SubscriptionStatus.ACTIVE,
        startDate: input.purchaseDate,
        endDate: input.expiresDate,
        price: input.price,
        isRecurring: true,
        source: SubscriptionSource.APPLE,
        payments: {
          create: {
            amount: input.price,
            currency: 'try',
            method: PaymentMethod.CARD,
            provider: PaymentProvider.APPLE,
            providerPaymentId: input.transactionId,
            status: PaymentStatus.SUCCESS,
            paidAt: input.purchaseDate,
            metadata: paymentMetadata,
          },
        },
      },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
  }

  /**
   * Recurring (aylık çekim) abonelik oluşturur.
   *
   * BILLING DAVRANIŞI (kritik):
   *   - Müşteri "500₺ × 3 ay" derse → Stripe ona her ay 500₺ çeker, toplam 3 kez.
   *   - DB endDate = SADECE şu an parası verilmiş döneme kadar (≈ 1 ay).
   *     "3 ay aldı" diye endDate=today+3ay YAPMIYORUZ — çünkü sadece 1 ay
   *     parası verdi. Day 45'te iptal ederse Day 60'a kadar erişim olur,
   *     Day 90'a değil.
   *   - Webhook her başarılı ödemede endDate'i bir ay daha uzatır.
   *   - Stripe cancel_at field'i 3 ay sonra otomatik iptal eder.
   *
   * PAID DAYS KORUMA:
   *   - Mevcut abonelikte hâlâ parası verilmiş gün varsa (endDate > now)
   *     yeni recurring'in ilk endDate'i = max(existing.endDate, Stripe period_end)
   *   - Böylece eski iptal edilmiş subscription'dan kalan günler kaybolmaz.
   */
  async createRecurring(input: {
    businessId: string;
    priceId: string;
    months: number;
    stripePaymentMethodId: string;
  }) {
    const business = await prisma.business.findUnique({
      where: { id: input.businessId },
      include: {
        owner: true,
        subscription: true,
      },
    });

    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

    const stripe = getStripe();

    // Stripe Customer oluştur veya mevcut olanı kullan
    let stripeCustomerId = business.subscription?.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: business.owner.email,
        name: `${business.owner.firstName} ${business.owner.lastName}`,
        metadata: { businessId: input.businessId },
      });
      stripeCustomerId = customer.id;
    }

    // Kart bilgisini customer'a bağla
    await stripe.paymentMethods.attach(input.stripePaymentMethodId, {
      customer: stripeCustomerId,
    });
    await stripe.customers.update(stripeCustomerId, {
      invoice_settings: { default_payment_method: input.stripePaymentMethodId },
    });

    const startDate = new Date();
    const existing = business.subscription;

    // PAID DAYS KORUMA için trial_end:
    // Var olan abonelikte kalan günler varsa, Stripe'ın İLK ödemesini
    // o tarihe ertele. Böylece kullanıcı eski paid period'ı kaybetmez ve
    // billing cycle düzgün başlar.
    //
    // Örnek: 30 gün kalmış cancelled sub + yeni recurring →
    //   - trial_end = Day 30 (Stripe o güne kadar çekmez)
    //   - DB endDate = Day 30 (var olan paid period)
    //   - Day 30'da Stripe ilk 500₺ çeker → webhook → endDate = Day 60
    //   - ✅ Kullanıcı 30 gün uzatma değil, 30 ek paid gün kazanır
    const hasPaidPeriodRemaining =
      existing &&
      existing.status !== SubscriptionStatus.EXPIRED &&
      existing.endDate > startDate;

    const trialEnd = hasPaidPeriodRemaining
      ? Math.floor(existing!.endDate.getTime() / 1000)
      : undefined;

    // months ay BOYUNCA aktif olsun → trial sonrasında N ay
    const cancelAtBase = trialEnd ?? Math.floor(Date.now() / 1000);
    const cancelAt = cancelAtBase + input.months * 30 * 24 * 60 * 60;

    // Stripe Subscription oluştur
    const stripeSub = await stripe.subscriptions.create({
      customer: stripeCustomerId,
      items: [{ price: input.priceId }],
      cancel_at: cancelAt,
      ...(trialEnd && { trial_end: trialEnd }),
      payment_settings: {
        payment_method_types: ['card'],
        save_default_payment_method: 'on_subscription',
      },
      expand: ['latest_invoice.payment_intent'],
    });

    const latestInvoice = stripeSub.latest_invoice as {
      amount_due?: number | null;
      payment_intent?: { client_secret?: string | null } | string | null;
    } | null;
    const paymentIntent =
      latestInvoice?.payment_intent && typeof latestInvoice.payment_intent !== 'string'
        ? latestInvoice.payment_intent
        : null;

    const monthlyPrice = (latestInvoice?.amount_due ?? 0) / 100;

    // Stripe'tan gerçek "bir sonraki ödeme tarihi". Trial varsa current_period_end
    // = trial_end (yani existing.endDate). Trial yoksa ≈ today + 30 gün.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const baseEndDate = new Date((stripeSub as any).current_period_end * 1000);

    if (business.subscription) {
      await prisma.subscription.update({
        where: { businessId: input.businessId },
        data: {
          plan: SubscriptionPlan.CUSTOM,
          status: SubscriptionStatus.ACTIVE,
          // Orijinal startDate korunur (eski aboneliği uzatıyoruz gibi)
          startDate: existing && existing.endDate > startDate ? existing.startDate : startDate,
          endDate: baseEndDate,
          price: monthlyPrice,
          isRecurring: true,
          source: SubscriptionSource.STRIPE,
          stripeSubscriptionId: stripeSub.id,
          stripeCustomerId,
          cancelledAt: null,
        },
      });
    } else {
      await prisma.subscription.create({
        data: {
          businessId: input.businessId,
          plan: SubscriptionPlan.CUSTOM,
          status: SubscriptionStatus.ACTIVE,
          startDate,
          endDate: baseEndDate,
          price: monthlyPrice,
          isRecurring: true,
          source: SubscriptionSource.STRIPE,
          stripeSubscriptionId: stripeSub.id,
          stripeCustomerId,
        },
      });
    }

    return {
      stripeSubscriptionId: stripeSub.id,
      clientSecret: paymentIntent?.client_secret ?? null,
      status: stripeSub.status,
    };
  }

  async createPaymentIntent(amount: number) {
    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: 'try',
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    });
    return { clientSecret: paymentIntent.client_secret };
  }

  /**
   * Süresi dolan abonelikleri EXPIRED'a çevirir + işletmeyi pasifleştirir.
   *
   * 2 senaryo:
   *  1. ACTIVE + endDate < now → kullanıcı ödeme yapmadan süre doldu
   *  2. CANCELLED + endDate < now → iptal ettikten sonra paid period bitti
   *
   * Her iki durumda da EXPIRED'a geçirir. CANCELLED unutulursa kullanıcı
   * ücretsiz hizmet kullanmaya devam ederdi.
   */
  async expireOverdue() {
    const now = new Date();
    const result = await prisma.subscription.updateMany({
      where: {
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.CANCELLED] },
        endDate: { lt: now },
      },
      data: { status: SubscriptionStatus.EXPIRED },
    });
    if (result.count > 0) {
      await prisma.business.updateMany({
        where: {
          subscription: { status: SubscriptionStatus.EXPIRED },
          isActive: true,
        },
        data: { isActive: false },
      });
    }
    return result.count;
  }

  /**
   * Aboneliği iptal eder. endDate KESİNLİKLE DEĞİŞMEZ — ödenen günler korunur.
   *
   * 2 farklı davranış (recurring vs one-time):
   *
   * ONE-TIME (örn: 1500₺ × 3 ay peşin):
   *   - Day 30'da iptal etse → endDate = Day 90 olarak kalır
   *   - Day 30-90 boyunca tam erişim
   *   - Day 90'da expireOverdue → EXPIRED + business pasif
   *
   * RECURRING (örn: 500₺ × 3 ay aylık):
   *   - Day 45'te iptal → DB endDate = Day 60 (şu anki paid period sonu)
   *   - Stripe cancel_at_period_end=true → bir daha çekmez
   *   - Day 45-60 erişim devam
   *   - Day 60'da expireOverdue → EXPIRED
   *
   * Stripe API hatası DB güncellemesini bloklamaz (kritik kullanıcı aksiyonu).
   */
  async cancel(businessId: string) {
    const sub = await prisma.subscription.findUnique({ where: { businessId } });
    if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (sub.status === SubscriptionStatus.CANCELLED) {
      throw new AppError('Abonelik zaten iptal edilmiş', 400, ErrorCodes.BAD_REQUEST);
    }
    // EXPIRED olmak "iyzico'da da bitti" demek DEGILDIR: yenileme webhook'u
    // islenmezse endDate uzamaz ve bir job abonelikligi EXPIRED isaretler, ama
    // iyzico tarafindaki abonelik canli kalip cekmeye devam eder. Boyle bir
    // durumda iptali engellemek, kullaniciyi durduramadigi bir tahsilatla bas
    // basa birakir — uzaktan durdurulacak bir sey varsa EXPIRED'i gecmeliyiz.
    const hasLiveRemoteRecurring = sub.isRecurring
      && sub.source === SubscriptionSource.IYZICO
      && !!sub.iyzicoSubscriptionReferenceCode;
    if (sub.status === SubscriptionStatus.EXPIRED && !hasLiveRemoteRecurring) {
      throw new AppError('Abonelik süresi dolmuş', 400, ErrorCodes.BAD_REQUEST);
    }
    if (sub.source === SubscriptionSource.APPLE || sub.source === SubscriptionSource.GOOGLE_PLAY) {
      throw new AppError('Mağaza aboneliğini Apple veya Google Play hesabınızdan yönetin', 409, ErrorCodes.CONFLICT);
    }
    if (sub.source === SubscriptionSource.IYZICO) {
      if (!sub.isRecurring || !sub.iyzicoSubscriptionReferenceCode) {
        throw new AppError('Peşin süreli abonelik dönem sonuna kadar devam eder', 409, ErrorCodes.CONFLICT);
      }
      // Uzak iptal kesinlesmeden DB'yi iptal etmeyiz; aksi halde kullaniciya
      // iptal edildi deyip iyzico'nun yeniden para cekmesi riski dogar.
      await new IyzicoPaymentProvider().cancelSubscription(sub.iyzicoSubscriptionReferenceCode);
      return prisma.subscription.update({
        where: { businessId },
        data: {
          status: SubscriptionStatus.CANCELLED,
          isRecurring: false,
          iyzicoSubscriptionStatus: 'CANCELED',
          nextChargeAt: null,
          cancelledAt: new Date(),
        },
        include: { payments: { orderBy: { createdAt: 'desc' } } },
      });
    }
    if (sub.source === SubscriptionSource.TAMI || sub.source === SubscriptionSource.ADMIN_GRANT) {
      throw new AppError('Peşin süreli abonelik dönem sonuna kadar devam eder', 409, ErrorCodes.CONFLICT);
    }

    // Stripe recurring varsa cancel_at_period_end → bir daha çekme
    if (sub.isRecurring && sub.stripeSubscriptionId) {
      try {
        await getStripe().subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: true });
      } catch (err) {
        // Stripe hata verirse de DB'yi güncellemeye devam et — kullanıcı
        // iptal isteği boşa düşmesin
        console.error('[subscription.cancel] Stripe API hatası, DB ile devam:', err);
      }
    }

    return prisma.subscription.update({
      where: { businessId },
      data: {
        status: SubscriptionStatus.CANCELLED,
        isRecurring: false,
        cancelledAt: new Date(), // audit: ne zaman iptal edildi
        // endDate KESİNLİKLE DEĞİŞMEZ — ödediği gün korunur
      },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
  }

  async reactivate(businessId: string) {
    const sub = await prisma.subscription.findUnique({ where: { businessId } });
    if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (sub.status !== SubscriptionStatus.CANCELLED) {
      throw new AppError('Sadece iptal edilmiş abonelikler yeniden aktif edilebilir', 400, ErrorCodes.BAD_REQUEST);
    }
    if (sub.endDate <= new Date()) {
      throw new AppError('Abonelik süresi dolmuş, yeni plan satın alın', 400, ErrorCodes.BAD_REQUEST);
    }
    if (sub.source !== SubscriptionSource.STRIPE) {
      throw new AppError('Bu abonelik bu kanaldan yeniden aktifleştirilemez', 409, ErrorCodes.CONFLICT);
    }

    // Stripe recurring iptalinin geri alınması
    if (sub.stripeSubscriptionId) {
      try {
        await getStripe().subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: false });
      } catch {
        // sessiz
      }
    }

    return prisma.subscription.update({
      where: { businessId },
      data: {
        status: SubscriptionStatus.ACTIVE,
        cancelledAt: null,
      },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
  }

  async retryIyzicoPayment(businessId: string) {
    const now = new Date();
    const sub = await prisma.subscription.findUnique({
      where: { businessId },
      include: {
        payments: {
          where: { provider: PaymentProvider.IYZICO, status: PaymentStatus.FAILED },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!sub || sub.source !== SubscriptionSource.IYZICO || !sub.iyzicoSubscriptionReferenceCode) {
      throw new AppError('iyzico aboneligi bulunamadi', 404, ErrorCodes.NOT_FOUND);
    }
    const failedPayment = sub.payments[0];
    if (!failedPayment?.providerPaymentId) {
      throw new AppError('Tekrar denenecek basarisiz odeme bulunamadi', 404, ErrorCodes.NOT_FOUND);
    }
    if (sub.renewalLockedUntil && sub.renewalLockedUntil > now) {
      throw new AppError('Odeme zaten tekrar deneniyor', 409, ErrorCodes.CONFLICT);
    }

    await prisma.subscription.update({
      where: { id: sub.id },
      data: { renewalLockedUntil: new Date(now.getTime() + 2 * 60 * 1000) },
    });
    try {
      await new IyzicoPaymentProvider().retrySubscriptionPayment(failedPayment.providerPaymentId);
    } catch (error) {
      await prisma.subscription.update({ where: { id: sub.id }, data: { renewalLockedUntil: null } });
      throw error;
    }

    return { retryRequested: true, orderReferenceCode: failedPayment.providerPaymentId };
  }

  async getExpiringIn(days: number) {
    const from = new Date();
    const to = new Date();
    to.setDate(to.getDate() + days);

    return prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        endDate: { gte: from, lte: to },
      },
      include: {
        business: {
          select: {
            id: true,
            name: true,
            owner: { select: { email: true, firstName: true } },
          },
        },
      },
    });
  }
  // ─── Plan config (admin'den düzenlenebilir fiyatlar) ──────────────────────
  /** Aktif planlar — checkout/plans için (web'in gördüğü). */
  async getPlanConfigs() {
    const plans = await prisma.subscriptionPlanConfig.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return plans.map((p) => ({
      key: p.key,
      label: p.label,
      months: p.months,
      amountKurus: p.amountKurus,
    }));
  }

  /** Tek plan (key ile) — aktif değilse null. */
  async getPlanConfig(key: string) {
    const p = await prisma.subscriptionPlanConfig.findUnique({ where: { key } });
    if (!p || !p.isActive) return null;
    return {
      key: p.key,
      label: p.label,
      months: p.months,
      amountKurus: p.amountKurus,
    };
  }

  /** Admin: tüm planlar (pasifler dahil). */
  async getAllPlanConfigs() {
    return prisma.subscriptionPlanConfig.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  /** Admin: plan fiyatı/ayarı güncelle. */
  async updatePlanConfig(
    key: string,
    data: { label?: string; months?: number; amountKurus?: number; isActive?: boolean; sortOrder?: number },
  ) {
    return prisma.subscriptionPlanConfig.update({ where: { key }, data });
  }
}

export const subscriptionsService = new SubscriptionsService();
