import Stripe from 'stripe';
import { prisma } from '@appointly/database';
import { SubscriptionPlan, SubscriptionStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _StripeInvoice = Stripe.Invoice;
import { AppError, ErrorCodes } from '../../utils/errors.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? '');

const PLAN_MONTHS: Record<SubscriptionPlan, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  BIANNUAL: 6,
  ANNUAL: 12,
  CUSTOM: 0,
};

export interface CreateSubscriptionInput {
  businessId: string;
  plan: SubscriptionPlan;
  price: number;
  method: PaymentMethod;
  customMonths?: number;
  /**
   * Stripe PaymentIntent ID — sadece intent ile çalışan akışlarda kullan.
   * Bu varsa create() bir kez daha Stripe'tan retrieve ile doğrular.
   */
  stripePaymentIntentId?: string;
  /**
   * Stripe Checkout Session ID — checkout (verify) akışı kullanırsa.
   * Buraya geldiğinde caller (verify endpoint) zaten doğrulamış olur,
   * bu ID idempotency anahtarı + audit için payment kaydına yazılır.
   */
  stripeSessionId?: string;
}

export class SubscriptionsService {
  async getByBusiness(businessId: string) {
    return prisma.subscription.findUnique({
      where: { businessId },
      include: {
        payments: { orderBy: { createdAt: 'desc' } },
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
        : PLAN_MONTHS[input.plan];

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

    const endDate = new Date(baseDate);
    endDate.setMonth(endDate.getMonth() + months);

    let stripePaymentId: string | undefined;

    if (input.method === PaymentMethod.CARD && input.stripePaymentIntentId) {
      // PaymentIntent yolu — retrieve ile doğrula
      const paymentIntent = await stripe.paymentIntents.retrieve(input.stripePaymentIntentId);
      if (paymentIntent.status !== 'succeeded') {
        throw new AppError('Ödeme doğrulanamadı', 400, ErrorCodes.BAD_REQUEST);
      }
      stripePaymentId = paymentIntent.id;
    } else if (input.method === PaymentMethod.CARD && input.stripeSessionId) {
      // Checkout Session yolu — caller (verify endpoint) zaten doğruladı,
      // burada idempotency için sessionId'yi payment audit'ine yaz
      stripePaymentId = input.stripeSessionId;
    }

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
          isRecurring: false,
          cancelledAt: null, // iptal kaydı temizlenir
          payments: {
            create: {
              amount: input.price,
              currency: 'try',
              method: input.method,
              status: PaymentStatus.SUCCESS,
              stripePaymentId,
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
        payments: {
          create: {
            amount: input.price,
            currency: 'try',
            method: input.method,
            status: PaymentStatus.SUCCESS,
            stripePaymentId,
            paidAt: new Date(),
          },
        },
      },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    return subscription;
  }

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

    // Kaç ay sonra iptal edilsin
    const cancelAt = Math.floor(Date.now() / 1000) + input.months * 30 * 24 * 60 * 60;

    // Stripe Subscription oluştur
    const stripeSub = await stripe.subscriptions.create({
      customer: stripeCustomerId,
      items: [{ price: input.priceId }],
      cancel_at: cancelAt,
      payment_settings: {
        payment_method_types: ['card'],
        save_default_payment_method: 'on_subscription',
      },
      expand: ['latest_invoice.payment_intent'],
    });

    const latestInvoice = stripeSub.latest_invoice as Stripe.Invoice | null;
    const paymentIntent = latestInvoice?.payment_intent as Stripe.PaymentIntent | null;

    const startDate = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + input.months);

    const monthlyPrice = (latestInvoice?.amount_due ?? 0) / 100;

    if (business.subscription) {
      await prisma.subscription.update({
        where: { businessId: input.businessId },
        data: {
          plan: SubscriptionPlan.CUSTOM,
          status: SubscriptionStatus.ACTIVE,
          startDate,
          endDate,
          price: monthlyPrice,
          isRecurring: true,
          stripeSubscriptionId: stripeSub.id,
          stripeCustomerId,
        },
      });
    } else {
      await prisma.subscription.create({
        data: {
          businessId: input.businessId,
          plan: SubscriptionPlan.CUSTOM,
          status: SubscriptionStatus.ACTIVE,
          startDate,
          endDate,
          price: monthlyPrice,
          isRecurring: true,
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
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: 'try',
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    });
    return { clientSecret: paymentIntent.client_secret };
  }

  async expireOverdue() {
    const now = new Date();
    const result = await prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.ACTIVE, endDate: { lt: now } },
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

  async cancel(businessId: string) {
    const sub = await prisma.subscription.findUnique({ where: { businessId } });
    if (!sub) throw new AppError('Abonelik bulunamadı', 404, ErrorCodes.NOT_FOUND);
    if (sub.status === SubscriptionStatus.CANCELLED) {
      throw new AppError('Abonelik zaten iptal edilmiş', 400, ErrorCodes.BAD_REQUEST);
    }
    if (sub.status === SubscriptionStatus.EXPIRED) {
      throw new AppError('Abonelik süresi dolmuş', 400, ErrorCodes.BAD_REQUEST);
    }

    // Stripe recurring varsa cancel_at_period_end
    if (sub.isRecurring && sub.stripeSubscriptionId) {
      try {
        await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: true });
      } catch {
        // Stripe hata verirse de DB'yi güncellemeye devam et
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

    // Stripe recurring iptalinin geri alınması
    if (sub.stripeSubscriptionId) {
      try {
        await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: false });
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
}

export const subscriptionsService = new SubscriptionsService();
