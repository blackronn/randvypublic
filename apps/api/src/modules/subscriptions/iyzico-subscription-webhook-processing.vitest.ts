import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IyzicoPaymentProvider, IyzicoSubscriptionDetails } from '../../lib/payment/iyzico.provider.js';

const mocks = vi.hoisted(() => ({
  webhookFindUnique: vi.fn(),
  webhookCreate: vi.fn(),
  webhookUpdate: vi.fn(),
  webhookFindUniqueOrThrow: vi.fn(),
  subscriptionFindUnique: vi.fn(),
  subscriptionUpdate: vi.fn(),
  paymentAttemptFindFirst: vi.fn(),
  paymentAttemptUpdate: vi.fn(),
  activateIyzico: vi.fn(),
  recordFailure: vi.fn(),
}));

vi.mock('@appointly/database', () => ({
  prisma: {
    iyzicoWebhookEvent: {
      findUnique: mocks.webhookFindUnique,
      create: mocks.webhookCreate,
      update: mocks.webhookUpdate,
      findUniqueOrThrow: mocks.webhookFindUniqueOrThrow,
    },
    subscription: {
      findUnique: mocks.subscriptionFindUnique,
      update: mocks.subscriptionUpdate,
    },
    paymentAttempt: {
      findFirst: mocks.paymentAttemptFindFirst,
      update: mocks.paymentAttemptUpdate,
    },
  },
}));

vi.mock('./subscriptions.service.js', () => ({
  subscriptionsService: {
    activateIyzico: mocks.activateIyzico,
    recordIyzicoPaymentFailure: mocks.recordFailure,
  },
}));

import {
  processIyzicoSubscriptionWebhook,
  type IyzicoSubscriptionWebhookPayload,
} from './iyzico-subscription-webhook.js';

const successEvent: IyzicoSubscriptionWebhookPayload = {
  orderReferenceCode: 'order-1',
  customerReferenceCode: 'customer-1',
  subscriptionReferenceCode: 'subscription-1',
  iyziReferenceCode: 'event-1',
  iyziEventType: 'subscription.order.success',
  iyziEventTime: 1785589200000,
};

function detail(orderStatus: 'SUCCESS' | 'WAITING' = 'SUCCESS'): IyzicoSubscriptionDetails {
  return {
    referenceCode: 'subscription-1',
    customerReferenceCode: 'customer-1',
    pricingPlanReferenceCode: 'plan-1',
    subscriptionStatus: orderStatus === 'SUCCESS' ? 'ACTIVE' : 'UNPAID',
    startDate: new Date('2026-08-01T09:00:00.000Z'),
    endDate: null,
    raw: {},
    orders: [{
      referenceCode: 'order-1',
      price: 1159,
      currencyCode: 'TRY',
      startPeriod: new Date('2026-08-01T09:00:00.000Z'),
      endPeriod: new Date('2026-09-01T09:00:00.000Z'),
      orderStatus,
      paymentAttempts: [{
        conversationId: 'attempt-1',
        paymentStatus: orderStatus === 'SUCCESS' ? 'SUCCESS' : 'FAILED',
        errorMessage: orderStatus === 'SUCCESS' ? undefined : 'Yetersiz bakiye',
      }],
    }],
  };
}

function provider(subscriptionDetail: IyzicoSubscriptionDetails) {
  return {
    getSubscriptionDetails: vi.fn().mockResolvedValue(subscriptionDetail),
  } as unknown as IyzicoPaymentProvider;
}

describe('processIyzicoSubscriptionWebhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.webhookFindUnique.mockResolvedValue(null);
    mocks.webhookCreate.mockResolvedValue({ id: 'webhook-1', processedAt: null });
    mocks.webhookUpdate.mockResolvedValue({ id: 'webhook-1', processedAt: null });
    mocks.subscriptionUpdate.mockResolvedValue({ id: 'subscription-db-1' });
    mocks.paymentAttemptFindFirst.mockResolvedValue(null);
  });

  it('applies a successful renewal using the exact iyzico order period', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue({
      id: 'subscription-db-1', businessId: 'business-1', plan: 'MONTHLY', price: 1159,
    });

    await expect(processIyzicoSubscriptionWebhook(successEvent, provider(detail())))
      .resolves.toEqual({ duplicate: false });
    expect(mocks.activateIyzico).toHaveBeenCalledWith(expect.objectContaining({
      businessId: 'business-1',
      plan: 'MONTHLY',
      price: 1159,
      orderReferenceCode: 'order-1',
      currentPeriodStart: new Date('2026-08-01T09:00:00.000Z'),
      currentPeriodEnd: new Date('2026-09-01T09:00:00.000Z'),
    }));
    expect(mocks.webhookUpdate).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ processedAt: expect.any(Date), processingError: null }),
    }));
  });

  it('records a failed renewal without extending the paid period', async () => {
    mocks.subscriptionFindUnique.mockResolvedValue({
      id: 'subscription-db-1', businessId: 'business-1', plan: 'MONTHLY', price: 1159,
    });
    const failureEvent = {
      ...successEvent,
      iyziReferenceCode: 'event-2',
      iyziEventType: 'subscription.order.failure' as const,
    };

    await processIyzicoSubscriptionWebhook(failureEvent, provider(detail('WAITING')));
    expect(mocks.activateIyzico).not.toHaveBeenCalled();
    expect(mocks.recordFailure).toHaveBeenCalledWith(expect.objectContaining({
      businessId: 'business-1',
      orderReferenceCode: 'order-1',
      reason: 'Yetersiz bakiye',
      amount: 1159,
    }));
  });

  it('acknowledges an already processed delivery without running billing again', async () => {
    mocks.webhookFindUnique.mockResolvedValue({ id: 'webhook-1', processedAt: new Date() });
    const subscriptionProvider = provider(detail());

    await expect(processIyzicoSubscriptionWebhook(successEvent, subscriptionProvider))
      .resolves.toEqual({ duplicate: true });
    expect(subscriptionProvider.getSubscriptionDetails).not.toHaveBeenCalled();
    expect(mocks.activateIyzico).not.toHaveBeenCalled();
  });
});
