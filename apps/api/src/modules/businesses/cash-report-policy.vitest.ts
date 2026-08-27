import { describe, expect, it } from 'vitest';
import { buildCashReport } from './cash-report-policy.js';

describe('buildCashReport', () => {
  it('net = gelir - iade - masraf', () => {
    const report = buildCashReport(
      [{ method: 'CASH', amount: 10000 }, { method: 'CARD', amount: 5000 }],
      [{ method: 'CASH', amount: 2000 }],
      [{ method: 'CARD', amount: 1000 }],
    );
    expect(report.summary.totalIncome).toBe(15000);
    expect(report.summary.totalExpense).toBe(2000);
    expect(report.summary.totalRefund).toBe(1000);
    expect(report.summary.net).toBe(12000);
    expect(report.refund.CARD).toBe(1000);
  });

  it('iade verilmezse eski davranista kalir', () => {
    // Geriye uyumluluk: iki argumanli cagiran (eski testler/istemciler) icin
    // iade sifir, net = gelir - masraf.
    const report = buildCashReport(
      [{ method: 'CASH', amount: 7000 }],
      [{ method: 'CASH', amount: 3000 }],
    );
    expect(report.summary.totalRefund).toBe(0);
    expect(report.summary.net).toBe(4000);
  });

  it('gunler arasi tutarlilik: iptal edilen tahsilat iki gunun toplaminda sifirlanir', () => {
    // 1. gun: 500 tahsilat. 2. gun: ayni tahsilat iptal (iade 500).
    const day1 = buildCashReport([{ method: 'CASH', amount: 500 }], [], []);
    const day2 = buildCashReport([], [], [{ method: 'CASH', amount: 500 }]);
    expect(day1.summary.net + day2.summary.net).toBe(0);
    // 1. gunun raporu iptalden SONRA da ayni kalir — gecmis gun degismez.
    expect(day1.summary.totalIncome).toBe(500);
  });

  it('bilinmeyen yontemi OTHER altinda toplar', () => {
    const report = buildCashReport(
      [{ method: 'BILINMEYEN' as never, amount: 100 }],
      [],
      [{ method: 'BILINMEYEN' as never, amount: 40 }],
    );
    expect(report.income.OTHER).toBe(100);
    expect(report.refund.OTHER).toBe(40);
    expect(report.summary.net).toBe(60);
  });
});
