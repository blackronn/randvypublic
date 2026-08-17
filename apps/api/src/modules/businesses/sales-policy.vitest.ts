import { describe, expect, it } from 'vitest';
import {
  allocateOrderDiscount,
  assertPaymentFits,
  calculateSaleTotals,
  lineTotal,
  remainingDue,
  resolvePaymentStatus,
  sumPayments,
} from './sales-policy.js';
import { breakdownByMethod, buildCashReport } from './cash-report-policy.js';

describe('sale line totals', () => {
  it('multiplies unit price by quantity', () => {
    expect(lineTotal({ nameSnapshot: 'Saç Kesimi', unitPrice: 25000, quantity: 2 })).toBe(50000);
  });

  it('subtracts the line discount', () => {
    expect(lineTotal({ nameSnapshot: 'Saç', unitPrice: 25000, quantity: 2, discount: 10000 }))
      .toBe(40000);
  });

  it('never goes below zero when the discount exceeds the line', () => {
    expect(lineTotal({ nameSnapshot: 'Saç', unitPrice: 1000, quantity: 1, discount: 99999 }))
      .toBe(0);
  });
});

describe('sale totals', () => {
  const items = [
    { nameSnapshot: 'Saç Kesimi', unitPrice: 25000, quantity: 2, discount: 5000 },
    { nameSnapshot: 'Sakal', unitPrice: 10000, quantity: 1 },
  ];

  it('sums several services', () => {
    const totals = calculateSaleTotals(items);
    expect(totals.subtotal).toBe(60000);
    expect(totals.discount).toBe(5000);
    expect(totals.total).toBe(55000);
  });

  it('adds the order level discount on top of line discounts', () => {
    expect(calculateSaleTotals(items, 5000).discount).toBe(10000);
  });

  it('caps the discount at the subtotal so the total never turns negative', () => {
    const totals = calculateSaleTotals(items, 999999);
    expect(totals.discount).toBe(60000);
    expect(totals.total).toBe(0);
  });

  it('adds the tip after the discount', () => {
    expect(calculateSaleTotals(items, 0, 3000).total).toBe(58000);
  });

  it('returns zeros for an empty sale', () => {
    expect(calculateSaleTotals([])).toEqual({ subtotal: 0, discount: 0, total: 0 });
  });
});

describe('payments and remaining debt', () => {
  it('ignores cancelled payments', () => {
    expect(sumPayments([
      { amount: 10000 },
      { amount: 5000, isCancelled: true },
    ])).toBe(10000);
  });

  it('reports the remaining debt after a partial payment', () => {
    expect(remainingDue(55000, [{ amount: 20000 }])).toBe(35000);
  });

  it('never reports a negative debt', () => {
    expect(remainingDue(10000, [{ amount: 25000 }])).toBe(0);
  });

  it('marks an unpaid sale as PENDING', () => {
    expect(resolvePaymentStatus(55000, [])).toBe('PENDING');
  });

  it('marks a partially paid sale', () => {
    expect(resolvePaymentStatus(55000, [{ amount: 20000 }])).toBe('PARTIALLY_PAID');
  });

  it('marks a fully paid sale', () => {
    expect(resolvePaymentStatus(55000, [{ amount: 55000 }])).toBe('PAID');
  });

  it('treats a fully discounted sale as paid', () => {
    expect(resolvePaymentStatus(0, [])).toBe('PAID');
  });

  it('rejects a payment larger than the remaining debt', () => {
    expect(assertPaymentFits(40000, 55000, [{ amount: 20000 }]).ok).toBe(false);
  });

  it('accepts a payment that exactly clears the debt', () => {
    const result = assertPaymentFits(35000, 55000, [{ amount: 20000 }]);
    expect(result.ok).toBe(true);
    expect(result.remaining).toBe(35000);
  });

  it('rejects zero and negative payments', () => {
    expect(assertPaymentFits(0, 55000, []).ok).toBe(false);
    expect(assertPaymentFits(-100, 55000, []).ok).toBe(false);
  });
});

describe('cash report', () => {
  it('splits income by payment method', () => {
    const breakdown = breakdownByMethod([
      { method: 'CASH', amount: 10000 },
      { method: 'CASH', amount: 5000 },
      { method: 'TRANSFER', amount: 20000 },
    ]);
    expect(breakdown.CASH).toBe(15000);
    expect(breakdown.TRANSFER).toBe(20000);
    expect(breakdown.CARD).toBe(0);
  });

  it('computes net cash as income minus expense', () => {
    const report = buildCashReport(
      [{ method: 'CASH', amount: 50000 }, { method: 'CARD', amount: 30000 }],
      [{ method: 'CASH', amount: 20000 }],
    );
    expect(report.income.total).toBe(80000);
    expect(report.expense.total).toBe(20000);
    expect(report.summary.net).toBe(60000);
  });

  it('allows a negative net when expenses exceed income', () => {
    const report = buildCashReport([], [{ method: 'CASH', amount: 15000 }]);
    expect(report.summary.net).toBe(-15000);
  });

  it('counts a credit sale only by what was actually collected', () => {
    // 55.000 kuruşluk satışın yalnızca 20.000'i tahsil edildi.
    const report = buildCashReport([{ method: 'CASH', amount: 20000 }], []);
    expect(report.summary.totalIncome).toBe(20000);
  });
});

/**
 * Adisyon geneli indiriminin satirlara dagitimi. Prim matrahi bu fonksiyondan
 * beslendigi icin en onemli ozellik TOPLAMIN KORUNMASI: dagitilanlarin toplami
 * her zaman indirime esit olmali, yoksa prim ya eksik ya fazla hesaplanir.
 */
describe('allocateOrderDiscount', () => {
  const item = (unitPrice: number, quantity = 1) => ({
    nameSnapshot: 'x',
    unitPrice,
    quantity,
  });

  it('splits proportionally to line gross value', () => {
    // 30.000 ve 10.000 kurus -> 3:1 oraninda
    const result = allocateOrderDiscount([item(30_000), item(10_000)], 4_000);
    expect(result).toEqual([3_000, 1_000]);
  });

  it('never loses or invents kurus when the split is uneven', () => {
    // 3 esit satira 100 kurus: 33 + 33 + 34 olmali, 99 degil.
    const result = allocateOrderDiscount([item(1_000), item(1_000), item(1_000)], 100);
    expect(result.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('keeps the sum equal to the discount across many awkward splits', () => {
    for (let discount = 1; discount <= 200; discount += 7) {
      for (const prices of [[333, 667], [1, 1, 1], [10, 20, 30, 41], [99_991, 7]]) {
        const result = allocateOrderDiscount(prices.map((p) => item(p)), discount);
        const subtotal = prices.reduce((a, b) => a + b, 0);
        expect(result.reduce((a, b) => a + b, 0)).toBe(Math.min(subtotal, discount));
      }
    }
  });

  it('accounts for quantity in the line gross', () => {
    // 1.000 x 3 = 3.000 ve 3.000 x 1 = 3.000 -> esit pay
    const result = allocateOrderDiscount([item(1_000, 3), item(3_000, 1)], 600);
    expect(result).toEqual([300, 300]);
  });

  it('caps the discount at the subtotal', () => {
    const result = allocateOrderDiscount([item(500), item(500)], 5_000);
    expect(result.reduce((a, b) => a + b, 0)).toBe(1_000);
  });

  it('never allocates more to a line than the line is worth', () => {
    const result = allocateOrderDiscount([item(100), item(900)], 1_000);
    expect(result[0]).toBeLessThanOrEqual(100);
    expect(result[1]).toBeLessThanOrEqual(900);
  });

  it('returns zeros for no discount or empty items', () => {
    expect(allocateOrderDiscount([item(100)], 0)).toEqual([0]);
    expect(allocateOrderDiscount([], 500)).toEqual([]);
  });
});
