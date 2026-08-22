import { describe, expect, it, vi } from 'vitest';
import type { CheckoutResult, PaymentProvider, VerifyResult } from '../../lib/payment/payment.provider.js';
import { SubscriptionPurchaseService, type PaymentAttemptRecord } from './subscription-purchase.service.js';

function createAttemptStore() {
  const records = new Map<string, PaymentAttemptRecord>();

  return {
    records,
    repo: {
      async create(input: PaymentAttemptRecord) {
        records.set(input.id, input);
        return input;
      },
      async findById(id: string) {
        return records.get(id) ?? null;
      },
      async update(id: string, data: Partial<PaymentAttemptRecord>) {
        const current = records.get(id);
        if (!current) throw new Error('attempt missing');
        const updated = { ...current, ...data };
        records.set(id, updated);
        return updated;
      },
      async markSucceededIfUnprocessed(id: string, data: Partial<PaymentAttemptRecord>) {
        const current = records.get(id);
        if (!current || current.processedAt || !['PENDING', 'FAILED'].includes(current.status)) return false;
        records.set(id, { ...current, ...data, status: 'SUCCEEDED' });
        return true;
      },
      async expireStaleForBusiness(businessId: string, now: Date) {
        for (const [id, record] of records) {
          if (record.businessId === businessId && record.status === 'PENDING' && record.expiresAt <= now) {
            records.set(id, { ...record, status: 'EXPIRED' });
          }
        }
      },
      async findPendingForBusiness(businessId: string) {
        return [...records.values()].find((record) =>
          record.businessId === businessId && record.status === 'PENDING') ?? null;
      },
    },
  };
}

describe('SubscriptionPurchaseService.startCheckout', () => {
  it('reopens a pending iyzico checkout instead of blocking the customer', async () => {
    const createCheckout = vi.fn<PaymentProvider['createCheckout']>();
    const store = createAttemptStore();
    await store.repo.create({
      id: 'attempt-existing',
      businessId: 'business-1',
      userId: 'user-1',
      provider: 'IYZICO',
      externalOrderId: 'iyzico-token',
      plan: 'MONTHLY',
      amountKurus: 115999,
      currency: 'TRY',
      status: 'PENDING',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      providerPayload: { checkoutFormContent: '<script>iyzico</script>' },
      expiresAt: new Date('2026-07-13T09:30:00.000Z'),
      verifiedAt: null,
      processedAt: null,
      createdAt: new Date('2026-07-13T09:00:00.000Z'),
      updatedAt: new Date('2026-07-13T09:00:00.000Z'),
    });

    const service = new SubscriptionPurchaseService({
      providerName: 'iyzico',
      provider: { createCheckout, verifyCheckout: vi.fn() },
      attempts: store.repo,
      plans: {
        async getPlanConfig() {
          return { key: 'MONTHLY', label: 'Aylik', months: 1, amountKurus: 115999 };
        },
      },
      businesses: {
        async getById() {
          return {
            id: 'business-1', phone: '05323999997', ownerEmail: 'owner@randvy.com',
            ownerFirstName: 'Burak', ownerLastName: 'Oğuzhan',
            address: { street: 'Moda Caddesi 1', city: 'İstanbul', country: 'Türkiye', postalCode: '34710' },
            subscription: null,
          };
        },
      },
      subscriptions: {
        async create() {
          throw new Error('not expected');
        },
        async getByBusiness() {
          return null;
        },
      },
      clock: () => new Date('2026-07-13T09:05:00.000Z'),
      idFactory: () => 'attempt-new',
    });

    const checkoutInput = {
      businessId: 'business-1',
      userId: 'user-1',
      plan: 'MONTHLY' as const,
      returnTarget: 'https://randvy.com/business-panel/subscription',
      customerIp: '127.0.0.1',
      successCallbackUrl: () => 'https://api.randvy.com/api/subscription-return/iyzico?state=new',
      checkoutPageUrl: (attemptId: string) => `https://api.randvy.com/api/subscription-checkout/iyzico?state=${attemptId}`,
    };

    await expect(service.startCheckout(checkoutInput)).resolves.toEqual({
      attemptId: 'attempt-existing',
      checkoutUrl: 'https://api.randvy.com/api/subscription-checkout/iyzico?state=attempt-existing',
      provider: 'iyzico',
      expiresAt: new Date('2026-07-13T09:30:00.000Z'),
    });
    expect(createCheckout).not.toHaveBeenCalled();
    expect(store.records.size).toBe(1);
  });

  // Yanlislikla 1 aylik acip 3 aylik almak isteyen isletme eskiden iyzico
  // form suresi (30 dk) dolana kadar 409 ile kilitli kaliyordu. Farkli plan
  // istenince eski deneme birakilir ve yeni deneme acilir; eski form baska
  // sekmede odenirse verifyAttempt onu yine isler (durumdan bagimsiz dogrular).
  it('abandons a pending iyzico attempt when the customer picks a different plan', async () => {
    const createCheckout = vi.fn<PaymentProvider['createCheckout']>().mockResolvedValue({
      checkoutContent: '<script>iyzico-new</script>',
      externalId: 'iyzico-token-new',
      expiresAt: new Date('2026-07-13T09:35:00.000Z'),
    });
    const store = createAttemptStore();
    await store.repo.create({
      id: 'attempt-existing',
      businessId: 'business-1',
      userId: 'user-1',
      provider: 'IYZICO',
      externalOrderId: 'iyzico-token',
      plan: 'MONTHLY',
      amountKurus: 115999,
      currency: 'TRY',
      status: 'PENDING',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      providerPayload: { checkoutFormContent: '<script>iyzico</script>' },
      expiresAt: new Date('2026-07-13T09:30:00.000Z'),
      verifiedAt: null,
      processedAt: null,
      createdAt: new Date('2026-07-13T09:00:00.000Z'),
      updatedAt: new Date('2026-07-13T09:00:00.000Z'),
    });

    const service = new SubscriptionPurchaseService({
      providerName: 'iyzico',
      provider: { createCheckout, verifyCheckout: vi.fn() },
      attempts: store.repo,
      plans: {
        async getPlanConfig(plan) {
          return plan === 'QUARTERLY'
            ? { key: 'QUARTERLY', label: 'Uc Aylik', months: 3, amountKurus: 299999 }
            : { key: 'MONTHLY', label: 'Aylik', months: 1, amountKurus: 115999 };
        },
      },
      businesses: {
        async getById() {
          return {
            id: 'business-1', phone: '05323999997', ownerEmail: 'owner@randvy.com',
            ownerFirstName: 'Burak', ownerLastName: 'Oğuzhan',
            address: { street: 'Moda Caddesi 1', city: 'İstanbul', country: 'Türkiye', postalCode: '34710' },
            subscription: null,
          };
        },
      },
      subscriptions: {
        async create() {
          throw new Error('not expected');
        },
        async getByBusiness() {
          return null;
        },
      },
      clock: () => new Date('2026-07-13T09:05:00.000Z'),
      idFactory: () => 'attempt-new',
    });

    const result = await service.startCheckout({
      businessId: 'business-1',
      userId: 'user-1',
      plan: 'QUARTERLY',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      customerIp: '127.0.0.1',
      successCallbackUrl: () => 'https://api.randvy.com/api/subscription-return/iyzico?state=new',
      checkoutPageUrl: (attemptId: string) => `https://api.randvy.com/api/subscription-checkout/iyzico?state=${attemptId}`,
    });

    expect(result.attemptId).toBe('attempt-new');
    expect(createCheckout).toHaveBeenCalledTimes(1);
    expect(store.records.get('attempt-existing')?.status).toBe('EXPIRED');
    expect(store.records.get('attempt-new')?.plan).toBe('QUARTERLY');
    expect(store.records.get('attempt-new')?.status).toBe('PENDING');
  });

  it('creates a Tami attempt using server-side plan pricing', async () => {
    const checkout = vi.fn<PaymentProvider['createCheckout']>().mockResolvedValue({
      checkoutUrl: 'https://sandbox-portal.tami.com.tr/hostedPaymentPage?token=x',
      externalId: 'attempt-1',
      expiresAt: new Date('2026-07-13T09:15:00.000Z'),
    } satisfies CheckoutResult);
    const store = createAttemptStore();

    const service = new SubscriptionPurchaseService({
      providerName: 'tami',
      provider: { createCheckout: checkout, verifyCheckout: vi.fn() },
      attempts: store.repo,
      plans: {
        async getPlanConfig() {
          return { key: 'MONTHLY', label: 'Aylik', months: 1, amountKurus: 150050 };
        },
      },
      businesses: {
        async getById() {
          return {
            id: 'business-1',
            phone: '0532 399 99 97',
            ownerEmail: 'owner@randvy.com',
            ownerFirstName: 'Burak',
            ownerLastName: 'Oğuzhan',
            address: { street: 'Moda Caddesi 1', city: 'İstanbul', country: 'Türkiye', postalCode: '34710' },
            subscription: null,
          };
        },
      },
      subscriptions: {
        async create() {
          throw new Error('not expected');
        },
        async getByBusiness() {
          return null;
        },
      },
      clock: () => new Date('2026-07-13T09:00:00.000Z'),
      idFactory: () => 'attempt-1',
    });

    const result = await service.startCheckout({
      businessId: 'business-1',
      userId: 'user-1',
      plan: 'MONTHLY',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      customerIp: '127.0.0.1',
      successCallbackUrl: (attemptId) => `https://api.randvy.com/api/subscription-return/tami?state=${attemptId}`,
      checkoutPageUrl: (attemptId) => `https://api.randvy.com/api/subscription-checkout/iyzico?state=${attemptId}`,
    });

    expect(checkout).toHaveBeenCalledWith(expect.objectContaining({
      orderId: 'attempt-1',
      amountKurus: 150050,
      customerPhone: '905323999997',
    }));
    expect(store.records.get('attempt-1')).toMatchObject({
      externalOrderId: 'attempt-1',
      amountKurus: 150050,
      status: 'PENDING',
    });
    expect(result).toEqual({
      attemptId: 'attempt-1',
      checkoutUrl: 'https://sandbox-portal.tami.com.tr/hostedPaymentPage?token=x',
      provider: 'tami',
      expiresAt: new Date('2026-07-13T09:15:00.000Z'),
    });
  });

  it('rejects invalid Tami phones before calling the provider', async () => {
    const checkout = vi.fn<PaymentProvider['createCheckout']>();
    const service = new SubscriptionPurchaseService({
      providerName: 'tami',
      provider: { createCheckout: checkout, verifyCheckout: vi.fn() },
      attempts: createAttemptStore().repo,
      plans: {
        async getPlanConfig() {
          return { key: 'MONTHLY', label: 'Aylik', months: 1, amountKurus: 150050 };
        },
      },
      businesses: {
        async getById() {
          return {
            id: 'business-1', phone: '53239', ownerEmail: 'owner@randvy.com',
            ownerFirstName: 'Burak', ownerLastName: 'Oğuzhan',
            address: { street: 'Moda Caddesi 1', city: 'İstanbul', country: 'Türkiye', postalCode: '34710' },
            subscription: null,
          };
        },
      },
      subscriptions: {
        async create() {
          throw new Error('not expected');
        },
        async getByBusiness() {
          return null;
        },
      },
      clock: () => new Date('2026-07-13T09:00:00.000Z'),
      idFactory: () => 'attempt-1',
    });

    await expect(service.startCheckout({
      businessId: 'business-1',
      userId: 'user-1',
      plan: 'MONTHLY',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      customerIp: '127.0.0.1',
      successCallbackUrl: () => 'https://api.randvy.com/api/subscription-return/tami?state=x',
      checkoutPageUrl: () => 'https://api.randvy.com/api/subscription-checkout/iyzico?state=x',
    })).rejects.toThrow(/telefon/i);
    expect(checkout).not.toHaveBeenCalled();
  });
});

describe('SubscriptionPurchaseService.verifyAttempt', () => {
  it('keeps pending attempts pending', async () => {
    const store = createAttemptStore();
    await store.repo.create({
      id: 'attempt-1',
      businessId: 'business-1',
      userId: 'user-1',
      provider: 'TAMI',
      externalOrderId: 'attempt-1',
      plan: 'MONTHLY',
      amountKurus: 150050,
      currency: 'TRY',
      status: 'PENDING',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      providerPayload: null,
      expiresAt: new Date('2026-07-13T09:15:00.000Z'),
      verifiedAt: null,
      processedAt: null,
      createdAt: new Date('2026-07-13T09:00:00.000Z'),
      updatedAt: new Date('2026-07-13T09:00:00.000Z'),
    });

    const service = new SubscriptionPurchaseService({
      providerName: 'tami',
      provider: {
        createCheckout: vi.fn(),
        verifyCheckout: vi.fn().mockResolvedValue({
          status: 'pending',
          externalId: 'attempt-1',
          amountPaidKurus: 150050,
          currency: 'TRY',
          providerPayload: { status: 'NOT_COMPLETE' },
        } satisfies VerifyResult),
      },
      attempts: store.repo,
      plans: { async getPlanConfig() { return null; } },
      businesses: { async getById() { return null; } },
      subscriptions: {
        async create() {
          throw new Error('not expected');
        },
        async getByBusiness() {
          return null;
        },
      },
      clock: () => new Date('2026-07-13T09:05:00.000Z'),
      idFactory: () => 'attempt-1',
    });

    await expect(service.verifyAttempt({ attemptId: 'attempt-1', businessId: 'business-1', userId: 'user-1' }))
      .resolves.toEqual({ status: 'pending' });
    expect(store.records.get('attempt-1')?.status).toBe('PENDING');
  });

  it('recovers a failed attempt, activates once and stays idempotent on repeated verify calls', async () => {
    const store = createAttemptStore();
    await store.repo.create({
      id: 'attempt-1',
      businessId: 'business-1',
      userId: 'user-1',
      provider: 'TAMI',
      externalOrderId: 'attempt-1',
      plan: 'MONTHLY',
      amountKurus: 150050,
      currency: 'TRY',
      status: 'FAILED',
      returnTarget: 'https://randvy.com/business-panel/subscription',
      providerPayload: null,
      expiresAt: new Date('2026-07-13T09:15:00.000Z'),
      verifiedAt: null,
      processedAt: null,
      createdAt: new Date('2026-07-13T09:00:00.000Z'),
      updatedAt: new Date('2026-07-13T09:00:00.000Z'),
    });

    const createSubscription = vi.fn().mockResolvedValue({ id: 'sub-1', businessId: 'business-1' });
    const verifyCheckout = vi.fn().mockResolvedValue({
      status: 'paid',
      externalId: 'attempt-1',
      amountPaidKurus: 150050,
      currency: 'TRY',
      providerPayload: { status: 'SUCCESS', transactionStatus: 'AUTH' },
    } satisfies VerifyResult);
    const service = new SubscriptionPurchaseService({
      providerName: 'tami',
      provider: {
        createCheckout: vi.fn(),
        verifyCheckout,
      },
      attempts: store.repo,
      plans: { async getPlanConfig() { return null; } },
      businesses: { async getById() { return null; } },
      subscriptions: {
        create: createSubscription,
        async getByBusiness() {
          return { id: 'sub-1', businessId: 'business-1' };
        },
      },
      clock: () => new Date('2026-07-13T09:05:00.000Z'),
      idFactory: () => 'attempt-1',
    });

    await expect(service.verifyAttempt({ attemptId: 'attempt-1', businessId: 'business-1', userId: 'user-1' }))
      .resolves.toEqual({ status: 'paid', subscription: { id: 'sub-1', businessId: 'business-1' } });
    await expect(service.verifyAttempt({ attemptId: 'attempt-1', businessId: 'business-1', userId: 'user-1' }))
      .resolves.toEqual({ status: 'paid', subscription: { id: 'sub-1', businessId: 'business-1' } });
    expect(createSubscription).toHaveBeenCalledTimes(1);
    expect(verifyCheckout).toHaveBeenCalledWith('attempt-1', {
      orderId: 'attempt-1',
      expectedAmountKurus: 150050,
      expectedCurrency: 'TRY',
    });
  });
});
