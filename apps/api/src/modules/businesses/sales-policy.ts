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

/**
 * Adisyon geneline uygulanan indirimi satirlara ORANTILI dagitir.
 *
 * NEDEN GEREKLI: indirim bugun yalnizca adisyon seviyesinde tutuluyor, satirlara
 * yansimiyor. Prim satir bazli hesaplaniyor. Ayni satista iki farkli sonuc
 * cikiyor: 1.000 TL adisyon + 200 TL kupon + %20 prim kurali -> satirlardan
 * hesaplanirsa 200 TL, net tutardan hesaplanirsa 160 TL. Aradaki fark
 * isletmenin cebinden cikiyor.
 *
 * Dagitim satirin BRUT tutarina (unitPrice * quantity) gore yapilir; satir
 * indirimi zaten kendi satirinda dusulmus durumda.
 *
 * Yuvarlama: her satira taban deger verilir, artan kurus en buyuk satirdan
 * baslayarak birer birer dagitilir. Boylece dagitilanlarin toplami HER ZAMAN
 * indirime esittir — kurus kaybolmaz ya da turemez.
 *
 * @returns Girdiyle ayni sirada, her satira dusen pay (kurus).
 */
export function allocateOrderDiscount(items: SaleItemInput[], orderDiscount: number): number[] {
  const grossValues = items.map((item) => Math.round(item.unitPrice) * Math.round(item.quantity));
  const subtotal = grossValues.reduce((sum, value) => sum + value, 0);
  const target = Math.min(subtotal, Math.max(0, Math.round(orderDiscount)));

  if (target === 0 || subtotal === 0) return items.map(() => 0);

  const allocated = grossValues.map((gross) => Math.floor((gross * target) / subtotal));
  let remainder = target - allocated.reduce((sum, value) => sum + value, 0);

  // Artan kurusu buyuk satirlardan basla: en cok katki yapan satir en cok
  // indirimi alir ve dagitim sirasi girdi sirasindan bagimsiz olur.
  const order = grossValues
    .map((gross, index) => ({ gross, index }))
    .sort((a, b) => b.gross - a.gross || a.index - b.index);

  for (let i = 0; remainder > 0; i = (i + 1) % order.length) {
    const { index } = order[i]!;
    // Bir satirin payi kendi brut tutarini asamaz.
    if (allocated[index]! < grossValues[index]!) {
      allocated[index]! += 1;
      remainder -= 1;
    } else if (order.every(({ index: j }) => allocated[j]! >= grossValues[j]!)) {
      break;
    }
  }

  return allocated;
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
