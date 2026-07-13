import { describe, expect, it } from 'vitest';
import { canUseRecurring, parsePaymentReturn } from './payment-checkout';

describe('payment checkout helpers', () => {
  it('disables recurring when provider capabilities do not support it', () => {
    expect(canUseRecurring({ oneTime: true, recurring: false })).toBe(false);
  });

  it('parses a valid payment return', () => {
    expect(parsePaymentReturn('?attempt_id=a1&payment_status=pending')).toEqual({
      attemptId: 'a1',
      status: 'pending',
    });
  });

  it('rejects empty or invalid payment return parameters', () => {
    expect(parsePaymentReturn('?attempt_id=&payment_status=paid')).toBeNull();
    expect(parsePaymentReturn('?attempt_id=a1&payment_status=unknown')).toBeNull();
  });
});
