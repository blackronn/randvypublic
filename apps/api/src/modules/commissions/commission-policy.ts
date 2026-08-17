/**
 * Prim hesabi.
 *
 * Saf modul: veritabanina dokunmaz. Prim personelin cebine giden para; kural
 * tek yerde ve test altinda.
 *
 * TUM TUTARLAR KURUS.
 */

export type CommissionBasis = 'SERVICE' | 'PRODUCT' | 'PACKAGE';
export type CommissionBasisAmount = 'LINE_NET' | 'GROSS_PROFIT';
export type CommissionRateType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface CommissionRule {
  id: string;
  /** Bos = tum personel. */
  staffId: string | null;
  /** Bos = tum hizmetler. */
  serviceId: string | null;
  basis: CommissionBasis;
  basisAmount: CommissionBasisAmount;
  rateType: CommissionRateType;
  rateValue: number;
  /** Donem cirosu bu esigi asinca gecerli (kurus). Bos = esik yok. */
  thresholdAmount: number | null;
  isActive: boolean;
}

export interface CommissionLine {
  itemType: CommissionBasis;
  serviceId: string | null;
  staffId: string | null;
  unitPrice: number;
  /** Satis anindaki alis maliyeti (kurus). Urunde dolu, hizmette bos. */
  unitCost: number | null;
  quantity: number;
  /** Satir bazli indirim. */
  discount: number;
  /** Adisyon geneli indiriminin bu satira dusen orantili payi. */
  allocatedDiscount: number;
}

/**
 * Kural secimi. Ozgul olan genel olani yener:
 *   personel + hizmet  >  personel  >  hizmet  >  isletme varsayilani
 *
 * Esikli kurallar yalnizca donem cirosu esigi astiysa degerlendirilir;
 * birden fazla esikli kural gecerliyse EN YUKSEK esikli olan kazanir
 * (kademeli prim: 50 binde %20, 100 binde %25).
 */
export function pickRule(
  rules: CommissionRule[],
  line: CommissionLine,
  periodRevenue: number,
): CommissionRule | null {
  const applicable = rules
    .filter((rule) => rule.isActive)
    .filter((rule) => rule.basis === line.itemType)
    .filter((rule) => !rule.staffId || rule.staffId === line.staffId)
    .filter((rule) => !rule.serviceId || rule.serviceId === line.serviceId)
    .filter((rule) => rule.thresholdAmount === null || periodRevenue >= rule.thresholdAmount);

  if (applicable.length === 0) return null;

  const score = (rule: CommissionRule) =>
    (rule.staffId ? 2 : 0) + (rule.serviceId ? 1 : 0);

  return applicable.sort((a, b) => {
    if (score(a) !== score(b)) return score(b) - score(a);
    // Ayni ozgullukte kademeli kurallar: yuksek esik once.
    return (b.thresholdAmount ?? 0) - (a.thresholdAmount ?? 0);
  })[0]!;
}

/**
 * Prim matrahi.
 *
 * LINE_NET: satirin net tutari (indirimler dusulmus).
 * GROSS_PROFIT: net tutar eksi maliyet.
 *
 * URUNDE VARSAYILAN GROSS_PROFIT OLMALI. Aksi halde 90 TL'ye alinip 100 TL'ye
 * satilan urunde %20 prim 20 TL olur ama kar 10 TL'dir; isletme her satista
 * zarar eder. `unitCost` yoksa (eski kayit, silinmis urun) LINE_NET'e dusulur.
 */
export function commissionBase(rule: CommissionRule, line: CommissionLine): number {
  const net = line.unitPrice * line.quantity - line.discount - line.allocatedDiscount;
  if (rule.basisAmount === 'LINE_NET' || line.unitCost === null) {
    return Math.max(0, net);
  }
  return Math.max(0, net - line.unitCost * line.quantity);
}

export interface CommissionResult {
  ruleId: string;
  staffId: string;
  baseAmount: number;
  amount: number;
}

/** Tek satir icin prim. Kural yoksa veya matrah sifirsa null. */
export function calculateLineCommission(
  rules: CommissionRule[],
  line: CommissionLine,
  periodRevenue: number,
): CommissionResult | null {
  if (!line.staffId) return null;

  const rule = pickRule(rules, line, periodRevenue);
  if (!rule) return null;

  const base = commissionBase(rule, line);
  if (base <= 0) return null;

  const amount = rule.rateType === 'PERCENTAGE'
    ? Math.round((base * rule.rateValue) / 100)
    // Sabit tutar satir basina degil ADET basina: iki sise sampuan satan
    // personel iki kez hak eder.
    : rule.rateValue * line.quantity;

  if (amount <= 0) return null;

  return { ruleId: rule.id, staffId: line.staffId, baseAmount: base, amount };
}

/**
 * Nakit esasli hakedis.
 *
 * Prim tahakkuk eder ama TAHSIL EDILDIKCE hak edilir: 1.000 TL'lik adisyonun
 * 500 TL'si tahsil edilmisse primin yarisi hak edilmistir. Aksi halde hic
 * tahsil edilmeyen bir satistan personele prim odenirdi.
 */
export function earnedPortion(amount: number, total: number, collected: number): number {
  if (total <= 0) return amount;
  const ratio = Math.min(1, Math.max(0, collected / total));
  return Math.round(amount * ratio);
}
