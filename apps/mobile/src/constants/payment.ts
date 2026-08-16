/** Odeme yontemleri — API'deki CheckoutPaymentMethod ile birebir. */
export const PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'ONLINE', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Nakit',
  CARD: 'Kredi Kartı',
  TRANSFER: 'Havale',
  ONLINE: 'Online Ödeme',
  OTHER: 'Diğer',
};
