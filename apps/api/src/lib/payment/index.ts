import { StripePaymentProvider } from './stripe.provider.js';
import { TamiPaymentProvider } from './tami.provider.js';
import { IyzicoPaymentProvider } from './iyzico.provider.js';
import { getPaymentCapabilities, type PaymentProviderName } from './payment-capabilities.js';
import type { PaymentProvider } from './payment.provider.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

export function getSelectedPaymentProviderName(env: NodeJS.ProcessEnv = process.env): PaymentProviderName {
  const provider = (env.PAYMENT_PROVIDER ?? 'stripe').trim().toLowerCase();
  if (provider === 'stripe' || provider === 'tami' || provider === 'iyzico') {
    return provider;
  }

  throw new AppError('Gecersiz payment provider ayari', 503, ErrorCodes.SERVICE_UNAVAILABLE);
}

export function getPaymentProvider(): PaymentProvider {
  switch (getSelectedPaymentProviderName()) {
    case 'stripe':
      return new StripePaymentProvider();
    case 'tami':
      return new TamiPaymentProvider();
    case 'iyzico':
      return new IyzicoPaymentProvider();
  }
}

export function getSelectedPaymentCapabilities(env: NodeJS.ProcessEnv = process.env) {
  return getPaymentCapabilities(getSelectedPaymentProviderName(env));
}

export type { PaymentProvider, CheckoutResult, VerifyResult } from './payment.provider.js';
