import { AppError, ErrorCodes } from '../../utils/errors.js';
import type { PaymentProvider, ProviderSubscriptionData } from '../../lib/payment/payment.provider.js';
import { canPurchaseSubscription } from './subscription-policy.js';
import { normalizeTamiPhone } from './tami-purchase-policy.js';
import { validateHostedPayment } from './hosted-payment-policy.js';

export interface PaymentAttemptRecord {
  id: string;
  businessId: string;
  userId: string;
  provider: 'STRIPE' | 'TAMI' | 'IYZICO';
  externalOrderId: string;
  plan: 'TEST_DAILY' | 'MONTHLY' | 'QUARTERLY' | 'BIANNUAL' | 'ANNUAL' | 'CUSTOM';
  amountKurus: number;
  currency: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED';
  returnTarget: string;
  providerPayload: Record<string, unknown> | null;
  expiresAt: Date;
  verifiedAt: Date | null;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface PaymentAttemptRepository {
  create(input: PaymentAttemptRecord): Promise<PaymentAttemptRecord>;
  findById(id: string): Promise<PaymentAttemptRecord | null>;
  update(id: string, data: Partial<PaymentAttemptRecord>): Promise<PaymentAttemptRecord>;
  markSucceededIfUnprocessed(id: string, data: Partial<PaymentAttemptRecord>): Promise<boolean>;
  expireStaleForBusiness(businessId: string, now: Date): Promise<void>;
  findPendingForBusiness(businessId: string): Promise<PaymentAttemptRecord | null>;
}

interface PlanRepository {
  getPlanConfig(plan: PaymentAttemptRecord['plan']): Promise<{
    key: string;
    label: string;
    months: number;
    amountKurus: number;
  } | null>;
}

interface PurchaseBusinessRepository {
  getById(businessId: string): Promise<{
    id: string;
    phone: string | null;
    ownerEmail: string | null;
    ownerFirstName: string;
    ownerLastName: string;
    address: { street: string; city: string; country: string; postalCode: string | null } | null;
    subscription: { status: string; endDate: Date; source: string; isRecurring?: boolean } | null;
  } | null>;
}

interface PurchaseSubscriptionRepository {
  create(input: {
    businessId: string;
    plan: PaymentAttemptRecord['plan'];
    price: number;
    provider: 'TAMI' | 'STRIPE' | 'IYZICO';
    providerPaymentId: string;
    method: 'CARD';
    subscriptionData?: ProviderSubscriptionData;
  }): Promise<unknown>;
  getByBusiness(businessId: string): Promise<unknown>;
}

export interface SubscriptionPurchaseDependencies {
  providerName: 'tami' | 'stripe' | 'iyzico';
  provider: PaymentProvider;
  attempts: PaymentAttemptRepository;
  plans: PlanRepository;
  businesses: PurchaseBusinessRepository;
  subscriptions: PurchaseSubscriptionRepository;
  clock: () => Date;
  idFactory: () => string;
}

export class SubscriptionPurchaseService {
  constructor(private readonly deps: SubscriptionPurchaseDependencies) {}

  async startCheckout(input: {
    businessId: string;
    userId: string;
    plan: PaymentAttemptRecord['plan'];
    returnTarget: string;
    customerIp: string;
    successCallbackUrl: (attemptId: string) => string;
    checkoutPageUrl: (attemptId: string) => string;
  }): Promise<{ checkoutUrl: string; attemptId: string; provider: 'tami' | 'stripe' | 'iyzico'; expiresAt: Date }> {
    const plan = await this.deps.plans.getPlanConfig(input.plan);
    if (!plan) throw new AppError('Gecersiz plan', 404, ErrorCodes.NOT_FOUND);

    const business = await this.deps.businesses.getById(input.businessId);
    if (!business) throw new AppError('Isletme bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (!canPurchaseSubscription(business.subscription, this.deps.clock(), this.deps.providerName.toUpperCase())) {
      throw new AppError('Abonelik su an yenilenemez', 400, ErrorCodes.BAD_REQUEST);
    }
    if (this.deps.providerName === 'iyzico' && !business.address) {
      throw new AppError('Odeme icin isletme adresini tamamlayin', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const attemptId = this.deps.idFactory();
    const now = this.deps.clock();
    await this.deps.attempts.expireStaleForBusiness(input.businessId, now);
    const pendingAttempt = await this.deps.attempts.findPendingForBusiness(input.businessId);
    if (pendingAttempt) {
      const hasReusableIyzicoForm = this.deps.providerName === 'iyzico'
        && pendingAttempt.plan === input.plan
        && pendingAttempt.amountKurus === plan.amountKurus
        && typeof pendingAttempt.providerPayload?.checkoutFormContent === 'string'
        && pendingAttempt.providerPayload.checkoutFormContent.length > 0;
      if (hasReusableIyzicoForm) {
        return {
          checkoutUrl: input.checkoutPageUrl(pendingAttempt.id),
          attemptId: pendingAttempt.id,
          provider: 'iyzico',
          expiresAt: pendingAttempt.expiresAt,
        };
      }

      // Farkli plan/tutar isteniyor: eski denemeyi birakip yenisini ac.
      //
      // Eskiden burasi 409 atiyordu ve kullanici iyzico'nun form suresi
      // (tokenExpireTime, varsayilan 30 dk) dolana kadar kilitli kaliyordu —
      // yanlislikla 1 aylik acip 3 aylik almak isteyen isletme yarim saat
      // bekliyordu. Eski denemeyi EXPIRED isaretlemek GUVENLI: verifyAttempt
      // durumu ne olursa olsun saglayiciya yeniden sorar ve odenmisse
      // markSucceededIfUnprocessed ile isler; musteri eski formu baska
      // sekmede odese bile abonelik acilir, para kaybolmaz. Ayni planla
      // tekrar gelen istek yukaridaki dalda formu yeniden kullanmaya devam eder.
      if (this.deps.providerName === 'iyzico') {
        await this.deps.attempts.update(pendingAttempt.id, { status: 'EXPIRED', updatedAt: now });
      } else {
        throw new AppError(
          'Bu isletme icin devam eden bir odeme islemi var. Acik odeme sayfasini tamamlayin veya suresi dolunca tekrar deneyin.',
          409,
          ErrorCodes.CONFLICT,
        );
      }
    }
    const fallbackExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    const attempt = await this.deps.attempts.create({
      id: attemptId,
      businessId: input.businessId,
      userId: input.userId,
      provider: this.deps.providerName.toUpperCase() as PaymentAttemptRecord['provider'],
      externalOrderId: attemptId,
      plan: input.plan,
      amountKurus: plan.amountKurus,
      currency: 'TRY',
      status: 'PENDING',
      returnTarget: input.returnTarget,
      providerPayload: null,
      expiresAt: fallbackExpiresAt,
      verifiedAt: null,
      processedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const customerPhone = this.deps.providerName === 'tami'
      ? normalizeTamiPhone(business.phone)
      : business.phone ?? undefined;

    let checkout;
    try {
      checkout = await this.deps.provider.createCheckout({
        businessId: input.businessId,
        plan: input.plan,
        orderId: attempt.id,
        amountKurus: plan.amountKurus,
        currency: 'TRY',
        successUrl: input.successCallbackUrl(attempt.id),
        cancelUrl: input.returnTarget,
        customerEmail: business.ownerEmail ?? undefined,
        customerPhone,
        customerFirstName: business.ownerFirstName,
        customerLastName: business.ownerLastName,
        customerIp: input.customerIp,
        billingAddress: business.address ? {
          address: business.address.street,
          city: business.address.city,
          country: business.address.country,
          zipCode: business.address.postalCode ?? undefined,
        } : undefined,
        billingType: 'recurring',
      });
    } catch (error) {
      await this.deps.attempts.update(attempt.id, { status: 'FAILED', verifiedAt: now });
      throw error;
    }

    const checkoutUrl = checkout.checkoutUrl
      ?? (checkout.checkoutContent ? input.checkoutPageUrl(attempt.id) : undefined);
    if (!checkoutUrl) {
      await this.deps.attempts.update(attempt.id, { status: 'FAILED', verifiedAt: now });
      throw new AppError('Odeme sayfasi olusturulamadi', 502, ErrorCodes.BAD_REQUEST);
    }

    await this.deps.attempts.update(attempt.id, {
      externalOrderId: checkout.externalId,
      ...(checkout.expiresAt ? { expiresAt: checkout.expiresAt } : {}),
      providerPayload: {
        ...(checkout.metadata ?? {}),
        ...(checkout.checkoutContent ? { checkoutFormContent: checkout.checkoutContent } : {}),
      },
    });

    return {
      checkoutUrl,
      attemptId: attempt.id,
      provider: this.deps.providerName,
      expiresAt: checkout.expiresAt ?? fallbackExpiresAt,
    };
  }

  async verifyAttempt(input: {
    attemptId: string;
    businessId?: string;
    userId?: string;
    callbackToken?: string;
  }): Promise<{ status: 'paid' | 'pending' | 'failed'; subscription?: unknown }> {
    const attempt = await this.requireOwnedAttempt(input.attemptId, input.businessId, input.userId);
    if (input.callbackToken && input.callbackToken !== attempt.externalOrderId) {
      throw new AppError('Odeme callback tokeni eslesmiyor', 400, ErrorCodes.BAD_REQUEST);
    }

    if (attempt.status === 'SUCCEEDED' || attempt.processedAt) {
      return {
        status: 'paid',
        subscription: await this.deps.subscriptions.getByBusiness(attempt.businessId),
      };
    }

    const verification = await this.deps.provider.verifyCheckout(attempt.externalOrderId, {
      orderId: attempt.id,
      expectedAmountKurus: attempt.amountKurus,
      expectedCurrency: attempt.currency,
    });
    const status = validateHostedPayment({
      provider: attempt.provider,
      verification,
      attemptId: attempt.id,
      externalOrderId: attempt.externalOrderId,
      businessId: attempt.businessId,
      plan: attempt.plan,
      expectedAmountKurus: attempt.amountKurus,
      expectedCurrency: attempt.currency,
    });
    const now = this.deps.clock();

    if (status === 'pending') {
      await this.deps.attempts.update(attempt.id, {
        providerPayload: (verification.providerPayload ?? null) as Record<string, unknown> | null,
        verifiedAt: now,
      });
      return { status: 'pending' };
    }

    if (status === 'failed') {
      await this.deps.attempts.update(attempt.id, {
        status: 'FAILED',
        providerPayload: (verification.providerPayload ?? null) as Record<string, unknown> | null,
        verifiedAt: now,
      });
      return { status: 'failed' };
    }

    const claimed = await this.deps.attempts.markSucceededIfUnprocessed(attempt.id, {
      providerPayload: (verification.providerPayload ?? null) as Record<string, unknown> | null,
      verifiedAt: now,
      processedAt: now,
    });

    if (!claimed) {
      return {
        status: 'paid',
        subscription: await this.deps.subscriptions.getByBusiness(attempt.businessId),
      };
    }

    const subscription = await this.deps.subscriptions.create({
      businessId: attempt.businessId,
      plan: attempt.plan,
      price: attempt.amountKurus / 100,
      provider: attempt.provider,
      providerPaymentId: verification.externalId,
      method: 'CARD',
      subscriptionData: verification.subscriptionData,
    });

    return { status: 'paid', subscription };
  }

  private async requireOwnedAttempt(attemptId: string, businessId?: string, userId?: string) {
    const attempt = await this.deps.attempts.findById(attemptId);
    if (!attempt) throw new AppError('Odeme denemesi bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (businessId && attempt.businessId !== businessId) {
      throw new AppError('Odeme denemesi bu isletmeye ait degil', 403, ErrorCodes.FORBIDDEN);
    }
    if (userId && attempt.userId !== userId) {
      throw new AppError('Odeme denemesi bu kullaniciya ait degil', 403, ErrorCodes.FORBIDDEN);
    }
    return attempt;
  }
}
