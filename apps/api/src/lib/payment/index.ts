import { IyzicoPaymentProvider } from './iyzico.provider.js';
import { getPaymentCapabilities, type PaymentProviderName } from './payment-capabilities.js';
import type { PaymentProvider } from './payment.provider.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

export function getSelectedPaymentProviderName(env: NodeJS.ProcessEnv = process.env): PaymentProviderName {
  const provider = (env.PAYMENT_PROVIDER ?? 'iyzico').trim().toLowerCase();
  if (provider === 'iyzico') {
    return 'iyzico';
  }

  throw new AppError('Gecersiz payment provider ayari', 503, ErrorCodes.SERVICE_UNAVAILABLE);
}

export function getPaymentProvider(): PaymentProvider {
  getSelectedPaymentProviderName();
  return new IyzicoPaymentProvider();
}

export function getSelectedPaymentCapabilities(env: NodeJS.ProcessEnv = process.env) {
  return getPaymentCapabilities(getSelectedPaymentProviderName(env));
}

export type { PaymentProvider, CheckoutResult, VerifyResult } from './payment.provider.js';
