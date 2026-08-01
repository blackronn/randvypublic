export type PaymentProviderName = 'stripe' | 'tami' | 'iyzico';

export interface PaymentCapabilities {
  oneTime: boolean;
  recurring: boolean;
}

const CAPABILITIES: Record<PaymentProviderName, PaymentCapabilities> = {
  stripe: { oneTime: true, recurring: true },
  tami: { oneTime: true, recurring: false },
  iyzico: { oneTime: false, recurring: true },
};

export function getPaymentCapabilities(provider: PaymentProviderName): PaymentCapabilities {
  return CAPABILITIES[provider];
}
