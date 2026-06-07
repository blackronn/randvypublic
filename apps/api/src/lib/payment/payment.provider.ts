export interface CheckoutParams {
  businessId: string;
  plan: string;
  amountKurus: number;   // en küçük birim (kuruş / cent)
  currency: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
  /**
   * 'one_time' (varsayılan): tek seferlik peşin ödeme (mode: payment).
   * 'recurring': aylık otomatik yenilenen abonelik (mode: subscription).
   */
  billingType?: 'one_time' | 'recurring';
}

export interface CheckoutResult {
  checkoutUrl: string;
  sessionId: string;
}

export interface VerifyResult {
  status: 'paid' | 'unpaid' | 'expired';
  amountPaid: number;   // TL cinsinden
  currency: string;
  metadata?: Record<string, string>;
  /** Checkout modu: 'payment' (tek seferlik) | 'subscription' (recurring). */
  mode?: string | null;
  /** recurring ise Stripe subscription ID (webhook ile yenileme için saklanır). */
  subscriptionId?: string | null;
  /** recurring ise Stripe customer ID. */
  customerId?: string | null;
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

/** Yeni provider eklemek için bu interface'i implement et */
export interface PaymentProvider {
  createCheckout(params: CheckoutParams): Promise<CheckoutResult>;
  verifyCheckout(sessionId: string): Promise<VerifyResult>;

  // Recurring subscription methods (Stripe Billing)
  createRecurringSubscription?(params: RecurringSubscriptionParams): Promise<RecurringSubscriptionResult>;
  cancelSubscription?(subscriptionId: string): Promise<void>;
  cancelSubscriptionImmediate?(subscriptionId: string): Promise<void>;
  renewSubscription?(subscriptionId: string): Promise<void>;
}
