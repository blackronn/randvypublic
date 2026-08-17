import { prisma } from '@appointly/database';
import { AppError, ErrorCodes } from '../utils/errors.js';

/**
 * PERSONEL YETKILERI
 *
 * Yetki modeli bugune kadar iki kademeliydi: isletme sahibi her seyi gorur,
 * personel yalnizca kendi kaydini. Arada kalan gercek ihtiyaclar vardi —
 * "resepsiyonist takvimi ve tahsilati gorsun ama kasa raporunu gormesin",
 * "kalfa fiyat degistiremesin".
 *
 * TASARIM: izinler personelin uzerinde bir dizi. Bos dizi = temel personel
 * yetkisi; hicbir sey degismez. Isletme sahibi bu listeden BAGIMSIZ olarak
 * her seye erisir — sahibin yetkisi kisitlanamaz.
 *
 * Katalog burada tek yerde tutulur: arayuz de sunucu da bunu okur, ikisi
 * birbirinden kayamaz.
 */

export const STAFF_PERMISSIONS = {
  /** Diger personelin randevularini gorur ve yonetir. */
  APPOINTMENTS_ALL: 'appointments.all',
  /** Diger personelin adisyonlarini gorur. */
  CHECKOUTS_ALL: 'checkouts.all',
  /** Kasa raporunu gorur. */
  CASH_REPORT_VIEW: 'cash_report.view',
  /** Masraflari gorur ve girer. */
  EXPENSES_MANAGE: 'expenses.manage',
  /** Gelir raporlarini gorur. */
  REPORTS_VIEW: 'reports.view',
  /** Hizmet ve fiyatlari duzenler. */
  SERVICES_MANAGE: 'services.manage',
  /** Musteri defterini duzenler. */
  CUSTOMERS_MANAGE: 'customers.manage',
  /** Urun ve stok yonetir. */
  PRODUCTS_MANAGE: 'products.manage',
  /** Kupon olusturur ve duzenler. */
  COUPONS_MANAGE: 'coupons.manage',
  /** BASKA personelin primini gorur. Kendi primini gormek icin izin gerekmez. */
  COMMISSIONS_ALL: 'commissions.all',
  /** Bekleme listesini yonetir. */
  WAITLIST_MANAGE: 'waitlist.manage',
  /** Oda/kabin/ekipman yonetir. */
  RESOURCES_MANAGE: 'resources.manage',
  /** Paket satar ve yonetir. */
  PACKAGES_MANAGE: 'packages.manage',
} as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS];

/** Arayuzde gosterilecek Turkce etiketler ve aciklamalar. */
export const PERMISSION_LABELS: Record<StaffPermission, { label: string; description: string }> = {
  [STAFF_PERMISSIONS.APPOINTMENTS_ALL]: {
    label: 'Tüm randevular',
    description: 'Diğer personelin randevularını görebilir ve yönetebilir.',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_ALL]: {
    label: 'Tüm adisyonlar',
    description: 'Yalnızca kendi adisyonlarını değil, tümünü görebilir.',
  },
  [STAFF_PERMISSIONS.CASH_REPORT_VIEW]: {
    label: 'Kasa raporu',
    description: 'Günlük kasa raporunu görebilir.',
  },
  [STAFF_PERMISSIONS.EXPENSES_MANAGE]: {
    label: 'Masraflar',
    description: 'Masrafları görebilir ve yeni masraf girebilir.',
  },
  [STAFF_PERMISSIONS.REPORTS_VIEW]: {
    label: 'Gelir raporları',
    description: 'İşletmenin gelir raporlarını görebilir.',
  },
  [STAFF_PERMISSIONS.SERVICES_MANAGE]: {
    label: 'Hizmet ve fiyatlar',
    description: 'Hizmet ekleyebilir, fiyat değiştirebilir.',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_MANAGE]: {
    label: 'Müşteri defteri',
    description: 'Müşteri ekleyebilir, düzenleyebilir.',
  },
  [STAFF_PERMISSIONS.PRODUCTS_MANAGE]: {
    label: 'Ürün ve stok',
    description: 'Ürün ekleyebilir, stok hareketi girebilir.',
  },
  [STAFF_PERMISSIONS.COUPONS_MANAGE]: {
    label: 'Kuponlar',
    description: 'İndirim kuponu oluşturabilir ve düzenleyebilir.',
  },
  [STAFF_PERMISSIONS.COMMISSIONS_ALL]: {
    label: 'Tüm primler',
    description: 'Diğer personelin primini görebilir. Kendi primini görmek için izin gerekmez.',
  },
  [STAFF_PERMISSIONS.WAITLIST_MANAGE]: {
    label: 'Bekleme listesi',
    description: 'Bekleme listesini yönetebilir.',
  },
  [STAFF_PERMISSIONS.RESOURCES_MANAGE]: {
    label: 'Oda ve ekipman',
    description: 'Oda, kabin ve ekipman tanımlayabilir.',
  },
  [STAFF_PERMISSIONS.PACKAGES_MANAGE]: {
    label: 'Paketler',
    description: 'Seans paketi tanımlayabilir ve satabilir.',
  },
};

export const ALL_PERMISSIONS = Object.values(STAFF_PERMISSIONS);

export function isValidPermission(value: string): value is StaffPermission {
  return (ALL_PERMISSIONS as string[]).includes(value);
}

export interface ViewerScope {
  /** Isletme sahibi mi (veya admin)? */
  isOwner: boolean;
  /** Personel kaydi; sahip de bir personel kaydina sahip olabilir. */
  staffId: string | null;
  permissions: StaffPermission[];
}

/**
 * Cagiranin bu isletmedeki kapsamini cozer.
 *
 * Her modul kendi yetki daraltmasini elle yazmak yerine bunu cagirir; aksi
 * halde ayni kural her modulde biraz farkli uygulanir ve aradaki fark bir
 * veri sizintisi olur.
 */
export async function resolveViewerScope(
  businessId: string,
  userId: string,
  role: string,
): Promise<ViewerScope> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { ownerId: true },
  });
  if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

  const isOwner = role === 'ADMIN' || business.ownerId === userId;

  const staff = await prisma.staff.findFirst({
    where: { businessId, userId },
    select: { id: true, permissions: true },
  });

  if (!isOwner && !staff) {
    throw new AppError('Bu işletme üzerinde yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
  }

  return {
    isOwner,
    staffId: staff?.id ?? null,
    permissions: (staff?.permissions ?? []).filter(isValidPermission),
  };
}

/** Isletme sahibi her zaman yetkilidir; personelde izin listesine bakilir. */
export function hasPermission(scope: ViewerScope, permission: StaffPermission): boolean {
  return scope.isOwner || scope.permissions.includes(permission);
}

export function assertPermission(scope: ViewerScope, permission: StaffPermission): void {
  if (!hasPermission(scope, permission)) {
    const label = PERMISSION_LABELS[permission]?.label ?? 'bu işlem';
    throw new AppError(`"${label}" için yetkiniz yok`, 403, ErrorCodes.FORBIDDEN);
  }
}
