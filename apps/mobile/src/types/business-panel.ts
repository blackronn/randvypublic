import type { PaymentMethod } from '@/constants/payment';

export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CHECKED_OUT'
  | 'NO_SHOW'
  | 'CANCELLED_BY_CUSTOMER'
  | 'CANCELLED_BY_BUSINESS';

export interface PanelAppointment {
  id: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  totalPrice: number;
  currency: string;
  notes?: string | null;
  isManual?: boolean;
  walkInName?: string | null;
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
    avatarUrl?: string | null;
  } | null;
  // App'e kayitli olmayan, isletmenin kendi musteri listesinden secilen musteri.
  // Manuel randevuda customer bos ama bu dolu olabilir — musteri adi bundan gelir.
  manualCustomer?: {
    id: string;
    firstName: string;
    lastName: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  service: { id: string; name: string; durationMinutes: number; price: number };
  services?: Array<{
    id: string;
    appointmentServiceId?: string;
    name: string;
    sortOrder?: number;
    durationMinutes: number;
    price: number;
    maxPrice?: number | null;
    currency?: string;
    startTime?: string;
    endTime?: string;
  }>;
  totalDurationMinutes?: number;
  totalMaxPrice?: number;
  staff: { id: string; firstName: string; lastName: string; avatarUrl?: string | null; color?: string | null };
}

/**
 * Bölüm — hizmet ve kategorilerin üstündeki opsiyonel organizasyon katı
 * ("Kadın Bölümü", "Erkek Bölümü"). Hiyerarşi üç kat: Bölüm → Kategori → Hizmet.
 * Hizmet kategorisiz olarak doğrudan bir bölümün altında da durabilir.
 */
export interface BusinessSection {
  id: string;
  name: string;
  color?: string | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { categories: number; services: number; staff: number };
}

/**
 * Hazır bölüm kataloğu — /api/section-presets (statik, auth yok).
 * İşletmede aynı adlı bölüm varsa sunucu ekleme isteğinde sessizce atlar.
 *
 * İKON YOK: sunucu yalnızca { name, color } döndürür. Ayırt edicilik renkle
 * sağlanır; emoji ikon alanı hiç gönderilmediği için tipte de yer almaz.
 */
export interface SectionPreset {
  name: string;
  color: string;
}

export interface ServiceCategory {
  id: string;
  name: string;
  sortOrder: number;
  sectionId?: string | null;
  _count?: { services: number };
}

export interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  /** "Fiyat belirtmek istemiyorum": müşteri yüzeylerinde fiyat gösterilmez. */
  isPriceHidden?: boolean;
  currency: string;
  isActive: boolean;
  sortOrder: number;
  categoryId?: string | null;
  /**
   * Hizmetin KENDİ bölümü — hangi bölümde görüneceğinin tek kaynağı.
   * Kategorinin bölümü yalnızca hiç bölüm belirtilmemişken varsayılan olur.
   */
  sectionId?: string | null;
  category?: { id: string; name: string } | null;
}

/** Hazır hizmetler kataloğu — /api/service-presets */
export interface ServicePreset {
  name: string;
  durationMinutes: number;
}

export interface ServicePresetGroup {
  name: string;
  services: ServicePreset[];
}

export interface BusinessImage {
  id: string;
  url: string;
  sortOrder: number;
}

export interface PanelCustomer {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  email: string;
  avatarUrl?: string | null;
  totalAppointments: number;
  totalSpent: number;
  lastAppointmentAt: string;
}

export interface ReportSummary {
  totalRevenue: number;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  avgRevenuePerAppointment: number;
  newCustomers: number;
}

export interface ReportData {
  summary: ReportSummary;
  dailyRevenue: { date: string; revenue: number; count: number }[];
  byService: { serviceId: string; name: string; revenue: number; count: number; pct: number }[];
  byStaff: {
    staffId: string;
    name: string;
    revenue: number;
    count: number;
    color: string | null;
    uniqueCustomers?: number;
    repeatCustomers?: number;
    repeatRate?: number;
    avgTicket?: number;
    avgRating?: number | null;
    reviewCount?: number;
  }[];
  /**
   * Musteri bazinda gelir. Toplam gelirle ayni temelden (tamamlanan randevular)
   * hesaplandigi icin satirlarin toplami summary.totalRevenue'ya esittir.
   */
  byCustomer?: {
    key: string;
    name: string;
    phone: string | null;
    revenue: number;
    count: number;
    avgTicket: number;
    pct: number;
    lastVisitAt: string;
    /** Tutari olusturan tek tek randevular (yeniden eskiye). */
    items: { id: string; date: string; service: string; staff: string; amount: number }[];
  }[];
  /** Donemde iptal edilen randevular (yeniden eskiye). */
  cancelledList?: {
    id: string;
    date: string;
    service: string;
    staff: string;
    customer: string;
    amount: number;
    /** true ise isletme, false ise musteri iptal etmis. */
    byBusiness: boolean;
    reason: string | null;
  }[];
  /** Ilk tamamlanmis randevusu bu doneme dusen musteriler. */
  newCustomerList?: {
    id: string;
    name: string;
    phone: string | null;
    firstVisitAt: string;
    revenue: number;
    count: number;
  }[];
  from: string;
  to: string;
}

export interface StaffWorkHour {
  dayOfWeek: number; // 0 = Pazar, 1 = Pazartesi, ..., 6 = Cumartesi
  openTime: string;  // "HH:mm"
  closeTime: string; // "HH:mm"
  isClosed: boolean;
}

export interface TimeOff {
  id: string;
  staffId?: string | null;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  reason?: string | null;
  type?: 'VACATION' | 'SICK' | 'PERSONAL' | 'OTHER' | string;
  staff?: {
    id: string;
    firstName: string;
    lastName: string;
    color?: string | null;
  } | null;
}

export interface PanelStaff {
  id: string;
  userId?: string | null;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isActive: boolean;
  isAvailable?: boolean;
  isOwner?: boolean;
  color?: string | null;
  /**
   * Personelin yetki anahtarlari.
   *
   * Sunucu bu alani yalnizca `staff.permissions.view` yetkisi olana ve kisinin
   * KENDI kaydinda gonderir; yetkisi olmayan icin alan hic gelmez. Bu yuzden
   * "bos dizi" ile "gorme yetkim yok" ayrimi undefined ile yapiliyor.
   */
  permissions?: string[];
  services: { id: string; name: string }[];
  workHours?: StaffWorkHour[];
  slotIntervalMinutes?: number | null;
  /** Kisinin kendi tercihi; varsayilan acik (undefined = acik). */
  showEarnings?: boolean;
}

export interface DashboardStats {
  todayAppointments: number;
  pendingCount: number;
  weekRevenue: number;
  monthRevenue: number;
  monthRevenueTrendPercent: number;
  avgRating: number;
  reviewCount: number;
}

// ─── Customer Packages (F1) ─────────────────────────────────────────────────
// bkz. docs/customer-packages-api.md

export type PackageStaffScope = 'ALL' | 'SELECTED';
export type CustomerPackageStatus =
  | 'ACTIVE' | 'EXHAUSTED' | 'EXPIRED' | 'FROZEN' | 'CANCELLED' | 'REFUNDED';
/**
 * Tek kaynak: constants/payment.ts. Burada elle liste tutuluyordu ve TRANSFER
 * eksikti; ayni birlesim iki yerde tanimlaninca paket ekrani havaleyi hic
 * gostermiyordu (API kabul ettigi halde).
 */
export type CheckoutPaymentMethod = PaymentMethod;
export type CheckoutPaymentStatus = 'PENDING' | 'PAID' | 'PARTIALLY_PAID' | 'REFUNDED' | 'CANCELLED';
export type PackageLedgerType =
  | 'PACKAGE_SALE' | 'SESSION_RESERVED' | 'SESSION_CONSUMED' | 'RESERVATION_RELEASED'
  | 'MANUAL_DEBIT' | 'MANUAL_CREDIT' | 'FROZEN' | 'UNFROZEN' | 'EXTENDED'
  | 'CANCELLED' | 'FULL_REFUND' | 'PARTIAL_REFUND';
export type CustomerPackageAction = 'FREEZE' | 'UNFREEZE' | 'EXTEND' | 'CANCEL' | 'FULL_REFUND' | 'PARTIAL_REFUND';

interface NamedRef { id: string; firstName: string; lastName: string | null; phone?: string | null }

export interface PackageTemplateItem {
  id: string;
  serviceId: string;
  sessionCount: number;
  service?: { id: string; name: string; price?: number; durationMinutes?: number };
}

export interface PackageTemplateStaffLink {
  staffId: string;
  staff?: { id: string; firstName: string; lastName: string };
}

export interface PackageTemplate {
  id: string;
  name: string;
  description?: string | null;
  listPrice: number;
  salePrice: number;
  validityDays: number;
  isActive: boolean;
  isOnlinePurchasable: boolean;
  staffScope: PackageStaffScope;
  deductOnNoShow: boolean;
  isFreezable: boolean;
  isTransferable: boolean;
  items: PackageTemplateItem[];
  selectedStaff: PackageTemplateStaffLink[];
  salesCount: number;
  packageRevenue: number;
  createdAt: string;
}

export interface CustomerPackageItem {
  id: string;
  serviceId: string;
  serviceName: string;
  totalSessions: number;
  reservedSessions: number;
  usedSessions: number;
}

export interface PackageLedgerEntry {
  id: string;
  createdAt: string;
  type: PackageLedgerType;
  delta: number;
  previousBalance: number;
  nextBalance: number;
  customerPackageItemId?: string | null;
  appointmentId?: string | null;
  appointmentServiceId?: string | null;
  actorStaff?: { firstName: string; lastName: string } | null;
  reason?: string | null;
}

export interface CustomerPackageSummary {
  id: string;
  templateId?: string | null;
  customerId?: string | null;
  manualCustomerId?: string | null;
  normalizedPhone?: string | null;
  nameSnapshot: string;
  priceSnapshot: number;
  startsAt: string;
  endsAt: string;
  status: CustomerPackageStatus;
  isFreezable: boolean;
  paymentMethod: CheckoutPaymentMethod;
  discount: number;
  checkoutId?: string | null;
  template?: { id: string; name: string } | null;
  soldByStaff?: { id: string; firstName: string; lastName: string } | null;
  checkout?: { id: string; paymentMethod: CheckoutPaymentMethod; paymentStatus: CheckoutPaymentStatus; total: number } | null;
  customer?: NamedRef | null;
  manualCustomer?: NamedRef | null;
  items: CustomerPackageItem[];
}

export interface CustomerPackageDetail extends CustomerPackageSummary {
  ledgerEntries: PackageLedgerEntry[];
}

// ─── Ürünler & Stok ─────────────────────────────────────────────────────────

export type StockMovementType =
  | 'PURCHASE' | 'SALE' | 'SALE_RETURN' | 'ADJUSTMENT' | 'WASTE' | 'CONSUMPTION';

/**
 * Elle girilebilen hareket türleri. SALE ve SALE_RETURN adisyondan otomatik
 * doğar; sunucu bu ikisini 422 ile reddeder.
 */
export type ManualStockMovementType = 'PURCHASE' | 'ADJUSTMENT' | 'WASTE' | 'CONSUMPTION';

/** Para alanları KURUŞ (purchasePrice, salePrice). */
export interface PanelProduct {
  id: string;
  businessId: string;
  supplierId?: string | null;
  name: string;
  barcode?: string | null;
  unit: string;
  purchasePrice: number;
  salePrice: number;
  vatRate: number;
  stockQuantity: number;
  criticalLevel: number;
  isConsumable: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  supplier?: { id: string; name: string } | null;
}

/** `quantity` işaretli: girişte pozitif, çıkışta negatif. `unitCost` KURUŞ. */
export interface PanelStockMovement {
  id: string;
  businessId: string;
  productId: string;
  type: StockMovementType;
  quantity: number;
  unitCost?: number | null;
  reason?: string | null;
  checkoutId?: string | null;
  createdById?: string | null;
  createdAt: string;
  product?: { id: string; name: string; unit: string };
}

/** Tüm tutarlar KURUŞ; `marginPct` yüzde tam sayı. */
export interface ProductReportRow {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
}

export interface ProductReport {
  from: string;
  to: string;
  rows: ProductReportRow[];
  summary: { revenue: number; cost: number; profit: number };
}

export interface ServiceProductUsage {
  productId: string;
  quantity: number;
}

// ─── Kaynaklar ──────────────────────────────────────────────────────────────

export type ResourceType = 'ROOM' | 'EQUIPMENT' | 'OTHER';

export interface ResourceBlackout {
  id: string;
  resourceId: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
  createdAt: string;
}

export interface PanelResource {
  id: string;
  businessId: string;
  name: string;
  type: ResourceType;
  /** Aynı anda kaç randevu barındırabilir. İki koltuklu bir oda için 2. */
  capacity: number;
  notes?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Yalnızca bugünden sonrası döner. */
  blackouts?: ResourceBlackout[];
  _count?: { requirements: number };
}

/** Boş `resourceIds` = hizmet kaynak GEREKTİRMEZ. */
export interface ServiceResourceRequirements {
  serviceId: string;
  resourceIds: string[];
}

// ─── Kuponlar ───────────────────────────────────────────────────────────────

export type CouponDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

/**
 * İndirim kuponu.
 *
 * `discountValue` iki farklı birim taşır: yüzde indirimde 1-100 arası DÜZ SAYI,
 * sabit tutar indiriminde KURUŞ. Diğer para alanları (`maxDiscount`,
 * `minSubtotal`) her zaman kuruş.
 *
 * Kupon YALNIZCA hizmet kalemlerine uygulanır; ürün satırları indirim
 * matrahının dışındadır.
 */
export interface PanelCoupon {
  id: string;
  businessId: string;
  code: string;
  description?: string | null;
  discountType: CouponDiscountType;
  discountValue: number;
  /** Yüzde indirimde üst sınır (kuruş). Sabit tutarda kullanılmaz. */
  maxDiscount?: number | null;
  minSubtotal: number;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  firstTimeOnly: boolean;
  /** Boş = tüm hizmetlerde geçerli. */
  serviceIds: string[];
  /** Boş = tüm kategorilerde geçerli. */
  categoryIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { redemptions: number };
}

// ─── Prim ───────────────────────────────────────────────────────────────────

export type CommissionBasis = 'SERVICE' | 'PRODUCT' | 'PACKAGE';
export type CommissionBasisAmount = 'LINE_NET' | 'GROSS_PROFIT';
export type CommissionRateType = 'PERCENTAGE' | 'FIXED_AMOUNT';

/**
 * Prim kuralı.
 *
 * `rateValue` yüzde oranında 1-100 arası DÜZ SAYI, sabit tutarda KURUŞ (adet
 * başına). `thresholdAmount` kuruş.
 */
export interface PanelCommissionRule {
  id: string;
  businessId: string;
  /** Boş = tüm personel. */
  staffId?: string | null;
  /** Boş = tüm hizmetler. */
  serviceId?: string | null;
  basis: CommissionBasis;
  basisAmount: CommissionBasisAmount;
  rateType: CommissionRateType;
  rateValue: number;
  /** Dönem cirosu bu eşiği aşınca kural geçerli olur. Boş = eşik yok. */
  thresholdAmount?: number | null;
  isActive: boolean;
  createdAt: string;
  staff?: { id: string; firstName: string; lastName: string } | null;
  service?: { id: string; name: string } | null;
}

/** Tüm tutarlar KURUŞ. `earned` tahsil edildikçe `accrued`e yaklaşır. */
export interface CommissionSummaryRow {
  staffId: string;
  name: string;
  accrued: number;
  earned: number;
  paid: number;
  balance: number;
}

export interface CommissionSummary {
  from: string;
  to: string;
  rows: CommissionSummaryRow[];
}

/** Tutar KURUŞ. */
export interface CommissionPayout {
  id: string;
  businessId: string;
  staffId: string;
  amount: number;
  periodFrom: string;
  periodTo: string;
  note?: string | null;
  createdAt: string;
}

// ─── Bekleme Listesi ────────────────────────────────────────────────────────

export type WaitlistStatus = 'WAITING' | 'OFFERED' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED';
export type WaitlistOfferStatus = 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';

export interface WaitlistOffer {
  id: string;
  entryId: string;
  staffId: string;
  startTime: string;
  endTime: string;
  status: WaitlistOfferStatus;
  expiresAt: string;
  respondedAt?: string | null;
  appointmentId?: string | null;
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  businessId: string;
  serviceId: string;
  /** Boş = fark etmez. */
  staffId?: string | null;
  customerId?: string | null;
  manualCustomerId?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  fromDate: string;
  toDate: string;
  /** "HH:mm" gün içi tercih penceresi. Boş = gün boyu. */
  earliestTime?: string | null;
  latestTime?: string | null;
  status: WaitlistStatus;
  /** Küçük önce gelir; eşitlikte oluşturma sırası. */
  priority: number;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  service?: { id: string; name: string } | null;
  staff?: { id: string; firstName: string; lastName: string } | null;
  customer?: NamedRef | null;
  manualCustomer?: NamedRef | null;
  /** Sunucu yalnızca en son teklifi döner. */
  offers?: WaitlistOffer[];
}
