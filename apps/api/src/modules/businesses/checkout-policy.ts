type CheckoutRole = 'BUSINESS_OWNER' | 'STAFF';

export function calculateCheckoutTotal(input: {
  subtotal: number;
  discount: number;
  tipAmount: number;
}): number {
  return input.subtotal - input.discount + input.tipAmount;
}

export function canManageCheckout(
  role: CheckoutRole,
  ownStaffId: string | undefined,
  checkoutStaffId: string | null,
): boolean {
  if (role === 'BUSINESS_OWNER') return true;
  return Boolean(ownStaffId && checkoutStaffId === ownStaffId);
}
