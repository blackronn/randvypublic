import { describe, expect, it } from 'vitest';
import { getPaymentCapabilities } from './payment-capabilities.js';

describe('getPaymentCapabilities', () => {
  it('returns one-time only capabilities for Tami', () => {
    expect(getPaymentCapabilities('tami')).toEqual({ oneTime: true, recurring: false });
  });

  it('returns recurring capabilities for Stripe', () => {
    expect(getPaymentCapabilities('stripe')).toEqual({ oneTime: true, recurring: true });
  });

  it('returns subscription-only capabilities for iyzico Subscription Checkout Form', () => {
    expect(getPaymentCapabilities('iyzico')).toEqual({ oneTime: false, recurring: true });
  });
});
