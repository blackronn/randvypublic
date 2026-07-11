import { describe, expect, it } from 'vitest';
import { resolveCheckoutStaffScope } from './checkout-scope.js';

describe('resolveCheckoutStaffScope', () => {
  it('shows all business checkouts to an owner without a staff profile', () => {
    expect(resolveCheckoutStaffScope('BUSINESS_OWNER', true, undefined)).toEqual({});
  });

  it('shows no checkouts to a staff user without an active staff profile', () => {
    expect(resolveCheckoutStaffScope('STAFF', true, undefined)).toEqual({ empty: true });
  });

  it('limits personal checkout view to the active staff profile', () => {
    expect(resolveCheckoutStaffScope('BUSINESS_OWNER', true, 'staff-id')).toEqual({ staffId: 'staff-id' });
  });
});
