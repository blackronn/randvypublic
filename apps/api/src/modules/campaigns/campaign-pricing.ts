export type CampaignPriceRule = {
  id: string;
  name: string;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: number | { toNumber(): number };
  appliesToAllServices: boolean;
  services: Array<{ serviceId: string }>;
};

function numberValue(value: number | { toNumber(): number }): number {
  return typeof value === 'number' ? value : value.toNumber();
}

function discounted(value: number, rule: CampaignPriceRule): number {
  const amount = numberValue(rule.discountValue);
  const result = rule.discountType === 'PERCENTAGE'
    ? value * (1 - amount / 100)
    : value - amount;
  return Math.max(0, Math.round(result * 100) / 100);
}

export function resolveCampaignPrice(
  service: { id: string; price: number; maxPrice?: number | null },
  campaigns: CampaignPriceRule[],
) {
  const applicable = campaigns.filter(
    (campaign) =>
      campaign.appliesToAllServices
      || campaign.services.some((item) => item.serviceId === service.id),
  );

  let bestCampaign: CampaignPriceRule | null = null;
  let bestPrice = service.price;
  let bestMaxPrice = service.maxPrice ?? null;
  for (const campaign of applicable) {
    const candidate = discounted(service.price, campaign);
    if (candidate < bestPrice) {
      bestCampaign = campaign;
      bestPrice = candidate;
      bestMaxPrice = service.maxPrice == null ? null : discounted(service.maxPrice, campaign);
    }
  }

  return {
    price: bestPrice,
    maxPrice: bestMaxPrice,
    originalPrice: bestCampaign ? service.price : null,
    originalMaxPrice: bestCampaign ? service.maxPrice ?? null : null,
    campaign: bestCampaign
      ? {
          id: bestCampaign.id,
          name: bestCampaign.name,
          discountType: bestCampaign.discountType,
          discountValue: numberValue(bestCampaign.discountValue),
        }
      : null,
  };
}
