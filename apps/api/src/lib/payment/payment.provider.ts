export interface CheckoutParams {
  businessId: string;
  plan: string;
  orderId?: string;
  amountKurus: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
  customerPhone?: string;
  customerFirstName?: string;
  customerLastName?: string;
  customerIdentityNumber?: string;
  customerIp?: string;
  billingAddress?: {
    address: string;
    city: string;
    country: string;
    zipCode?: string;
  };
  billingType?: 'one_time' | 'recurring';
}

export interface CheckoutResult {
  checkoutUrl?: string;
  /** iyzico Subscription Checkout Form gibi sayfaya gomulmesi gereken icerik. */
  checkoutContent?: string;
  externalId: string;
  expiresAt?: Date;
  metadata?: Record<string, string>;
}

export interface ProviderSubscriptionData {
  subscriptionReferenceCode: string;
  customerReferenceCode: string;
  pricingPlanReferenceCode: string;
  providerStatus: string;
  startDate: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  orderReferenceCode: string;
}

export interface VerifyResult {
  status: 'paid' | 'pending' | 'failed' | 'expired';
  externalId: string;
  amountPaidKurus: number;
  currency: string;
  providerPayload?: Record<string, unknown>;
  metadata?: Record<string, string>;
  mode?: string | null;
  subscriptionId?: string | null;
  customerId?: string | null;
  subscriptionData?: ProviderSubscriptionData;
}

export interface RecurringSubscriptionParams {
  businessId: string;
  plan: string;
  amountKurus: number;
  currency: string;
  customerEmail: string;
}

export interface RecurringSubscriptionResult {
  subscriptionId: string;
  customerId: string;
}

export interface PaymentProvider {
  createCheckout(params: CheckoutParams): Promise<CheckoutResult>;
  verifyCheckout(externalId: string, context?: {
    orderId?: string;
    expectedAmountKurus?: number;
    expectedCurrency?: string;
  }): Promise<VerifyResult>;
  createRecurringSubscription?(params: RecurringSubscriptionParams): Promise<RecurringSubscriptionResult>;
  cancelSubscription?(subscriptionId: string): Promise<void>;
  cancelSubscriptionImmediate?(subscriptionId: string): Promise<void>;
  renewSubscription?(subscriptionId: string): Promise<void>;
}
