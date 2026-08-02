import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  businessFindUnique: vi.fn(),
  businessUpdate: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentFindFirst: vi.fn(),
  subscriptionUpdate: vi.fn(),
  subscriptionCreate: vi.fn(),
}));

vi.mock('@appointly/database', () => ({
  prisma: {
    business: { findUnique: mocks.businessFindUnique, update: mocks.businessUpdate },
    payment: { findUnique: mocks.paymentFindUnique, findFirst: mocks.paymentFindFirst },
    subscription: { update: mocks.subscriptionUpdate, create: mocks.subscriptionCreate },
  },
}));

vi.mock('../../lib/payment/stripe.client.js', () => ({ getStripe: vi.fn() }));

import { subscriptionsService } from './subscriptions.service.js';

const BUSINESS_ID = 'business-1';
const OTHER_BUSINESS_ID = 'business-2';

function activateInput(overrides: Record<string, unknown> = {}) {
  return {
    businessId: BUSINESS_ID,
    plan: 'MONTHLY' as const,
    price: 1159,
    transactionId: 'txn-2',
    originalTransactionId: 'original-txn-1',
    productId: 'com.randvy.business.monthly',
    purchaseDate: new Date('2026-08-01T09:00:00.000Z'),
    expiresDate: new Date('2026-09-01T09:00:00.000Z'),
    environment: 'Production',
    signedTransactionInfo: 'header.payload.signature',
    ...overrides,
  };
}

describe('subscriptionsService.activateApple ownership guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.businessFindUnique.mockResolvedValue({ id: BUSINESS_ID, subscription: null });
    mocks.paymentFindUnique.mockResolvedValue(null);
    mocks.paymentFindFirst.mockResolvedValue(null);
  });

  it('rejects a transaction that already belongs to another business', async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      id: 'payment-1',
      subscription: { id: 'subscription-2', businessId: OTHER_BUSINESS_ID, status: 'ACTIVE', payments: [] },
    });

    await expect(subscriptionsService.activateApple(activateInput())).rejects.toMatchObject({
      statusCode: 409,
    });
    // Karsi isletmenin abonelik kaydi cagirana asla donmemeli.
    expect(mocks.subscriptionUpdate).not.toHaveBeenCalled();
    expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
  });

  it('rejects a renewal transaction whose Apple subscription chain belongs to another business', async () => {
    mocks.paymentFindFirst.mockResolvedValue({ id: 'payment-9' });

    await expect(subscriptionsService.activateApple(activateInput())).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        metadata: { path: ['originalTransactionId'], equals: 'original-txn-1' },
        subscription: { businessId: { not: BUSINESS_ID } },
      }),
    }));
    expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
  });

  it('reactivates its own deactivated subscription without creating a duplicate payment', async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      id: 'payment-1',
      subscription: { id: 'subscription-1', businessId: BUSINESS_ID, status: 'EXPIRED', payments: [] },
    });
    mocks.subscriptionUpdate.mockResolvedValue({ id: 'subscription-1', status: 'ACTIVE' });

    await expect(subscriptionsService.activateApple(activateInput())).resolves.toMatchObject({
      status: 'ACTIVE',
    });
    expect(mocks.subscriptionUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { businessId: BUSINESS_ID },
    }));
  });

  it('activates a first-time purchase when nothing conflicts', async () => {
    mocks.subscriptionCreate.mockResolvedValue({ id: 'subscription-1', status: 'ACTIVE' });

    await expect(subscriptionsService.activateApple(activateInput())).resolves.toMatchObject({
      status: 'ACTIVE',
    });
    expect(mocks.subscriptionCreate).toHaveBeenCalled();
  });
});
