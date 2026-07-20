import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { IyzicoPaymentProvider, type IyzicoClientAdapter } from './iyzico.provider.js';

const config = {
  apiKey: 'sandbox-key',
  secretKey: 'sandbox-secret',
  baseUrl: 'https://sandbox-api.iyzipay.com',
  buyerIdentityNumber: '11111111111',
};

function signature(values: unknown[]) {
  return crypto.createHmac('sha256', config.secretKey)
    .update(values.map((value) => String(value ?? '')).join(':'))
    .digest('hex');
}

function checkoutParams() {
  return {
    businessId: 'business-1',
    plan: 'MONTHLY',
    orderId: 'attempt-1',
    amountKurus: 115900,
    currency: 'TRY',
    successUrl: 'https://api.randvy.com/api/subscription-return/iyzico?state=signed',
    cancelUrl: 'https://randvy.com/business-panel/subscription',
    customerEmail: 'burak@randvy.com',
    customerPhone: '05321112233',
    customerFirstName: 'Burak',
    customerLastName: 'Oğuzhan',
    customerIp: '127.0.0.1',
    billingAddress: {
      address: 'Moda Caddesi 1', city: 'İstanbul', country: 'Türkiye', zipCode: '34710',
    },
    billingType: 'one_time' as const,
  };
}

describe('IyzicoPaymentProvider', () => {
  it('creates a signed Checkout Form with server-side amount', async () => {
    const initialize = vi.fn<IyzicoClientAdapter['initialize']>().mockResolvedValue({
      status: 'success',
      conversationId: 'attempt-1',
      token: 'checkout-token',
      paymentPageUrl: 'https://sandbox-api.iyzipay.com/checkoutform/token',
      signature: signature(['attempt-1', 'checkout-token']),
    });
    const provider = new IyzicoPaymentProvider({
      config,
      client: { initialize, retrieve: vi.fn() },
    });

    await expect(provider.createCheckout(checkoutParams())).resolves.toEqual({
      checkoutUrl: 'https://sandbox-api.iyzipay.com/checkoutform/token',
      externalId: 'checkout-token',
    });
    expect(initialize).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: 'attempt-1',
      price: '1159.00',
      paidPrice: '1159.00',
      basketId: 'attempt-1',
      paymentGroup: 'SUBSCRIPTION',
      basketItems: [expect.objectContaining({ price: '1159.00', itemType: 'VIRTUAL' })],
    }));
  });

  it('retrieves and verifies a successful payment', async () => {
    const result = {
      status: 'success',
      paymentStatus: 'SUCCESS',
      paymentId: 'payment-42',
      currency: 'TRY',
      basketId: 'attempt-1',
      conversationId: 'attempt-1',
      paidPrice: 1159,
      price: 1159,
      token: 'checkout-token',
      fraudStatus: 1,
    };
    const retrieve = vi.fn<IyzicoClientAdapter['retrieve']>().mockResolvedValue({
      ...result,
      signature: signature([
        result.paymentStatus, result.paymentId, result.currency, result.basketId,
        result.conversationId, result.paidPrice, result.price, result.token,
      ]),
    });
    const provider = new IyzicoPaymentProvider({
      config,
      client: { initialize: vi.fn(), retrieve },
    });

    await expect(provider.verifyCheckout('checkout-token', { orderId: 'attempt-1' })).resolves.toMatchObject({
      status: 'paid',
      externalId: 'payment-42',
      amountPaidKurus: 115900,
      currency: 'TRY',
      metadata: { conversationId: 'attempt-1', basketId: 'attempt-1', token: 'checkout-token' },
    });
    expect(retrieve).toHaveBeenCalledWith({
      locale: 'tr',
      token: 'checkout-token',
      conversationId: 'attempt-1',
    });
  });

  it('rejects a response with an invalid iyzico signature', async () => {
    const provider = new IyzicoPaymentProvider({
      config,
      client: {
        initialize: vi.fn(),
        retrieve: vi.fn().mockResolvedValue({
          status: 'success', paymentStatus: 'SUCCESS', paymentId: 'p', currency: 'TRY',
          basketId: 'a', conversationId: 'a', paidPrice: 1, price: 1,
          token: 't', fraudStatus: 1, signature: 'invalid',
        }),
      },
    });

    await expect(provider.verifyCheckout('t')).rejects.toThrow(/imzasi/i);
  });
});
