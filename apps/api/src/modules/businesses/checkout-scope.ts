type CheckoutRole = 'BUSINESS_OWNER' | 'STAFF';

export function resolveCheckoutStaffScope(
  role: CheckoutRole,
  mine: boolean,
  ownStaffId?: string,
): { staffId?: string; empty?: boolean } {
  if (role === 'STAFF') {
    return ownStaffId ? { staffId: ownStaffId } : { empty: true };
  }
  if (mine && ownStaffId) return { staffId: ownStaffId };
  return {};
}
