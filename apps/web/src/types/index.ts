export type Role = 'CUSTOMER' | 'BUSINESS_OWNER' | 'STAFF' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: Role;
  isActive?: boolean;
  mustChangePassword?: boolean;
}

export interface Address {
  id?: string;
  street?: string;
  city: string;
  district?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
}

export interface BusinessListItem {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  coverUrl?: string | null;
  avatarUrl?: string | null;
  ratingAvg?: number | null;
  /** API gerçekte bu alanı döndürür (`ratingAvg` eski/uyumsuz isim). */
  avgRating?: number | null;
  reviewCount?: number | null;
  category?: { id: string; name: string; slug?: string } | null;
  address?: Address | null;
  isVerified?: boolean;
  priceRange?: string | null;
  campaigns?: Array<{
    id: string;
    name: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
  }>;
}

export interface ServiceCategory {
  id: string;
  name: string;
  slug?: string;
  iconUrl?: string | null;
}

/**
 * Bölüm: hizmet ve kategorilerin üstündeki opsiyonel organizasyon katı
 * ("Kadın Bölümü", "Erkek Bölümü"). Hiyerarşi: Bölüm → Kategori → Hizmet.
 */
export interface BusinessSection {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  sortOrder: number;
  /** Public liste yalnızca aktifleri döner; panel `includeInactive=true` ile pasifleri de alır. */
  isActive?: boolean;
  _count?: { categories: number; services: number; staff: number };
}

/** İşletmenin kendi hizmet kategorisi — platform genelindeki `ServiceCategory` değil. */
export interface BusinessServiceCategory {
  id: string;
  name: string;
  icon?: string | null;
  sortOrder: number;
  /** Boş = "Genel": hiçbir bölüme bağlı değil. */
  sectionId?: string | null;
  _count?: { services: number };
}

export interface BusinessService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  originalPrice?: number | null;
  originalMaxPrice?: number | null;
  campaign?: {
    id: string;
    name: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
  } | null;
  categoryId?: string | null;
  category?: ServiceCategory | null;
  /** Kategori atanmışsa bölüm kategoriden türer — sunucu bunu zorlar. */
  sectionId?: string | null;
}

export interface BusinessStaff {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  /** İşletme sahibinin kendi staff kaydı mı? (sadece /staff/manage endpoint'inden gelir) */
  isOwner?: boolean;
  isActive?: boolean;
  isAvailable?: boolean;
  color?: string | null;
  services?: { id: string; name: string }[];
}

export interface BusinessReview {
  id: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
  customer: { firstName: string; lastName: string; avatarUrl?: string | null };
}

export interface BusinessDetail extends BusinessListItem {
  autoConfirmAppointments?: boolean;
  phone?: string | null;
  email?: string | null;
  workingHours?: Array<{ dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean }>;
  images?: Array<{ id: string; url: string; sortOrder?: number }>;
  portfolioImages?: Array<{ id: string; url: string; caption?: string | null; sortOrder?: number }>;
  socialLinks?: Array<{ platform: string; url: string }>;
  sections?: BusinessSection[];
  services?: BusinessService[];
  staff?: BusinessStaff[];
  socialMedia?: Record<string, string | null>;
}

export interface TimeSlot {
  // Backend "HH:mm" formatında döner — date ile birleştirilerek ISO oluşturulur
  startTime: string;
  endTime: string;
  isAvailable: boolean;
}

export interface Appointment {
  id: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  totalPrice: number;
  notes?: string | null;
  business: { id: string; slug: string; name: string; coverUrl?: string | null };
  staff: { id: string; firstName: string; lastName: string };
  services: Array<{ id: string; name: string; price: number; durationMinutes: number }>;
}

export interface RescheduleAppointmentInput {
  startTime: string;
  staffId?: string;
  /** Panelden gönderilirse çakışma ve oda/cihaz kontrolü atlanır. */
  allowOverlap?: boolean;
}

export type ResourceType = 'ROOM' | 'EQUIPMENT' | 'OTHER';

/** Oda, kabin veya ekipman — randevu sırasında tahsis edilen fiziksel kaynak. */
export interface BusinessResource {
  id: string;
  businessId: string;
  name: string;
  type: ResourceType;
  /** Aynı anda kaç randevu barındırabilir (iki koltuklu oda için 2). */
  capacity: number;
  notes?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  /** Bu kaynağı kullanabilen hizmet sayısı. */
  _count?: { requirements: number };
}

/** Bakım / kullanım dışı dönemi: bu aralıkta kaynak tahsis edilemez. */
export interface ResourceBlackout {
  id: string;
  resourceId: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
  createdAt?: string;
}

/** Boş `resourceIds` = hizmet kaynak GEREKTİRMEZ. */
export interface ServiceResourceRequirement {
  serviceId: string;
  resourceIds: string[];
}

export type StockMovementType =
  | 'PURCHASE' | 'SALE' | 'SALE_RETURN' | 'ADJUSTMENT' | 'WASTE' | 'CONSUMPTION';

/** Elle girilebilen hareket türleri. Satış hareketleri adisyondan doğar. */
export type ManualStockMovementType = Exclude<StockMovementType, 'SALE' | 'SALE_RETURN'>;

/** Ürün. Tüm para alanları KURUŞ (tam sayı). */
export interface BusinessProduct {
  id: string;
  businessId: string;
  supplierId?: string | null;
  name: string;
  barcode?: string | null;
  unit: string;
  purchasePrice: number;
  salePrice: number;
  vatRate: number;
  /** Denormalize sayaç; doğru kaynak hareket toplamıdır. */
  stockQuantity: number;
  criticalLevel: number;
  /** Satılan ürün mü, hizmet sırasında kullanılan sarf malzeme mi? */
  isConsumable: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  supplier?: { id: string; name: string } | null;
}

/** Stok hareketi. `unitCost` KURUŞ. */
export interface StockMovement {
  id: string;
  businessId: string;
  productId: string;
  type: StockMovementType;
  /** İşaretli miktar: girişte pozitif, çıkışta negatif. */
  quantity: number;
  unitCost?: number | null;
  reason?: string | null;
  checkoutId?: string | null;
  createdById?: string | null;
  createdAt: string;
  product?: { id: string; name: string; unit: string } | null;
}

/** Ürün raporu satırı. `revenue`, `cost` ve `profit` KURUŞ. */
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

/** Hizmet başına kullanılan sarf malzeme reçetesi. */
export interface ServiceProductUsage {
  productId: string;
  quantity: number;
}

export type WaitlistStatus = 'WAITING' | 'OFFERED' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED';

export type WaitlistOfferStatus = 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';

/** Boşalan slot için gönderilen teklif. */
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

/** Bekleme listesi kaydı. Küçük `priority` önce teklif alır. */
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
  /** Gün içi tercih penceresi "HH:mm"; boş = gün boyu. */
  earliestTime?: string | null;
  latestTime?: string | null;
  status: WaitlistStatus;
  priority: number;
  note?: string | null;
  createdAt: string;
  updatedAt?: string;
  service?: { id: string; name: string } | null;
  staff?: { id: string; firstName: string; lastName: string } | null;
  customer?: { id: string; firstName: string; lastName: string; phone?: string | null } | null;
  manualCustomer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    phone?: string | null;
  } | null;
  offers?: WaitlistOffer[];
}
