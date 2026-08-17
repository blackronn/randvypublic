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
