/**
 * Kasa raporu toplamlari.
 *
 * Temel kural: GELIR = tahsilat toplami. Adisyonun kendi tutari degil.
 * Boylece veresiye satista yalnizca gercekten tahsil edilen tutar gelir sayilir,
 * sonradan yapilan borc tahsilati kendi tarihine duser ve ayni para hicbir
 * kosulda iki kez sayilmaz.
 *
 * Iptal edilen tahsilat ve masraflar cagiran taraf tarafindan filtrelenir;
 * bu modul kendisine verilen kayitlari oldugu gibi toplar.
 */

export type CashMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'ONLINE' | 'OTHER';

export const CASH_METHODS: CashMethod[] = ['CASH', 'CARD', 'TRANSFER', 'ONLINE', 'OTHER'];

export interface CashMovement {
  method: CashMethod;
  amount: number;
}

export type MethodBreakdown = Record<CashMethod, number>;

export function emptyBreakdown(): MethodBreakdown {
  return { CASH: 0, CARD: 0, TRANSFER: 0, ONLINE: 0, OTHER: 0 };
}

/** Hareketleri odeme yontemine gore toplar. Bilinmeyen yontem OTHER'a yazilir. */
export function breakdownByMethod(movements: CashMovement[]): MethodBreakdown {
  const result = emptyBreakdown();
  for (const movement of movements) {
    const key = CASH_METHODS.includes(movement.method) ? movement.method : 'OTHER';
    result[key] += Math.round(movement.amount);
  }
  return result;
}

export function breakdownTotal(breakdown: MethodBreakdown): number {
  return CASH_METHODS.reduce((sum, method) => sum + breakdown[method], 0);
}

export interface CashReport {
  income: MethodBreakdown & { total: number };
  expense: MethodBreakdown & { total: number };
  /** Iade: iptal edilen tahsilatlar + paket iadeleri, IADENIN gunune yazilir. */
  refund: MethodBreakdown & { total: number };
  summary: {
    totalIncome: number;
    totalExpense: number;
    totalRefund: number;
    /** Net kasa: gelir - iade - masraf. Negatif olabilir. */
    net: number;
  };
}

export function buildCashReport(
  incomeMovements: CashMovement[],
  expenseMovements: CashMovement[],
  refundMovements: CashMovement[] = [],
): CashReport {
  const income = breakdownByMethod(incomeMovements);
  const expense = breakdownByMethod(expenseMovements);
  const refund = breakdownByMethod(refundMovements);
  const totalIncome = breakdownTotal(income);
  const totalExpense = breakdownTotal(expense);
  const totalRefund = breakdownTotal(refund);

  return {
    income: { ...income, total: totalIncome },
    expense: { ...expense, total: totalExpense },
    refund: { ...refund, total: totalRefund },
    summary: {
      totalIncome,
      totalExpense,
      totalRefund,
      net: totalIncome - totalRefund - totalExpense,
    },
  };
}
