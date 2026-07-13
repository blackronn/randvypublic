import { AppError, ErrorCodes } from '../../utils/errors.js';
import type { PaymentProvider } from '../../lib/payment/payment.provider.js';
import { canPurchaseSubscription } from './subscription-policy.js';
import { normalizeTamiPhone, validateTamiPayment } from './tami-purchase-policy.js';

export interface PaymentAttemptRecord {
  id: string;
  businessId: string;
  userId: string;
  provider: 'STRIPE' | 'TAMI';
  externalOrderId: string;
  plan: 'MONTHLY' | 'QUARTERLY' | 'BIANNUAL' | 'ANNUAL' | 'CUSTOM';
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
  markSucceededIfPending(id: string, data: Partial<PaymentAttemptRecord>): Promise<boolean>;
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
    subscription: { status: string; endDate: Date } | null;
  } | null>;
}

interface PurchaseSubscriptionRepository {
  create(input: {
    businessId: string;
    plan: PaymentAttemptRecord['plan'];
    price: number;
    provider: 'TAMI' | 'STRIPE';
    providerPaymentId: string;
    method: 'CARD';
  }): Promise<unknown>;
  getByBusiness(businessId: string): Promise<unknown>;
}

export interface SubscriptionPurchaseDependencies {
  providerName: 'tami' | 'stripe';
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
    successCallbackUrl: (attemptId: string) => string;
  }): Promise<{ checkoutUrl: string; attemptId: string; provider: 'tami' | 'stripe'; expiresAt: Date }> {
    const plan = await this.deps.plans.getPlanConfig(input.plan);
    if (!plan) throw new AppError('Gecersiz plan', 404, ErrorCodes.NOT_FOUND);

    const business = await this.deps.businesses.getById(input.businessId);
    if (!business) throw new AppError('Isletme bulunamadi', 404, ErrorCodes.NOT_FOUND);
    if (!canPurchaseSubscription(business.subscription, this.deps.clock())) {
      throw new AppError('Abonelik su an yenilenemez', 400, ErrorCodes.BAD_REQUEST);
    }

    const attemptId = this.deps.idFactory();
    const now = this.deps.clock();
    const fallbackExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    const attempt = await this.deps.attempts.create({
      id: attemptId,
      businessId: input.businessId,
      userId: input.userId,
      provider: this.deps.providerName === 'tami' ? 'TAMI' : 'STRIPE',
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
      : undefined;

    const checkout = await this.deps.provider.createCheckout({
      businessId: input.businessId,
      plan: input.plan,
      orderId: attempt.id,
      amountKurus: plan.amountKurus,
      currency: 'TRY',
      successUrl: input.successCallbackUrl(attempt.id),
      cancelUrl: input.returnTarget,
      customerEmail: business.ownerEmail ?? undefined,
      customerPhone,
      billingType: 'one_time',
    });

    if (checkout.expiresAt) {
      await this.deps.attempts.update(attempt.id, { expiresAt: checkout.expiresAt });
    }

    return {
      checkoutUrl: checkout.checkoutUrl,
      attemptId: attempt.id,
      provider: this.deps.providerName,
      expiresAt: checkout.expiresAt ?? fallbackExpiresAt,
    };
  }

  async verifyAttempt(input: {
    attemptId: string;
    businessId?: string;
    userId?: string;
  }): Promise<{ status: 'paid' | 'pending' | 'failed'; subscription?: unknown }> {
    const attempt = await this.requireOwnedAttempt(input.attemptId, input.businessId, input.userId);

    if (attempt.status === 'SUCCEEDED' || attempt.processedAt) {
      return {
        status: 'paid',
        subscription: await this.deps.subscriptions.getByBusiness(attempt.businessId),
      };
    }

    const verification = await this.deps.provider.verifyCheckout(attempt.externalOrderId);
    const status = validateTamiPayment({
      verification,
      expectedOrderId: attempt.externalOrderId,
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

    const claimed = await this.deps.attempts.markSucceededIfPending(attempt.id, {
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
      providerPaymentId: attempt.externalOrderId,
      method: 'CARD',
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
