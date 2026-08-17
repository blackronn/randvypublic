/**
 * PERSONEL YETKILERI — ARAYUZ TARAFI
 *
 * Katalogun SAHIBI sunucudur: apps/api/src/lib/staff-permissions.ts.
 * Etiketler ve aciklamalar GET /api/staff-permissions ucundan gelir; burada
 * KOPYALANMAZ. Burada yalnizca anahtar dizeleri ve kapsama tablosu var, cunku
 * "bu butonu goster mi" sorusunu sormak icin bir sabite ihtiyac var.
 *
 * Anahtar listesi sunucudan kayarsa yetki ekrani degil, yalnizca gizleme
 * mantigi yanilir; gelistirme modunda usePermissionCatalog bu kaymayi konsola
 * yazar (bkz. hooks/usePermissionCatalog.ts).
 *
 * GIZLEME KORUMA DEGILDIR. Sunucu her ucta assertPermission calistiriyor;
 * buradaki kontroller yalnizca kullaniciya kirik ekran gostermemek icin.
 */
export const PERMISSIONS = {
  // ── Randevu ve takvim ────────────────────────────────────────────────────
  APPOINTMENTS_VIEW_OWN: 'appointments.view.own',
  APPOINTMENTS_VIEW_ALL: 'appointments.view.all',
  APPOINTMENTS_CREATE_OWN: 'appointments.create.own',
  APPOINTMENTS_CREATE_ALL: 'appointments.create.all',
  APPOINTMENTS_MANAGE_OWN: 'appointments.manage.own',
  APPOINTMENTS_MANAGE_ALL: 'appointments.manage.all',
  APPOINTMENTS_TRANSFER: 'appointments.transfer',
  APPOINTMENTS_OVERLAP: 'appointments.overlap',
  APPOINTMENTS_BACKDATE: 'appointments.backdate',

  // ── Bekleme listesi ──────────────────────────────────────────────────────
  WAITLIST_VIEW: 'waitlist.view',
  WAITLIST_MANAGE: 'waitlist.manage',
  WAITLIST_PRIORITY: 'waitlist.priority',

  // ── Izin ve kapali saat ──────────────────────────────────────────────────
  TIMEOFF_VIEW: 'timeoff.view',
  TIMEOFF_MANAGE_OWN: 'timeoff.manage.own',
  TIMEOFF_MANAGE_ALL: 'timeoff.manage.all',

  // ── Oda, kabin, ekipman ──────────────────────────────────────────────────
  RESOURCES_VIEW: 'resources.view',
  RESOURCES_MANAGE: 'resources.manage',

  // ── Adisyon ──────────────────────────────────────────────────────────────
  CHECKOUTS_VIEW_OWN: 'checkouts.view.own',
  CHECKOUTS_VIEW_ALL: 'checkouts.view.all',
  CHECKOUTS_CREATE: 'checkouts.create',
  CHECKOUTS_CREATE_FOR_OTHERS: 'checkouts.create.forOthers',
  CHECKOUTS_CREDIT: 'checkouts.credit',
  CHECKOUTS_COUPON: 'checkouts.coupon',
  CHECKOUTS_EDIT_CLOSED: 'checkouts.edit.closed',
  CHECKOUTS_CANCEL: 'checkouts.cancel',

  // ── Borc ve tahsilat ─────────────────────────────────────────────────────
  DEBTS_VIEW: 'debts.view',
  DEBTS_COLLECT: 'debts.collect',
  DEBTS_CREATE: 'debts.create',
  DEBTS_PAYMENT_CANCEL: 'debts.payment.cancel',

  // ── Masraf ───────────────────────────────────────────────────────────────
  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_MANAGE: 'expenses.manage',
  EXPENSES_CANCEL: 'expenses.cancel',
  EXPENSES_CATEGORIES_MANAGE: 'expenses.categories.manage',

  // ── Kasa ve raporlar ─────────────────────────────────────────────────────
  CASH_REPORT_VIEW: 'cash_report.view',
  CASH_REPORT_HISTORY: 'cash_report.history',
  REPORTS_VIEW_OWN: 'reports.view.own',
  REPORTS_VIEW_ALL: 'reports.view.all',
  REPORTS_EXPORT: 'reports.export',

  // ── Prim ─────────────────────────────────────────────────────────────────
  COMMISSIONS_VIEW_OWN: 'commissions.view.own',
  COMMISSIONS_VIEW_ALL: 'commissions.view.all',
  COMMISSIONS_RULES_VIEW: 'commissions.rules.view',
  COMMISSIONS_RULES_MANAGE: 'commissions.rules.manage',
  COMMISSIONS_PAYOUT: 'commissions.payout',

  // ── Musteri ──────────────────────────────────────────────────────────────
  CUSTOMERS_VIEW: 'customers.view',
  CUSTOMERS_CONTACT_VIEW: 'customers.contact.view',
  CUSTOMERS_MANAGE: 'customers.manage',
  CUSTOMERS_IMPORT: 'customers.import',
  CUSTOMERS_BLOCK: 'customers.block',
  CUSTOMERS_DELETE: 'customers.delete',
  CUSTOMERS_NOTES_VIEW: 'customers.notes.view',
  CUSTOMERS_NOTES_MANAGE: 'customers.notes.manage',
  REVIEWS_VIEW: 'reviews.view',
  REVIEWS_REPLY: 'reviews.reply',

  // ── Hizmet, bolum, kategori ──────────────────────────────────────────────
  SERVICES_VIEW: 'services.view',
  SERVICES_MANAGE: 'services.manage',
  SECTIONS_MANAGE: 'sections.manage',
  CATEGORIES_MANAGE: 'categories.manage',

  // ── Paket ────────────────────────────────────────────────────────────────
  PACKAGES_TEMPLATES_MANAGE: 'packages.templates.manage',
  PACKAGES_SELL: 'packages.sell',
  PACKAGES_ADJUST: 'packages.adjust',

  // ── Urun ve stok ─────────────────────────────────────────────────────────
  PRODUCTS_VIEW: 'products.view',
  PRODUCTS_MANAGE: 'products.manage',
  PRODUCTS_STOCK: 'products.stock',
  PRODUCTS_SELL: 'products.sell',
  PRODUCTS_REPORT: 'products.report',

  // ── Kupon ve kampanya ────────────────────────────────────────────────────
  COUPONS_VIEW: 'coupons.view',
  COUPONS_MANAGE: 'coupons.manage',
  CAMPAIGNS_MANAGE: 'campaigns.manage',

  // ── Personel ─────────────────────────────────────────────────────────────
  STAFF_VIEW: 'staff.view',
  STAFF_MANAGE: 'staff.manage',
  STAFF_PERMISSIONS_VIEW: 'staff.permissions.view',
  STAFF_PERMISSIONS_MANAGE: 'staff.permissions.manage',
  STAFF_SERVICES_MANAGE: 'staff.services.manage',
  STAFF_HOURS_MANAGE: 'staff.hours.manage',

  // ── Isletme ayarlari ─────────────────────────────────────────────────────
  SETTINGS_VIEW: 'settings.view',
  SETTINGS_MANAGE: 'settings.manage',
  HOURS_MANAGE: 'hours.manage',
  GALLERY_MANAGE: 'gallery.manage',
  PORTFOLIO_MANAGE: 'portfolio.manage',
  SOCIAL_MANAGE: 'social.manage',
} as const;

export type StaffPermission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: StaffPermission[] = Object.values(PERMISSIONS);

/**
 * ISLETME SAHIBININ KENDINDEN KALDIRAMAYACAGI YETKILER.
 *
 * Sunucudaki OWNER_ALWAYS_ALLOWED'in aynasi (lib/staff-permissions.ts). Sahip
 * kendi yetkilerini kisabiliyor; bu dordunu de kapatabilseydi yetki ekranina
 * bir daha giremez, kararini geri alamazdi. Sunucu kaldirilmalarini reddediyor.
 *
 * Yetki EKRANI bu listeyi sunucudan gelen katalogdan (`ownerLocked`) okur.
 * Buradaki kopya menu gizlemesi icin: useMyPermissions katalog istegini
 * beklemeden karar verebilmeli. Kayma olursa usePermissionCatalog gelistirme
 * modunda konsola yazar.
 */
export const OWNER_LOCKED_PERMISSIONS: StaffPermission[] = [
  PERMISSIONS.STAFF_VIEW,
  PERMISSIONS.STAFF_PERMISSIONS_VIEW,
  PERMISSIONS.STAFF_PERMISSIONS_MANAGE,
  PERMISSIONS.SETTINGS_VIEW,
];

/**
 * GENIS YETKI DAR YETKIYI KAPSAR — sunucudaki IMPLIES tablosunun aynisi.
 *
 * Bu tablo olmadan "tum takvimi gorur" yetkisi olan personelin Takvim menusu
 * gizlenirdi: kayitli dizide `.own` anahtari bulunmaz, sunucu ise erisimi
 * verir. Iki taraf ayni tabloyu okumali.
 */
const IMPLIES: Partial<Record<StaffPermission, StaffPermission[]>> = {
  [PERMISSIONS.APPOINTMENTS_VIEW_ALL]: [PERMISSIONS.APPOINTMENTS_VIEW_OWN],
  [PERMISSIONS.APPOINTMENTS_CREATE_ALL]: [PERMISSIONS.APPOINTMENTS_CREATE_OWN],
  [PERMISSIONS.APPOINTMENTS_MANAGE_ALL]: [PERMISSIONS.APPOINTMENTS_MANAGE_OWN],
  [PERMISSIONS.TIMEOFF_MANAGE_ALL]: [PERMISSIONS.TIMEOFF_MANAGE_OWN],
  [PERMISSIONS.CHECKOUTS_VIEW_ALL]: [PERMISSIONS.CHECKOUTS_VIEW_OWN],
  [PERMISSIONS.REPORTS_VIEW_ALL]: [PERMISSIONS.REPORTS_VIEW_OWN],
  [PERMISSIONS.COMMISSIONS_VIEW_ALL]: [PERMISSIONS.COMMISSIONS_VIEW_OWN],
};

/** Elde tutulan yetkiler + kapsadiklari. Sunucudaki hasPermission ile ayni. */
export function permissionSetHas(held: Set<string>, permission: string): boolean {
  if (held.has(permission)) return true;
  for (const key of held) {
    const kapsanan = IMPLIES[key as StaffPermission];
    if (kapsanan && (kapsanan as string[]).includes(permission)) return true;
  }
  return false;
}

/** Yetki ekraninda "tumunu sec" kutucugunun uc durumu. */
export type GroupCheckState = 'none' | 'some' | 'all';

export function groupCheckState(keys: string[], selected: Set<string>): GroupCheckState {
  if (keys.length === 0) return 'none';
  const secili = keys.filter((k) => selected.has(k)).length;
  if (secili === 0) return 'none';
  return secili === keys.length ? 'all' : 'some';
}
