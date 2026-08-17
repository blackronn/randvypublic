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
  icon?: string | null;
  color?: string | null;
  sortOrder: number;
  isActive: boolean;
  _count?: { categories: number; services: number; staff: number };
}

export interface ServiceCategory {
  id: string;
  name: string;
  icon?: string | null;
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
  currency: string;
  isActive: boolean;
  sortOrder: number;
  categoryId?: string | null;
  /** Kategori atanmışsa bölüm kategoriden türer; sunucu bu alanı kendisi yazar. */
  sectionId?: string | null;
  category?: { id: string; name: string; icon?: string | null } | null;
}

/** Hazır hizmetler kataloğu — /api/service-presets */
export interface ServicePreset {
  name: string;
  durationMinutes: number;
}

export interface ServicePresetGroup {
  name: string;
  icon: string;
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
  services: { id: string; name: string }[];
  workHours?: StaffWorkHour[];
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
