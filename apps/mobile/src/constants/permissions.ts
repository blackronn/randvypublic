/**
 * PERSONEL YETKI ANAHTARLARI — arayuz tarafi ayna.
 *
 * Tek dogru kaynak sunucudadir: apps/api/src/lib/staff-permissions.ts.
 * Yetki EKRANI katalogu calisma aninda `GET /api/staff-permissions` ile
 * cekiyor; etiket ve aciklamalar hicbir zaman buraya kopyalanmiyor.
 *
 * Burada yalnizca ANAHTAR DIZELERI var, cunku menuyu ve butonlari gizlerken
 * derleme zamaninda bir sabite ihtiyac duyuluyor: `perm.has(PERM.STAFF_VIEW)`
 * yazimi, elle yazilmis bir dizenin sessizce yanlis olmasindan korur.
 *
 * Sunucuda olmayan bir anahtar buraya yazilirsa hicbir personelde bulunmaz ve
 * ilgili menu ogesi herkese kapali gorunur — bu yuzden anahtarlar birebir
 * kopyalanmali, uydurulmamali.
 */
export const PERM = {
  // Randevu ve takvim
  APPOINTMENTS_VIEW_OWN: 'appointments.view.own',
  APPOINTMENTS_VIEW_ALL: 'appointments.view.all',
  APPOINTMENTS_CREATE_OWN: 'appointments.create.own',
  APPOINTMENTS_CREATE_ALL: 'appointments.create.all',
  APPOINTMENTS_MANAGE_OWN: 'appointments.manage.own',
  APPOINTMENTS_MANAGE_ALL: 'appointments.manage.all',
  APPOINTMENTS_TRANSFER: 'appointments.transfer',
  APPOINTMENTS_OVERLAP: 'appointments.overlap',
  APPOINTMENTS_BACKDATE: 'appointments.backdate',

  // Bekleme listesi
  WAITLIST_VIEW: 'waitlist.view',
  WAITLIST_MANAGE: 'waitlist.manage',
  WAITLIST_PRIORITY: 'waitlist.priority',

  // Izin ve kapali saat
  TIMEOFF_VIEW: 'timeoff.view',
  TIMEOFF_MANAGE_OWN: 'timeoff.manage.own',
  TIMEOFF_MANAGE_ALL: 'timeoff.manage.all',

  // Oda, kabin, ekipman
  RESOURCES_VIEW: 'resources.view',
  RESOURCES_MANAGE: 'resources.manage',

  // Adisyon
  CHECKOUTS_VIEW_OWN: 'checkouts.view.own',
  CHECKOUTS_VIEW_ALL: 'checkouts.view.all',
  CHECKOUTS_CREATE: 'checkouts.create',
  CHECKOUTS_CREATE_FOR_OTHERS: 'checkouts.create.forOthers',
  CHECKOUTS_CREDIT: 'checkouts.credit',
  CHECKOUTS_COUPON: 'checkouts.coupon',
  CHECKOUTS_EDIT_CLOSED: 'checkouts.edit.closed',
  CHECKOUTS_CANCEL: 'checkouts.cancel',

  // Borc ve tahsilat
  DEBTS_VIEW: 'debts.view',
  DEBTS_COLLECT: 'debts.collect',
  DEBTS_CREATE: 'debts.create',
  DEBTS_PAYMENT_CANCEL: 'debts.payment.cancel',

  // Masraf
  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_MANAGE: 'expenses.manage',
  EXPENSES_CANCEL: 'expenses.cancel',
  EXPENSES_CATEGORIES_MANAGE: 'expenses.categories.manage',

  // Kasa ve raporlar
  CASH_REPORT_VIEW: 'cash_report.view',
  CASH_REPORT_HISTORY: 'cash_report.history',
  REPORTS_VIEW_OWN: 'reports.view.own',
  REPORTS_VIEW_ALL: 'reports.view.all',
  REPORTS_EXPORT: 'reports.export',

  // Prim
  COMMISSIONS_VIEW_OWN: 'commissions.view.own',
  COMMISSIONS_VIEW_ALL: 'commissions.view.all',
  COMMISSIONS_RULES_VIEW: 'commissions.rules.view',
  COMMISSIONS_RULES_MANAGE: 'commissions.rules.manage',
  COMMISSIONS_PAYOUT: 'commissions.payout',

  // Musteri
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

  // Hizmet, bolum, kategori
  SERVICES_VIEW: 'services.view',
  SERVICES_MANAGE: 'services.manage',
  SECTIONS_MANAGE: 'sections.manage',
  CATEGORIES_MANAGE: 'categories.manage',

  // Paket
  PACKAGES_TEMPLATES_MANAGE: 'packages.templates.manage',
  PACKAGES_SELL: 'packages.sell',
  PACKAGES_ADJUST: 'packages.adjust',

  // Urun ve stok
  PRODUCTS_VIEW: 'products.view',
  PRODUCTS_MANAGE: 'products.manage',
  PRODUCTS_STOCK: 'products.stock',
  PRODUCTS_SELL: 'products.sell',
  PRODUCTS_REPORT: 'products.report',

  // Kupon ve kampanya
  COUPONS_VIEW: 'coupons.view',
  COUPONS_MANAGE: 'coupons.manage',
  CAMPAIGNS_MANAGE: 'campaigns.manage',

  // Personel
  STAFF_VIEW: 'staff.view',
  STAFF_MANAGE: 'staff.manage',
  STAFF_PERMISSIONS_VIEW: 'staff.permissions.view',
  STAFF_PERMISSIONS_MANAGE: 'staff.permissions.manage',
  STAFF_SERVICES_MANAGE: 'staff.services.manage',
  STAFF_HOURS_MANAGE: 'staff.hours.manage',

  // Isletme ayarlari
  SETTINGS_VIEW: 'settings.view',
  SETTINGS_MANAGE: 'settings.manage',
  HOURS_MANAGE: 'hours.manage',
  GALLERY_MANAGE: 'gallery.manage',
  PORTFOLIO_MANAGE: 'portfolio.manage',
  SOCIAL_MANAGE: 'social.manage',
} as const;

export type PermissionKey = (typeof PERM)[keyof typeof PERM];

/**
 * ISLETME SAHIBININ KENDINDEN KALDIRAMAYACAGI ANAHTARLAR.
 *
 * Sunucudaki OWNER_ALWAYS_ALLOWED ile birebir ayni dortlu
 * (apps/api/src/lib/staff-permissions.ts). Sahip kendi yetkisini kisabiliyor;
 * ama bunlari kapatabilseydi yetki ekranina bir daha giremez, kararini geri
 * alamazdi. Sunucu kaydetmeyi reddediyor (assertCanGrant, 400).
 *
 * Yetki EKRANI bu listeyi katalogdan (`ownerLocked`) okur. Burada tutulmasinin
 * sebebi menu gizlemesi: `useMyPermissions` katalogu beklemeden, es zamanli
 * cevap vermek zorunda.
 */
export const OWNER_LOCKED_PERMISSIONS: readonly string[] = [
  PERM.STAFF_VIEW,
  PERM.STAFF_PERMISSIONS_VIEW,
  PERM.STAFF_PERMISSIONS_MANAGE,
  PERM.SETTINGS_VIEW,
];

/**
 * GENIS YETKI DAR YETKIYI KAPSAR.
 *
 * Sunucudaki IMPLIES tablosunun aynisi. Arayuz de ayni kapsamayi bilmek
 * zorunda: yalnizca "tum takvimi gorur" yetkisi olan biri icin takvim sekmesi
 * `appointments.view.own` sorusuna takilip gizlenirdi — sunucu ekrani acardi,
 * menu ise gostermezdi.
 *
 * Cagri yerlerinde DAR anahtar sorulur; kapsama burada cozulur.
 */
const IMPLIES: Partial<Record<string, readonly string[]>> = {
  [PERM.APPOINTMENTS_VIEW_ALL]: [PERM.APPOINTMENTS_VIEW_OWN],
  [PERM.APPOINTMENTS_CREATE_ALL]: [PERM.APPOINTMENTS_CREATE_OWN],
  [PERM.APPOINTMENTS_MANAGE_ALL]: [PERM.APPOINTMENTS_MANAGE_OWN],
  [PERM.TIMEOFF_MANAGE_ALL]: [PERM.TIMEOFF_MANAGE_OWN],
  [PERM.CHECKOUTS_VIEW_ALL]: [PERM.CHECKOUTS_VIEW_OWN],
  [PERM.REPORTS_VIEW_ALL]: [PERM.REPORTS_VIEW_OWN],
  [PERM.COMMISSIONS_VIEW_ALL]: [PERM.COMMISSIONS_VIEW_OWN],
};

/** Elde tutulan yetkiler istenen yetkiyi (kapsama dahil) karsiliyor mu? */
export function permissionsAllow(held: readonly string[], wanted: string): boolean {
  if (held.includes(wanted)) return true;
  return held.some((key) => IMPLIES[key]?.includes(wanted) ?? false);
}
