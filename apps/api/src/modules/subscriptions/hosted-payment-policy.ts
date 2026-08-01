import type { VerifyResult } from '../../lib/payment/payment.provider.js';

export function validateHostedPayment(input: {
  provider: 'STRIPE' | 'TAMI' | 'IYZICO';
  verification: VerifyResult;
  attemptId: string;
  externalOrderId: string;
  businessId: string;
  plan: string;
  expectedAmountKurus: number;
  expectedCurrency: string;
}): 'paid' | 'pending' | 'failed' {
  const { verification } = input;
  if (verification.status === 'pending') return 'pending';
  if (verification.status !== 'paid') return 'failed';
  if (verification.amountPaidKurus !== input.expectedAmountKurus) return 'failed';
  if (verification.currency.toUpperCase() !== input.expectedCurrency.toUpperCase()) return 'failed';

  if (input.provider === 'TAMI') {
    return verification.externalId === input.externalOrderId ? 'paid' : 'failed';
  }
  if (input.provider === 'IYZICO') {
    if (verification.mode === 'subscription') {
      return verification.metadata?.conversationId === input.attemptId
        && verification.subscriptionData?.orderReferenceCode === verification.externalId
        && Boolean(verification.subscriptionData.subscriptionReferenceCode)
        ? 'paid'
        : 'failed';
    }
    return verification.metadata?.conversationId === input.attemptId
      && verification.metadata?.basketId === input.attemptId
      ? 'paid'
      : 'failed';
  }

  return verification.metadata?.businessId === input.businessId
    && verification.metadata?.plan === input.plan
    ? 'paid'
    : 'failed';
}
