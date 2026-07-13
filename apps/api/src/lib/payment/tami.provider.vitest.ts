import { describe, expect, it, vi } from 'vitest';
import { TamiPaymentProvider, type PaymentHttpTransport } from './tami.provider.js';

describe('TamiPaymentProvider.createCheckout', () => {
  it('posts a hosted token request with normalized phone, decimal amount, order id and headers', async () => {
    const post = vi.fn().mockResolvedValue({
      oneTimeToken: 'token+/=',
      tokenCreateTime: '2026-07-13T09:00:00.000Z',
    });
    const transport: PaymentHttpTransport = { post: post as PaymentHttpTransport['post'] };

    const provider = new TamiPaymentProvider({
      config: {
        apiBaseUrl: 'https://sandbox-paymentapi.tami.com.tr',
        portalBaseUrl: 'https://sandbox-portal.tami.com.tr',
        merchantNumber: '77006950',
        terminalNumber: '84006953',
        secretKey: '0edad05a-7ea7-40f1-a80c-d600121ca51b',
        jwkKid: 'kid-1',
        jwkKey: 'key-1',
      },
      transport,
      correlationIdFactory: () => 'corr-123',
    });

    const result = await provider.createCheckout({
      businessId: 'business-1',
      plan: 'MONTHLY',
      orderId: 'order-123',
      amountKurus: 150050,
      currency: 'TRY',
      successUrl: 'https://randvy.com/api/subscription-return/tami?state=abc',
      cancelUrl: 'https://randvy.com/business-panel/subscription?cancelled=1',
      customerPhone: '905323999997',
      billingType: 'one_time',
    });

    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      'https://sandbox-paymentapi.tami.com.tr/hosted/create-one-time-hosted-token',
      {
        amount: 1500.5,
        orderId: 'order-123',
        successCallbackUrl: 'https://randvy.com/api/subscription-return/tami?state=abc',
        failCallbackUrl: 'https://randvy.com/business-panel/subscription?cancelled=1',
        mobilePhoneNumber: '905323999997',
        data: {
          businessId: 'business-1',
          plan: 'MONTHLY',
        },
      },
      expect.objectContaining({
        correlationId: 'corr-123',
        'PG-Auth-Token': expect.stringMatching(/^77006950:84006953:/),
      }),
    );
    expect(result).toEqual({
      checkoutUrl: 'https://sandbox-portal.tami.com.tr/hostedPaymentPage?token=token%2B%2F%3D',
      externalId: 'order-123',
      expiresAt: new Date('2026-07-13T09:15:00.000Z'),
    });
  });
});

describe('TamiPaymentProvider.verifyCheckout', () => {
  it.each([
    [{ status: 'SUCCESS', transactionStatus: 'AUTH' }, 'paid'],
    [{ status: 'NOT_COMPLETE' }, 'pending'],
    [{ status: 'FAIL' }, 'failed'],
    [{ status: 'TIME_OUT' }, 'failed'],
    [{ status: 'REVERSE' }, 'failed'],
  ] as const)('maps query status %j to %s', async (response, expectedStatus) => {
    const post = vi.fn().mockResolvedValue({
      orderId: 'order-123',
      amount: 1500.5,
      currency: 'TRY',
      ...response,
    });
    const transport: PaymentHttpTransport = { post: post as PaymentHttpTransport['post'] };

    const provider = new TamiPaymentProvider({
      config: {
        apiBaseUrl: 'https://sandbox-paymentapi.tami.com.tr',
        portalBaseUrl: 'https://sandbox-portal.tami.com.tr',
        merchantNumber: '77006950',
        terminalNumber: '84006953',
        secretKey: '0edad05a-7ea7-40f1-a80c-d600121ca51b',
        jwkKid: 'kid-1',
        jwkKey: Buffer.from('sandbox-tami-query-key').toString('base64url'),
      },
      transport,
      correlationIdFactory: () => 'corr-verify',
    });

    const result = await provider.verifyCheckout('order-123');

    expect(post).toHaveBeenCalledWith(
      'https://sandbox-paymentapi.tami.com.tr/payment/query',
      expect.objectContaining({
        orderId: 'order-123',
        isTransactionDetail: true,
        securityHash: expect.any(String),
      }),
      expect.objectContaining({
        correlationId: 'corr-verify',
        'PG-Api-Version': 'v3',
        'PG-Auth-Token': expect.stringMatching(/^77006950:84006953:/),
      }),
    );
    expect(result).toMatchObject({
      status: expectedStatus,
      externalId: 'order-123',
      amountPaidKurus: 150050,
      currency: 'TRY',
      providerPayload: {
        orderId: 'order-123',
        amount: 1500.5,
        currency: 'TRY',
        ...response,
      },
    });
  });
});
