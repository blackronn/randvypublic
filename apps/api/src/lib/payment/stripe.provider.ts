import { getStripe } from './stripe.client.js';
import type { CheckoutParams, CheckoutResult, PaymentProvider, VerifyResult } from './payment.provider.js';

export class StripePaymentProvider implements PaymentProvider {
  /** Paylaşılan lazy Stripe client — key yoksa ilk kullanımda 503 fırlatır. */
  private get stripe() {
    return getStripe();
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: params.currency,
            product_data: {
              name: `Appointly ${params.plan} Abonelik`,
              description: 'İşletme yönetim platformu',
            },
            unit_amount: params.amountKurus,
          },
          quantity: 1,
        },
      ],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      customer_email: params.customerEmail,
      metadata: { businessId: params.businessId, plan: params.plan },
      payment_method_types: ['card'],
    });

    return { checkoutUrl: session.url!, sessionId: session.id };
  }

  async verifyCheckout(sessionId: string): Promise<VerifyResult> {
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    return {
      status: session.payment_status as VerifyResult['status'],
      amountPaid: (session.amount_total ?? 0) / 100,
      currency: session.currency ?? 'try',
      metadata: session.metadata as Record<string, string>,
    };
  }

  // ─── Recurring Subscription Methods ───────────────────────────────────────

  /**
   * Recurring subscription oluştur (Stripe Billing)
   */
  async createRecurringSubscription(params: {
    businessId: string;
    plan: string;
    amountKurus: number;
    currency: string;
    customerEmail: string;
  }): Promise<{ subscriptionId: string; customerId: string }> {
    // 1. Müşteri oluştur
    const customer = await this.stripe.customers.create({
      email: params.customerEmail,
      metadata: { businessId: params.businessId },
    });

    // 2. Product oluştur
    const product = await this.stripe.products.create({
      name: `Appointly ${params.plan} Abonelik`,
      description: 'İşletme yönetim platformu',
      metadata: { plan: params.plan },
    });

    // 3. Recurring price oluştur
    const { interval, interval_count } = this.getPlanBilling(params.plan);
    const price = await this.stripe.prices.create({
      product: product.id,
      currency: params.currency.toLowerCase(),
      unit_amount: params.amountKurus,
      recurring: {
        interval,
        interval_count,
      },
    });

    // 4. Subscription oluştur
    const subscription = await this.stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: price.id }],
      payment_behavior: 'default_incomplete',
      payment_settings: {
        save_default_payment_method: 'on_subscription',
      },
      metadata: {
        businessId: params.businessId,
        plan: params.plan,
      },
    });

    return {
      subscriptionId: subscription.id,
      customerId: customer.id,
    };
  }

  /**
   * Subscription iptal et (dönem sonu)
   */
  async cancelSubscription(subscriptionId: string): Promise<void> {
    await this.stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: true,
    });
  }

  /**
   * Subscription iptal (hemen)
   */
  async cancelSubscriptionImmediate(subscriptionId: string): Promise<void> {
    // stripe v22: `subscriptions.del` kaldırıldı; hemen iptal için `cancel`.
    await this.stripe.subscriptions.cancel(subscriptionId);
  }

  /**
   * Subscription yenile (iptal geri al)
   */
  async renewSubscription(subscriptionId: string): Promise<void> {
    await this.stripe.subscriptions.update(subscriptionId, {
      cancel_at_period_end: false,
    });
  }

  /**
   * Plan interval ve count'ı döndür
   */
  private getPlanBilling(
    plan: string,
  ): { interval: 'month' | 'year'; interval_count: number } {
    switch (plan) {
      case 'MONTHLY':
        return { interval: 'month', interval_count: 1 };
      case 'QUARTERLY':
        return { interval: 'month', interval_count: 3 };
      case 'BIANNUAL':
        return { interval: 'month', interval_count: 6 };
      case 'ANNUAL':
        return { interval: 'year', interval_count: 1 };
      default:
        return { interval: 'month', interval_count: 1 };
    }
  }
}
