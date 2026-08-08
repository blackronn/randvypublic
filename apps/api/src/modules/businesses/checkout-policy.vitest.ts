import { describe, expect, it } from 'vitest';
import { calculateCheckoutTotal, canManageCheckout } from './checkout-policy.js';

describe('checkout policy', () => {
  it('calculates the persisted total from editable values', () => {
    expect(calculateCheckoutTotal({ subtotal: 10_000, discount: 1_000, tipAmount: 500 })).toBe(9_500);
  });

  it('lets owners manage business checkouts and limits staff to their own', () => {
    expect(canManageCheckout('BUSINESS_OWNER', undefined, 'staff-a')).toBe(true);
    expect(canManageCheckout('STAFF', 'staff-a', 'staff-a')).toBe(true);
    expect(canManageCheckout('STAFF', 'staff-a', 'staff-b')).toBe(false);
    expect(canManageCheckout('STAFF', undefined, null)).toBe(false);
  });
});
