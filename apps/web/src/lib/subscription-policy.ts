const PURCHASE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

interface SubscriptionSummary {
  status: string;
  endDate: string;
}

export function canRenewSubscription(
  subscription: SubscriptionSummary | null | undefined,
  now = new Date(),
): boolean {
  if (!subscription) return true;
  if (subscription.status !== 'ACTIVE' && subscription.status !== 'CANCELLED') return true;
  return new Date(subscription.endDate).getTime() - now.getTime() <= PURCHASE_WINDOW_MS;
}
