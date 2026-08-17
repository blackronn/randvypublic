import { describe, expect, it } from 'vitest';
import {
  calculateLineCommission,
  commissionBase,
  earnedPortion,
  pickRule,
  type CommissionLine,
  type CommissionRule,
} from './commission-policy.js';

// Tutarlar kurus: 10_000 = 100 TL.
function rule(over: Partial<CommissionRule> = {}): CommissionRule {
  return {
    id: 'r1',
    staffId: null,
    serviceId: null,
    basis: 'SERVICE',
    basisAmount: 'LINE_NET',
    rateType: 'PERCENTAGE',
    rateValue: 20,
    thresholdAmount: null,
    isActive: true,
    ...over,
  };
}

function line(over: Partial<CommissionLine> = {}): CommissionLine {
  return {
    itemType: 'SERVICE',
    serviceId: 's1',
    staffId: 'staff-1',
    unitPrice: 100_000,
    unitCost: null,
    quantity: 1,
    discount: 0,
    allocatedDiscount: 0,
    ...over,
  };
}

describe('pickRule', () => {
  it('prefers staff+service over staff-only over service-only over default', () => {
    const rules = [
      rule({ id: 'varsayilan' }),
      rule({ id: 'hizmet', serviceId: 's1' }),
      rule({ id: 'personel', staffId: 'staff-1' }),
      rule({ id: 'ikisi', staffId: 'staff-1', serviceId: 's1' }),
    ];
    expect(pickRule(rules, line(), 0)?.id).toBe('ikisi');
    expect(pickRule(rules.slice(0, 3), line(), 0)?.id).toBe('personel');
    expect(pickRule(rules.slice(0, 2), line(), 0)?.id).toBe('hizmet');
    expect(pickRule(rules.slice(0, 1), line(), 0)?.id).toBe('varsayilan');
  });

  it('ignores rules for a different basis', () => {
    const rules = [rule({ basis: 'PRODUCT' })];
    expect(pickRule(rules, line({ itemType: 'SERVICE' }), 0)).toBeNull();
  });

  it('ignores a threshold rule until the period revenue reaches it', () => {
    const rules = [rule({ id: 'esikli', thresholdAmount: 500_000 })];
    expect(pickRule(rules, line(), 400_000)).toBeNull();
    expect(pickRule(rules, line(), 500_000)?.id).toBe('esikli');
  });

  it('picks the highest reached tier', () => {
    // Kademeli prim: 50 binde %20, 100 binde %25.
    const rules = [
      rule({ id: 'dusuk', thresholdAmount: 50_000, rateValue: 20 }),
      rule({ id: 'yuksek', thresholdAmount: 100_000, rateValue: 25 }),
    ];
    expect(pickRule(rules, line(), 60_000)?.id).toBe('dusuk');
    expect(pickRule(rules, line(), 120_000)?.id).toBe('yuksek');
  });

  it('ignores inactive rules', () => {
    expect(pickRule([rule({ isActive: false })], line(), 0)).toBeNull();
  });
});

describe('commissionBase', () => {
  it('subtracts line and allocated discounts', () => {
    const base = commissionBase(rule(), line({ discount: 10_000, allocatedDiscount: 20_000 }));
    expect(base).toBe(70_000);
  });

  it('uses gross profit for products so the business does not lose money', () => {
    // 900 alis, 1.000 satis. LINE_NET ile %20 prim 200 olur ama kar 100'dur.
    const productLine = line({ itemType: 'PRODUCT', unitPrice: 1_000, unitCost: 900 });
    expect(commissionBase(rule({ basisAmount: 'LINE_NET' }), productLine)).toBe(1_000);
    expect(commissionBase(rule({ basisAmount: 'GROSS_PROFIT' }), productLine)).toBe(100);
  });

  it('falls back to line net when the cost snapshot is missing', () => {
    // Eski kayit veya silinmis urun: maliyet bilinmiyorsa kar hesaplanamaz.
    const base = commissionBase(rule({ basisAmount: 'GROSS_PROFIT' }), line({ unitCost: null }));
    expect(base).toBe(100_000);
  });

  it('never returns a negative base', () => {
    // Maliyetin altina indirim yapilmis satista prim matrahi eksiye dusmemeli.
    const base = commissionBase(
      rule({ basisAmount: 'GROSS_PROFIT' }),
      line({ itemType: 'PRODUCT', unitPrice: 1_000, unitCost: 1_500 }),
    );
    expect(base).toBe(0);
  });
});

describe('calculateLineCommission', () => {
  it('computes a percentage commission', () => {
    const result = calculateLineCommission([rule()], line(), 0);
    expect(result).toMatchObject({ staffId: 'staff-1', baseAmount: 100_000, amount: 20_000 });
  });

  it('multiplies a fixed rate by quantity', () => {
    // Iki sise sampuan satan personel iki kez hak eder.
    const result = calculateLineCommission(
      [rule({ rateType: 'FIXED_AMOUNT', rateValue: 500 })],
      line({ quantity: 2 }),
      0,
    );
    expect(result?.amount).toBe(1_000);
  });

  it('returns null without a staff member on the line', () => {
    expect(calculateLineCommission([rule()], line({ staffId: null }), 0)).toBeNull();
  });

  it('returns null when no rule matches', () => {
    expect(calculateLineCommission([], line(), 0)).toBeNull();
  });

  it('returns null when the discount wiped out the base', () => {
    const result = calculateLineCommission([rule()], line({ allocatedDiscount: 100_000 }), 0);
    expect(result).toBeNull();
  });
});

describe('earnedPortion', () => {
  it('earns proportionally to what was collected', () => {
    // 1.000 TL adisyonun yarisi tahsil edildiyse primin de yarisi hak edilir.
    expect(earnedPortion(20_000, 100_000, 50_000)).toBe(10_000);
  });

  it('earns everything when fully collected', () => {
    expect(earnedPortion(20_000, 100_000, 100_000)).toBe(20_000);
  });

  it('earns nothing before any collection', () => {
    // Hic tahsil edilmemis satistan prim odenmemeli.
    expect(earnedPortion(20_000, 100_000, 0)).toBe(0);
  });

  it('never exceeds the accrued amount on overpayment', () => {
    expect(earnedPortion(20_000, 100_000, 150_000)).toBe(20_000);
  });

  it('treats a zero-total checkout as fully earned', () => {
    expect(earnedPortion(20_000, 0, 0)).toBe(20_000);
  });
});
