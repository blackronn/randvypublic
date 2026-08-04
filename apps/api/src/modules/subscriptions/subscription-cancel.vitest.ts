import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  subscriptionFindUnique: vi.fn(),
  subscriptionUpdate: vi.fn(),
  cancelSubscription: vi.fn(),
}));

vi.mock('@appointly/database', () => ({
  prisma: {
    subscription: {
      findUnique: mocks.subscriptionFindUnique,
      update: mocks.subscriptionUpdate,
    },
  },
}));

vi.mock('../../lib/payment/stripe.client.js', () => ({ getStripe: vi.fn() }));

vi.mock('../../lib/payment/iyzico.provider.js', () => ({
  IyzicoPaymentProvider: class {
    cancelSubscription = mocks.cancelSubscription;
  },
}));

import { subscriptionsService } from './subscriptions.service.js';

const BUSINESS_ID = 'business-1';

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'subscription-1',
    businessId: BUSINESS_ID,
    status: 'ACTIVE',
    source: 'IYZICO',
    isRecurring: true,
    iyzicoSubscriptionReferenceCode: 'sub-ref-1',
    stripeSubscriptionId: null,
    endDate: new Date('2026-08-02T00:00:00.000Z'),
    ...overrides,
  };
}

describe('subscriptionsService.cancel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cancelSubscription.mockResolvedValue(undefined);
    mocks.subscriptionUpdate.mockResolvedValue({ id: 'subscription-1', status: 'CANCELLED' });
  });

  // Regresyon: yenileme webhook'u islenmeyince DB EXPIRED'a duser ama iyzico
  // cekmeye devam eder. Iptali engellersek kullanici tahsilati durduramaz.
  it('cancels remotely when an expired iyzico subscription is still recurring', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue(subscription({ status: 'EXPIRED' }));

    await expect(subscriptionsService.cancel(BUSINESS_ID)).resolves.toMatchObject({
      status: 'CANCELLED',
    });
    expect(mocks.cancelSubscription).toHaveBeenCalledWith('sub-ref-1');
  });

  it('cancels remotely for an active iyzico subscription', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue(subscription());

    await subscriptionsService.cancel(BUSINESS_ID);
    expect(mocks.cancelSubscription).toHaveBeenCalledWith('sub-ref-1');
  });

  it('still rejects an expired subscription with nothing left to stop remotely', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue(subscription({
      status: 'EXPIRED',
      isRecurring: false,
      iyzicoSubscriptionReferenceCode: null,
    }));

    await expect(subscriptionsService.cancel(BUSINESS_ID)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
    expect(mocks.subscriptionUpdate).not.toHaveBeenCalled();
  });

  it('still rejects an expired store subscription', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue(subscription({
      status: 'EXPIRED',
      source: 'GOOGLE_PLAY',
      iyzicoSubscriptionReferenceCode: null,
    }));

    await expect(subscriptionsService.cancel(BUSINESS_ID)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mocks.subscriptionUpdate).not.toHaveBeenCalled();
  });

  it('still rejects an already cancelled subscription', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue(subscription({ status: 'CANCELLED' }));

    await expect(subscriptionsService.cancel(BUSINESS_ID)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
  });
});
