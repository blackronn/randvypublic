/**
 * Kupon gecerlilik ve indirim hesabi.
 *
 * Saf modul: veritabanina dokunmaz. Indirim tutari paradir, o yuzden kural tek
 * yerde ve test altinda.
 *
 * TUM TUTARLAR KURUS.
 */

export type CouponDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface CouponRules {
  discountType: CouponDiscountType;
  /** Yuzde ise 1-100, sabit tutar ise kurus. */
  discountValue: number;
  /** Yuzde indirimde ust sinir (kurus). */
  maxDiscount: number | null;
  minSubtotal: number;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  firstTimeOnly: boolean;
  /** Bos ise tum hizmetlerde gecerli. */
  serviceIds: string[];
  categoryIds: string[];
  isActive: boolean;
}

export interface CouponContext {
  now: Date;
  /** Adisyon kalemleri; kisit kontrolu ve indirim matrahi bunlardan cikar. */
  items: Array<{
    serviceId: string | null;
    categoryId: string | null;
    itemType: 'SERVICE' | 'PRODUCT' | 'PACKAGE';
    /** Satirin net tutari (satir indirimi dusulmus). */
    lineTotal: number;
  }>;
  /** Kuponun toplam kullanim sayisi (iptal edilmemis). */
  totalUses: number;
  /** Bu musterinin kullanim sayisi. */
  customerUses: number;
  /** Musteri daha once bu isletmeden hizmet aldi mi? */
  isReturningCustomer: boolean;
}

export type CouponResult =
  | { ok: true; discount: number; eligibleTotal: number }
  | { ok: false; reason: string };

/**
 * Kuponun uygulanabilecegi satirlarin toplami.
 *
 * URUN SATIRLARI HARIC TUTULUR: hizmet kuponu urune uygulanirsa isletme,
 * maliyeti sabit olan bir mali indirimli satmis olur. Urun kuponu ayri bir
 * urun karari; v1'de kupon yalnizca hizmete uygulanir.
 */
export function eligibleTotal(rules: CouponRules, items: CouponContext['items']): number {
  const hasServiceFilter = rules.serviceIds.length > 0;
  const hasCategoryFilter = rules.categoryIds.length > 0;

  return items
    .filter((item) => item.itemType === 'SERVICE')
    .filter((item) => {
      if (!hasServiceFilter && !hasCategoryFilter) return true;
      if (hasServiceFilter && item.serviceId && rules.serviceIds.includes(item.serviceId)) return true;
      if (hasCategoryFilter && item.categoryId && rules.categoryIds.includes(item.categoryId)) return true;
      return false;
    })
    .reduce((sum, item) => sum + item.lineTotal, 0);
}

/** Kuponu degerlendirir ve uygulanacak indirimi (kurus) doner. */
export function resolveCouponDiscount(rules: CouponRules, context: CouponContext): CouponResult {
  if (!rules.isActive) return { ok: false, reason: 'Bu kupon artık geçerli değil' };

  if (rules.startsAt && context.now < rules.startsAt) {
    return { ok: false, reason: 'Bu kupon henüz başlamadı' };
  }
  if (rules.endsAt && context.now > rules.endsAt) {
    return { ok: false, reason: 'Bu kuponun süresi dolmuş' };
  }
  if (rules.usageLimit !== null && context.totalUses >= rules.usageLimit) {
    return { ok: false, reason: 'Bu kuponun kullanım hakkı dolmuş' };
  }
  if (rules.perCustomerLimit !== null && context.customerUses >= rules.perCustomerLimit) {
    return { ok: false, reason: 'Bu kuponu daha fazla kullanamazsınız' };
  }
  if (rules.firstTimeOnly && context.isReturningCustomer) {
    return { ok: false, reason: 'Bu kupon yalnızca ilk ziyarette geçerli' };
  }

  const base = eligibleTotal(rules, context.items);
  if (base <= 0) {
    return { ok: false, reason: 'Bu kupon seçilen hizmetlerde geçerli değil' };
  }
  if (base < rules.minSubtotal) {
    return { ok: false, reason: 'Adisyon tutarı bu kupon için yeterli değil' };
  }

  let discount = rules.discountType === 'PERCENTAGE'
    ? Math.round((base * rules.discountValue) / 100)
    : rules.discountValue;

  if (rules.discountType === 'PERCENTAGE' && rules.maxDiscount !== null) {
    discount = Math.min(discount, rules.maxDiscount);
  }

  // Indirim, uygulanabilir tutari asamaz: asarsa adisyon eksiye duser ve
  // isletme musteriye para vermis olur.
  discount = Math.min(discount, base);

  if (discount <= 0) return { ok: false, reason: 'Bu kupon indirim üretmiyor' };

  return { ok: true, discount, eligibleTotal: base };
}

/**
 * Kod normalize: buyuk harf, bosluksuz. "yeni20" ile "YENI20" ayni kupon.
 *
 * TURKCE YEREL AYARI KULLANILMAZ. `toLocaleUpperCase('tr')` 'i' harfini 'İ'
 * yapiyor: isletme "YENI20" tanimlayip musteri "yeni20" yazarsa kod "YENİ20"ye
 * donusur ve TUTMAZ. Kupon kodu bir tanimlayici, metin degil; onemli olan
 * dilbilimsel dogruluk degil iki tarafin ayni sonuca varmasi.
 */
export function normalizeCouponCode(code: string): string {
  return code
    .trim()
    // Turkce klavyede otomatik buyuk harf 'i' yerine 'İ' uretir ve ASCII
    // toUpperCase bunu GERI KATLAYAMAZ ('İ'.toUpperCase() === 'İ'). Isletme
    // "YENI20" tanimlayip musteri telefonundan "yeni20" yazdiginda kod
    // "YENİ20"ye donusur ve hicbir zaman tutmazdi. Bu yuzden noktali harfler
    // buyuk harfe cevirmeden ONCE ASCII karsiliklarina katlanir.
    // Kod bir tanimlayici, metin degil: onemli olan dilbilimsel dogruluk degil
    // iki tarafin ayni sonuca varmasi.
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .toUpperCase()
    .replace(/\s+/g, '');
}
