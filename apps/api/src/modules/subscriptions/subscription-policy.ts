const PURCHASE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const PLAN_KEYS = new Set(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']);
const PLAN_MONTHS: Record<string, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  BIANNUAL: 6,
  ANNUAL: 12,
};

export interface PaidSubscription {
  status: string;
  endDate: Date;
  source?: string;
  isRecurring?: boolean;
}

export function canPurchaseSubscription(
  subscription: PaidSubscription | null | undefined,
  now = new Date(),
  requestedSource?: string,
): boolean {
  if (!subscription) return true;
  if (subscription.status !== 'ACTIVE' && subscription.status !== 'CANCELLED') return true;
  if (requestedSource && subscription.source && subscription.source !== requestedSource) return false;
  if (subscription.source === 'IYZICO' && subscription.endDate > now) return false;
  // Provider tarafinda otomatik yenilenen abonelik icin ikinci checkout acmak
  // iki aktif abonelik ve iki tahsilat riski yaratir. Iptal edilirse mevcut
  // odeme donemi bitene kadar yeni kanal da acilmaz; sonra yeni plan alinabilir.
  if (subscription.isRecurring && subscription.endDate > now) return false;
  const insideRenewalWindow = subscription.endDate.getTime() - now.getTime() <= PURCHASE_WINDOW_MS;
  if (!insideRenewalWindow) return false;
  return true;
}

export function resolveCheckoutMetadata(
  metadata: Record<string, string> | null | undefined,
  businessId: string,
): { plan: string; billingType: 'one_time' | 'recurring' } {
  if (!metadata || metadata.businessId !== businessId) {
    throw new Error('Bu ödeme başka bir işletmeye ait');
  }
  if (!PLAN_KEYS.has(metadata.plan)) {
    throw new Error('Ödeme planı bilgisi geçersiz');
  }

  return {
    plan: metadata.plan,
    billingType: metadata.billingType === 'recurring' ? 'recurring' : 'one_time',
  };
}

export function addCalendarMonths(base: Date, months: number): Date {
  const result = new Date(base);
  const originalDay = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

export function planMonthsForKey(plan: string): number {
  const months = PLAN_MONTHS[plan];
  if (!months) throw new Error('Geçersiz abonelik planı');
  return months;
}
