import { describe, expect, it } from 'vitest';
import { resolveCampaignPrice } from './campaign-pricing.js';

describe('campaign pricing', () => {
  it('applies a service percentage campaign and preserves the original price', () => {
    const result = resolveCampaignPrice(
      { id: 'service-1', price: 1000, maxPrice: null },
      [{
        id: 'campaign-1', name: 'Yaz indirimi', discountType: 'PERCENTAGE',
        discountValue: 25, appliesToAllServices: false,
        services: [{ serviceId: 'service-1' }],
      }],
    );
    expect(result.price).toBe(750);
    expect(result.originalPrice).toBe(1000);
    expect(result.campaign?.name).toBe('Yaz indirimi');
  });

  it('selects the campaign that gives the customer the lowest price', () => {
    const result = resolveCampaignPrice(
      { id: 'service-1', price: 1000, maxPrice: 1200 },
      [
        { id: 'c1', name: '%10', discountType: 'PERCENTAGE', discountValue: 10, appliesToAllServices: true, services: [] },
        { id: 'c2', name: '250 TL', discountType: 'FIXED_AMOUNT', discountValue: 250, appliesToAllServices: true, services: [] },
      ],
    );
    expect(result.price).toBe(750);
    expect(result.maxPrice).toBe(950);
    expect(result.campaign?.id).toBe('c2');
  });
});
