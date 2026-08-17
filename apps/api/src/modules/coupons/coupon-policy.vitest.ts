import { describe, expect, it } from 'vitest';
import {
  eligibleTotal,
  normalizeCouponCode,
  resolveCouponDiscount,
  type CouponContext,
  type CouponRules,
} from './coupon-policy.js';

// Tutarlar kurus: 10_000 = 100 TL.
function rules(over: Partial<CouponRules> = {}): CouponRules {
  return {
    discountType: 'PERCENTAGE',
    discountValue: 20,
    maxDiscount: null,
    minSubtotal: 0,
    usageLimit: null,
    perCustomerLimit: null,
    startsAt: null,
    endsAt: null,
    firstTimeOnly: false,
    serviceIds: [],
    categoryIds: [],
    isActive: true,
    ...over,
  };
}

function context(over: Partial<CouponContext> = {}): CouponContext {
  return {
    now: new Date(2026, 7, 20),
    items: [{ serviceId: 's1', categoryId: 'c1', itemType: 'SERVICE', lineTotal: 100_000 }],
    totalUses: 0,
    customerUses: 0,
    isReturningCustomer: false,
    ...over,
  };
}

describe('normalizeCouponCode', () => {
  it('upper-cases and strips spaces so the customer cannot mistype it', () => {
    expect(normalizeCouponCode(' yeni20 ')).toBe('YENI20');
    expect(normalizeCouponCode('yaz indirimi')).toBe('YAZINDIRIMI');
  });

  it('does NOT use Turkish locale casing', () => {
    // toLocaleUpperCase('tr') 'i' -> 'İ' yapar. Isletme "YENI20" tanimlayip
    // musteri "yeni20" yazsaydi kod "YENİ20" olur ve eslesmezdi.
    expect(normalizeCouponCode('indirim')).toBe('INDIRIM');
    // Iki taraf da ayni sonuca varmali: yazan da okuyan da.
    expect(normalizeCouponCode('YENI20')).toBe(normalizeCouponCode('yeni20'));
  });

  it('folds the Turkish dotted I that a phone keyboard produces', () => {
    // Telefon klavyesi otomatik buyuk harfte 'i' yerine 'İ' uretebilir ve
    // ASCII toUpperCase bunu geri katlayamaz: 'İ'.toUpperCase() === 'İ'.
    // Katlanmasaydi musteri gecerli kodu yazip "gecersiz" cevabi alirdi.
    expect(normalizeCouponCode('YENİ20')).toBe('YENI20');
    expect(normalizeCouponCode('yenı20')).toBe('YENI20');
    // Dort yazim da tek bir kupona gitmeli.
    const forms = ['YENI20', 'yeni20', 'YENİ20', 'yenı20'].map(normalizeCouponCode);
    expect(new Set(forms).size).toBe(1);
  });
});

describe('eligibleTotal', () => {
  it('excludes product lines', () => {
    // Hizmet kuponu urune uygulanirsa isletme maliyeti sabit bir mali
    // indirimli satmis olur.
    const total = eligibleTotal(rules(), [
      { serviceId: 's1', categoryId: null, itemType: 'SERVICE', lineTotal: 50_000 },
      { serviceId: null, categoryId: null, itemType: 'PRODUCT', lineTotal: 30_000 },
    ]);
    expect(total).toBe(50_000);
  });

  it('limits to the listed services when a service filter exists', () => {
    const total = eligibleTotal(rules({ serviceIds: ['s1'] }), [
      { serviceId: 's1', categoryId: null, itemType: 'SERVICE', lineTotal: 40_000 },
      { serviceId: 's2', categoryId: null, itemType: 'SERVICE', lineTotal: 60_000 },
    ]);
    expect(total).toBe(40_000);
  });

  it('accepts a line matching either the service or the category filter', () => {
    const total = eligibleTotal(rules({ serviceIds: ['sX'], categoryIds: ['c1'] }), [
      { serviceId: 's1', categoryId: 'c1', itemType: 'SERVICE', lineTotal: 40_000 },
    ]);
    expect(total).toBe(40_000);
  });
});

describe('resolveCouponDiscount', () => {
  it('applies a percentage discount', () => {
    const result = resolveCouponDiscount(rules({ discountValue: 20 }), context());
    expect(result).toEqual({ ok: true, discount: 20_000, eligibleTotal: 100_000 });
  });

  it('applies a fixed discount', () => {
    const result = resolveCouponDiscount(
      rules({ discountType: 'FIXED_AMOUNT', discountValue: 15_000 }), context(),
    );
    expect(result.ok && result.discount).toBe(15_000);
  });

  it('caps a percentage discount at maxDiscount', () => {
    const result = resolveCouponDiscount(
      rules({ discountValue: 50, maxDiscount: 10_000 }), context(),
    );
    expect(result.ok && result.discount).toBe(10_000);
  });

  it('never discounts more than the eligible total', () => {
    // Aksi halde adisyon eksiye duser ve isletme musteriye para verir.
    const result = resolveCouponDiscount(
      rules({ discountType: 'FIXED_AMOUNT', discountValue: 500_000 }), context(),
    );
    expect(result.ok && result.discount).toBe(100_000);
  });

  it('rejects an inactive or expired coupon', () => {
    expect(resolveCouponDiscount(rules({ isActive: false }), context()).ok).toBe(false);
    expect(resolveCouponDiscount(
      rules({ endsAt: new Date(2026, 7, 19) }), context(),
    ).ok).toBe(false);
    expect(resolveCouponDiscount(
      rules({ startsAt: new Date(2026, 7, 21) }), context(),
    ).ok).toBe(false);
  });

  it('respects the total and per-customer usage limits', () => {
    expect(resolveCouponDiscount(
      rules({ usageLimit: 5 }), context({ totalUses: 5 }),
    ).ok).toBe(false);
    expect(resolveCouponDiscount(
      rules({ perCustomerLimit: 1 }), context({ customerUses: 1 }),
    ).ok).toBe(false);
  });

  it('blocks a returning customer on a first-time-only coupon', () => {
    const result = resolveCouponDiscount(
      rules({ firstTimeOnly: true }), context({ isReturningCustomer: true }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('ilk ziyarette');
  });

  it('rejects when the eligible total is below the minimum', () => {
    const result = resolveCouponDiscount(rules({ minSubtotal: 200_000 }), context());
    expect(result.ok).toBe(false);
  });

  it('rejects when the coupon matches no line on the checkout', () => {
    const result = resolveCouponDiscount(
      rules({ serviceIds: ['baska-hizmet'] }), context(),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('geçerli değil');
  });

  it('rejects a product-only checkout', () => {
    const result = resolveCouponDiscount(rules(), context({
      items: [{ serviceId: null, categoryId: null, itemType: 'PRODUCT', lineTotal: 50_000 }],
    }));
    expect(result.ok).toBe(false);
  });
});
