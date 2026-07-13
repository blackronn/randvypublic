import { getStripe } from './stripe.client.js';
import type { CheckoutParams, CheckoutResult, PaymentProvider, VerifyResult } from './payment.provider.js';

export class StripePaymentProvider implements PaymentProvider {
  /** Paylaşılan lazy Stripe client — key yoksa ilk kullanımda 503 fırlatır. */
  private get stripe() {
    return getStripe();
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const recurring = params.billingType === 'recurring';
    const session = await this.stripe.checkout.sessions.create({
      mode: recurring ? 'subscription' : 'payment',
      line_items: [
        {
          price_data: {
            currency: params.currency,
            product_data: {
              name: `Appointly ${params.plan} Abonelik`,
              description: recurring
                ? 'Aylık otomatik yenilenen abonelik'
                : 'İşletme yönetim platformu',
            },
            unit_amount: params.amountKurus,
            // recurring → her ay aynı tutar otomatik çekilir
            ...(recurring ? { recurring: { interval: 'month' as const, interval_count: 1 } } : {}),
          },
          quantity: 1,
        },
      ],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      customer_email: params.customerEmail,
      metadata: {
        businessId: params.businessId,
        plan: params.plan,
        billingType: recurring ? 'recurring' : 'one_time',
      },
      ...(recurring
        ? { subscription_data: { metadata: { businessId: params.businessId, plan: params.plan } } }
        : {}),
      payment_method_types: ['card'],
    });

    return {
      checkoutUrl: session.url!,
      externalId: session.id,
      expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined,
    };
  }

  async verifyCheckout(externalId: string): Promise<VerifyResult> {
    const session = await this.stripe.checkout.sessions.retrieve(externalId);
    const status: VerifyResult['status'] =
      session.status === 'expired'
        ? 'expired'
        : session.payment_status === 'paid' || session.payment_status === 'no_payment_required'
          ? 'paid'
          : session.status === 'open'
            ? 'pending'
            : 'failed';

    return {
      status,
      externalId: session.id,
      amountPaidKurus: session.amount_total ?? 0,
      currency: session.currency ?? 'try',
      metadata: session.metadata as Record<string, string>,
      mode: session.mode,
      subscriptionId:
        typeof session.subscription === 'string'
          ? session.subscription
          : (session.subscription?.id ?? null),
      customerId:
        typeof session.customer === 'string'
          ? session.customer
          : (session.customer?.id ?? null),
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
