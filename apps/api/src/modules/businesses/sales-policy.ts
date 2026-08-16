/**
 * Adisyon & Satislar para hesaplari.
 *
 * Tum tutarlar KURUS cinsinden tam sayidir (mevcut Checkout modeliyle ayni).
 * Bu modul saf: veritabanina dokunmaz, boylece dogrudan test edilebilir.
 *
 * Kural: istemciden gelen toplam ASLA kullanilmaz. Toplam daima kalemlerden
 * yeniden hesaplanir; istemci yanlis ya da kotu niyetli bir toplam gonderse
 * bile kayit dogru tutarla olusur.
 */

export interface SaleItemInput {
  /** Katalogdaki hizmet. Silinmis hizmet icin null olabilir. */
  serviceId?: string | null;
  /** Satis anindaki hizmet adi — sonradan degisse bile bu kalir. */
  nameSnapshot: string;
  unitPrice: number;
  quantity: number;
  /** Satir bazli indirim. */
  discount?: number;
}

export interface SaleTotals {
  /** Indirimsiz kalem toplami. */
  subtotal: number;
  /** Satir indirimleri + adisyon geneli indirim. */
  discount: number;
  /** Odenecek tutar: subtotal - discount + bahsis. */
  total: number;
}

/** Tek bir satirin net tutari. Negatife dusmez. */
export function lineTotal(item: SaleItemInput): number {
  const gross = Math.round(item.unitPrice) * Math.round(item.quantity);
  const discount = Math.round(item.discount ?? 0);
  return Math.max(0, gross - discount);
}

/**
 * Adisyon toplamlari.
 *
 * @param orderDiscount Adisyonun tamamina uygulanan ek indirim.
 * @param tipAmount Bahsis — indirimden etkilenmez, toplama eklenir.
 */
export function calculateSaleTotals(
  items: SaleItemInput[],
  orderDiscount = 0,
  tipAmount = 0,
): SaleTotals {
  const subtotal = items.reduce(
    (sum, item) => sum + Math.round(item.unitPrice) * Math.round(item.quantity),
    0,
  );
  const lineDiscounts = items.reduce((sum, item) => sum + Math.round(item.discount ?? 0), 0);

  // Indirim, kalem toplamini asamaz; asarsa toplam negatife duserdi.
  const discount = Math.min(subtotal, lineDiscounts + Math.max(0, Math.round(orderDiscount)));
  const total = Math.max(0, subtotal - discount) + Math.max(0, Math.round(tipAmount));

  return { subtotal, discount, total };
}

export interface PaymentLike {
  amount: number;
  isCancelled?: boolean;
}

/** Iptal edilmemis tahsilatlarin toplami. */
export function sumPayments(payments: PaymentLike[]): number {
  return payments
    .filter((payment) => !payment.isCancelled)
    .reduce((sum, payment) => sum + Math.round(payment.amount), 0);
}

/** Kalan borc. Fazla tahsilat borcu negatife dusurmez. */
export function remainingDue(total: number, payments: PaymentLike[]): number {
  return Math.max(0, Math.round(total) - sumPayments(payments));
}

export type SalePaymentStatus = 'PENDING' | 'PARTIALLY_PAID' | 'PAID';

/**
 * Odeme durumu.
 * Hic tahsilat yoksa PENDING, tamami tahsil edildiyse PAID, arasi PARTIALLY_PAID.
 * Tutari sifir olan adisyon (ornegin tamami indirimli) odenmis sayilir.
 */
export function resolvePaymentStatus(total: number, payments: PaymentLike[]): SalePaymentStatus {
  const paid = sumPayments(payments);
  if (Math.round(total) <= 0) return 'PAID';
  if (paid <= 0) return 'PENDING';
  return paid >= Math.round(total) ? 'PAID' : 'PARTIALLY_PAID';
}

/**
 * Bir tahsilat kabul edilebilir mi?
 * Kalan borctan fazla tahsilat, kasa raporunu sisirecegi icin reddedilir.
 */
export function assertPaymentFits(amount: number, total: number, existing: PaymentLike[]): {
  ok: boolean;
  remaining: number;
} {
  const remaining = remainingDue(total, existing);
  return { ok: Math.round(amount) > 0 && Math.round(amount) <= remaining, remaining };
}
