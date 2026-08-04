import { describe, expect, it, vi } from 'vitest';
import { IyzicoPaymentProvider, type IyzicoClientAdapter } from './iyzico.provider.js';

const config = {
  apiKey: 'sandbox-key',
  secretKey: 'sandbox-secret',
  baseUrl: 'https://sandbox-api.iyzipay.com',
  buyerIdentityNumber: '11111111111',
  subscriptionProductName: 'Randvy Business Subscription Test',
};

function client(overrides: Partial<IyzicoClientAdapter> = {}): IyzicoClientAdapter {
  return {
    initializeSubscription: vi.fn(),
    retrieveSubscriptionCheckout: vi.fn(),
    createProduct: vi.fn(),
    listProducts: vi.fn(),
    createPricingPlan: vi.fn(),
    listPricingPlans: vi.fn(),
    retrieveSubscription: vi.fn(),
    cancelSubscription: vi.fn(),
    retrySubscriptionPayment: vi.fn(),
    ...overrides,
  };
}

function checkoutParams() {
  return {
    businessId: 'business-1',
    plan: 'QUARTERLY',
    orderId: 'attempt-1',
    amountKurus: 299900,
    currency: 'TRY',
    successUrl: 'https://api.randvy.com/api/subscription-return/iyzico?state=signed',
    cancelUrl: 'https://randvy.com/business-panel/subscription',
    customerEmail: 'burak@randvy.com',
    customerPhone: '05321112233',
    customerFirstName: 'Burak',
    customerLastName: 'Oguzhan',
    customerIp: '127.0.0.1',
    billingAddress: {
      address: 'Moda Caddesi 1', city: 'Istanbul', country: 'Turkiye', zipCode: '34710',
    },
    billingType: 'recurring' as const,
  };
}

describe('IyzicoPaymentProvider subscription checkout', () => {
  it('creates the product/three-month recurring plan and returns embeddable checkout content', async () => {
    const adapter = client({
      listProducts: vi.fn().mockResolvedValue({ status: 'success', data: { items: [] } }),
      createProduct: vi.fn().mockResolvedValue({
        status: 'success', data: { referenceCode: 'product-1', name: config.subscriptionProductName },
      }),
      listPricingPlans: vi.fn().mockResolvedValue({ status: 'success', data: { items: [] } }),
      createPricingPlan: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'plan-3m', name: 'Randvy 3 Aylik 299900', price: 2999,
          currencyCode: 'TRY', paymentInterval: 'MONTHLY', paymentIntervalCount: 3,
        },
      }),
      initializeSubscription: vi.fn().mockResolvedValue({
        status: 'success', token: 'checkout-token', tokenExpireTime: 1800,
        checkoutFormContent: '<script>iyziInit={}</script>',
      }),
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });

    await expect(provider.createCheckout(checkoutParams())).resolves.toMatchObject({
      externalId: 'checkout-token',
      checkoutContent: '<script>iyziInit={}</script>',
      metadata: { pricingPlanReferenceCode: 'plan-3m', productReferenceCode: 'product-1' },
    });
    expect(adapter.createPricingPlan).toHaveBeenCalledWith(expect.objectContaining({
      productReferenceCode: 'product-1',
      price: 2999,
      paymentInterval: 'MONTHLY',
      paymentIntervalCount: 3,
      planPaymentType: 'RECURRING',
    }));
    expect(adapter.initializeSubscription).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: 'attempt-1',
      pricingPlanReferenceCode: 'plan-3m',
      subscriptionInitialStatus: 'ACTIVE',
      customer: expect.objectContaining({
        email: 'burak@randvy.com',
        gsmNumber: '+905321112233',
        identityNumber: '11111111111',
      }),
    }));
  });

  it('uses the invoice identity selected by the customer instead of the fallback value', async () => {
    const initializeSubscription = vi.fn().mockResolvedValue({
      status: 'success', token: 'invoice-checkout-token', tokenExpireTime: 1800,
      checkoutFormContent: '<script>iyziInit={}</script>',
    });
    const adapter = client({
      listProducts: vi.fn().mockResolvedValue({
        status: 'success',
        data: { items: [{ referenceCode: 'product-1', name: config.subscriptionProductName }] },
      }),
      listPricingPlans: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          items: [{
            referenceCode: 'plan-3m', productReferenceCode: 'product-1',
            name: 'Randvy 3 Aylik 299900', price: 2999, currencyCode: 'TRY',
            paymentInterval: 'MONTHLY', paymentIntervalCount: 3,
          }],
        },
      }),
      initializeSubscription,
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });

    await provider.createCheckout({
      ...checkoutParams(),
      customerIdentityNumber: '12345678901',
    });

    expect(initializeSubscription).toHaveBeenCalledWith(expect.objectContaining({
      customer: expect.objectContaining({ identityNumber: '12345678901' }),
    }));
  });

  it('retrieves the paid order and returns authoritative subscription period references', async () => {
    const adapter = client({
      retrieveSubscriptionCheckout: vi.fn().mockResolvedValue({
        status: 'success', token: 'checkout-token',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE',
          startDate: 1785589200000,
        },
      }),
      retrieveSubscription: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE',
          startDate: 1785589200000, endDate: 1817125200000,
          orders: [{
            referenceCode: 'order-1', price: 2999, currencyCode: 'TRY',
            startPeriod: 1785589200000, endPeriod: 1793538000000,
            orderStatus: 'SUCCESS',
            paymentAttempts: [{ conversationId: 'attempt-1', paymentStatus: 'SUCCESS', paymentId: 42 }],
          }],
        },
      }),
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });

    await expect(provider.verifyCheckout('checkout-token', {
      orderId: 'attempt-1', expectedAmountKurus: 299900, expectedCurrency: 'TRY',
    })).resolves.toMatchObject({
      status: 'paid',
      externalId: 'order-1',
      amountPaidKurus: 299900,
      currency: 'TRY',
      mode: 'subscription',
      subscriptionId: 'subscription-1',
      customerId: 'customer-1',
      subscriptionData: {
        subscriptionReferenceCode: 'subscription-1',
        customerReferenceCode: 'customer-1',
        pricingPlanReferenceCode: 'plan-3m',
        providerStatus: 'ACTIVE',
        orderReferenceCode: 'order-1',
      },
    });
  });

  it('creates the temporary one-lira daily recurring test plan', async () => {
    const createPricingPlan = vi.fn().mockResolvedValue({
      status: 'success',
      data: {
        referenceCode: 'plan-daily-test', name: 'Randvy Gunluk Test 100', price: 1,
        currencyCode: 'TRY', paymentInterval: 'DAILY', paymentIntervalCount: 1,
      },
    });
    const adapter = client({
      listProducts: vi.fn().mockResolvedValue({
        status: 'success',
        data: { items: [{ referenceCode: 'product-1', name: config.subscriptionProductName }] },
      }),
      listPricingPlans: vi.fn().mockResolvedValue({ status: 'success', data: { items: [] } }),
      createPricingPlan,
      initializeSubscription: vi.fn().mockResolvedValue({
        status: 'success', token: 'daily-checkout-token', tokenExpireTime: 1800,
        checkoutFormContent: '<script>iyziInit={}</script>',
      }),
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });

    await provider.createCheckout({
      ...checkoutParams(), plan: 'TEST_DAILY', amountKurus: 100,
    });
    expect(createPricingPlan).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Randvy Gunluk Test 100',
      price: 1,
      paymentInterval: 'DAILY',
      paymentIntervalCount: 1,
      planPaymentType: 'RECURRING',
    }));
  });

  it('keeps the checkout pending until a successful order is visible', async () => {
    const adapter = client({
      retrieveSubscriptionCheckout: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
        },
      }),
      retrieveSubscription: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
          orders: [{
            referenceCode: 'order-1', price: 2999, currencyCode: 'TRY',
            startPeriod: 1785589200000, endPeriod: 1793538000000,
            orderStatus: 'WAITING', paymentAttempts: [],
          }],
        },
      }),
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });
    await expect(provider.verifyCheckout('checkout-token')).resolves.toMatchObject({ status: 'pending' });
  });

  it('does not accept a successful order belonging to another conversation', async () => {
    const adapter = client({
      retrieveSubscriptionCheckout: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
        },
      }),
      retrieveSubscription: vi.fn().mockResolvedValue({
        status: 'success',
        data: {
          referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
          pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
          orders: [{
            referenceCode: 'order-other', price: 2999, currencyCode: 'TRY',
            startPeriod: 1785589200000, endPeriod: 1793538000000,
            orderStatus: 'SUCCESS',
            paymentAttempts: [{ conversationId: 'different-attempt', paymentStatus: 'SUCCESS' }],
          }],
        },
      }),
    });
    const provider = new IyzicoPaymentProvider({ config, client: adapter });

    await expect(provider.verifyCheckout('checkout-token', {
      orderId: 'attempt-1', expectedAmountKurus: 299900, expectedCurrency: 'TRY',
    })).resolves.toMatchObject({ status: 'pending' });
  });

  // Tutar uyusmazliginda hata firlatirsak deneme PENDING'de kalir ve isletme
  // yeni odeme de baslatamaz. 'failed' donmek denemenin kapanmasini saglar.
  it('fails the attempt instead of throwing when the charged amount does not match the plan', async () => {
    const paidOrder = (price: number, currencyCode: string) => ({
      status: 'success',
      data: {
        referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
        pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
        orders: [{
          referenceCode: 'order-1', price, currencyCode,
          startPeriod: 1785589200000, endPeriod: 1793538000000,
          orderStatus: 'SUCCESS',
          paymentAttempts: [{ conversationId: 'attempt-1', paymentStatus: 'SUCCESS' }],
        }],
      },
    });
    const checkoutResult = {
      status: 'success',
      data: {
        referenceCode: 'subscription-1', customerReferenceCode: 'customer-1',
        pricingPlanReferenceCode: 'plan-3m', subscriptionStatus: 'ACTIVE', startDate: 1785589200000,
      },
    };

    const wrongAmount = new IyzicoPaymentProvider({
      config,
      client: client({
        retrieveSubscriptionCheckout: vi.fn().mockResolvedValue(checkoutResult),
        retrieveSubscription: vi.fn().mockResolvedValue(paidOrder(1999, 'TRY')),
      }),
    });
    await expect(wrongAmount.verifyCheckout('checkout-token', {
      orderId: 'attempt-1', expectedAmountKurus: 299900, expectedCurrency: 'TRY',
    })).resolves.toMatchObject({ status: 'failed', amountPaidKurus: 199900, currency: 'TRY' });

    const wrongCurrency = new IyzicoPaymentProvider({
      config,
      client: client({
        retrieveSubscriptionCheckout: vi.fn().mockResolvedValue(checkoutResult),
        retrieveSubscription: vi.fn().mockResolvedValue(paidOrder(2999, 'USD')),
      }),
    });
    await expect(wrongCurrency.verifyCheckout('checkout-token', {
      orderId: 'attempt-1', expectedAmountKurus: 299900, expectedCurrency: 'TRY',
    })).resolves.toMatchObject({ status: 'failed', currency: 'USD' });
  });

  it('calls iyzico cancel and failed-order retry operations', async () => {
    const cancelSubscription = vi.fn().mockResolvedValue({ status: 'success' });
    const retrySubscriptionPayment = vi.fn().mockResolvedValue({ status: 'success' });
    const provider = new IyzicoPaymentProvider({
      config,
      client: client({ cancelSubscription, retrySubscriptionPayment }),
    });

    await provider.cancelSubscription('subscription-1');
    await provider.retrySubscriptionPayment('order-1');
    expect(cancelSubscription).toHaveBeenCalledWith({ subscriptionReferenceCode: 'subscription-1' });
    expect(retrySubscriptionPayment).toHaveBeenCalledWith({ locale: 'tr', referenceCode: 'order-1' });
  });
});
