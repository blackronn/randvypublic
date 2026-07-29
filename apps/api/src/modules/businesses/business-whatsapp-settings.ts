export interface WhatsAppEligibleSubscription {
  status: string;
  endDate: Date;
}

export interface WhatsAppEligibleBusiness {
  isActive: boolean;
  isApproved: boolean;
  subscription: WhatsAppEligibleSubscription | null;
}

const ELIGIBLE_SUBSCRIPTION_STATUSES = new Set(['TRIALING', 'ACTIVE', 'CANCELLED']);

/**
 * WhatsApp işletme özelliği yalnızca yayında olan ve kullanım hakkı devam eden
 * işletmelere açıktır. TRIALING ücretsiz denemeyi; CANCELLED ise ödenmiş dönem
 * bitene kadarki erişimi temsil eder.
 */
export function canUseBusinessWhatsApp(
  business: WhatsAppEligibleBusiness,
  now = new Date(),
): boolean {
  return business.isActive
    && business.isApproved
    && !!business.subscription
    && ELIGIBLE_SUBSCRIPTION_STATUSES.has(business.subscription.status)
    && business.subscription.endDate.getTime() > now.getTime();
}
