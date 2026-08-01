import { describe, expect, it } from 'vitest';
import { validateHostedPayment } from './hosted-payment-policy.js';

const baseInput = {
  provider: 'IYZICO' as const,
  attemptId: 'attempt-1',
  externalOrderId: 'checkout-token',
  businessId: 'business-1',
  plan: 'MONTHLY',
  expectedAmountKurus: 115900,
  expectedCurrency: 'TRY',
};

describe('iyzico subscription hosted-payment validation', () => {
  it('accepts a matching verified subscription order without the legacy basketId', () => {
    expect(validateHostedPayment({
      ...baseInput,
      verification: {
        status: 'paid',
        externalId: 'order-1',
        amountPaidKurus: 115900,
        currency: 'TRY',
        mode: 'subscription',
        metadata: { conversationId: 'attempt-1' },
        subscriptionData: {
          subscriptionReferenceCode: 'subscription-1',
          customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'pricing-plan-1',
          providerStatus: 'ACTIVE',
          startDate: new Date('2026-08-01T09:00:00.000Z'),
          currentPeriodStart: new Date('2026-08-01T09:00:00.000Z'),
          currentPeriodEnd: new Date('2026-09-01T09:00:00.000Z'),
          orderReferenceCode: 'order-1',
        },
      },
    })).toBe('paid');
  });

  it('rejects a subscription order that is not bound to the payment attempt', () => {
    expect(validateHostedPayment({
      ...baseInput,
      verification: {
        status: 'paid',
        externalId: 'order-1',
        amountPaidKurus: 115900,
        currency: 'TRY',
        mode: 'subscription',
        metadata: { conversationId: 'different-attempt' },
        subscriptionData: {
          subscriptionReferenceCode: 'subscription-1',
          customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'pricing-plan-1',
          providerStatus: 'ACTIVE',
          startDate: new Date('2026-08-01T09:00:00.000Z'),
          currentPeriodStart: new Date('2026-08-01T09:00:00.000Z'),
          currentPeriodEnd: new Date('2026-09-01T09:00:00.000Z'),
          orderReferenceCode: 'order-1',
        },
      },
    })).toBe('failed');
  });
});
