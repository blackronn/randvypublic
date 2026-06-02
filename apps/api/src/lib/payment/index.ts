import { StripePaymentProvider } from './stripe.provider.js';
import type { PaymentProvider } from './payment.provider.js';

export function getPaymentProvider(): PaymentProvider {
  const provider = process.env.PAYMENT_PROVIDER ?? 'stripe';

  switch (provider) {
    case 'stripe':
      return new StripePaymentProvider();
    // case 'iyzico':
    //   return new IyzicoPaymentProvider();
    // case 'paytr':
    //   return new PayTRPaymentProvider();
    default:
      throw new Error(`Bilinmeyen payment provider: ${provider}`);
  }
}

export type { PaymentProvider, CheckoutResult, VerifyResult } from './payment.provider.js';
