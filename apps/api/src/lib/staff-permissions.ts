import { prisma } from '@appointly/database';
import { AppError, ErrorCodes } from '../utils/errors.js';

/**
 * PERSONEL YETKILERI
 *
 * Isletme sahibi, personelinin hangi ekranlari gorup hangi islemleri
 * yapabilecegini tek tek ayarlar.
 *
 * TASARIM
 *  - Izinler personelin uzerinde bir dizi (Staff.permissions, TEXT[]).
 *  - Isletme sahibi bu listeden BAGIMSIZ olarak her seye erisir; sahibin
 *    yetkisi kisitlanamaz.
 *  - Katalog burada TEK YERDE: sunucu da arayuz de bunu okur, ikisi
 *    birbirinden kayamaz.
 *
 * GORME VE YAPMA AYRI ANAHTARLARDIR. "Kasa raporunu gorebilir" ile "masraf
 * ekleyebilir" bir arada tutulamaz.
 *
 * KENDI/HERKES ikiligi YALNIZCA anlamli oldugu yerde var (randevu, adisyon,
 * prim, rapor, izin). Kalan alanlarda tek anahtar yeterli; her yetkiye zorla
 * kapsam eklemek katalogu okunamaz hale getirir.
 *
 * BOS DIZI ARTIK "BUGUNKU DAVRANIS" DEGIL. Faz 8'de yalnizca 3 anahtar
 * uygulaniyordu ve bos dizi zararsizdi. Artik bos dizi "hicbir sey yapamaz"
 * demek; mevcut personel 20260821000000_backfill_staff_permissions
 * migration'i ile bugun yapabildigi her seyle dolduruldu.
 */

export const STAFF_PERMISSIONS = {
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

export type StaffPermission = (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS];

/** Arayuzun yetkileri baslik altinda gruplamasi icin. */
export type PermissionGroup =
  | 'Randevu ve takvim'
  | 'Bekleme listesi'
  | 'İzin ve kapalı saat'
  | 'Oda ve ekipman'
  | 'Adisyon'
  | 'Borç ve tahsilat'
  | 'Masraf'
  | 'Kasa ve raporlar'
  | 'Prim'
  | 'Müşteriler'
  | 'Hizmetler'
  | 'Paketler'
  | 'Ürün ve stok'
  | 'Kupon ve kampanya'
  | 'Personel'
  | 'İşletme ayarları';

export interface PermissionMeta {
  label: string;
  description: string;
  group: PermissionGroup;
}

export const PERMISSION_LABELS: Record<StaffPermission, PermissionMeta> = {
  [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN]: {
    label: 'Kendi takvimini görür',
    description: 'Yalnızca kendisine atanmış randevuları ve takvimini görebilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL]: {
    label: 'Tüm takvimi görür',
    description: 'Bütün personelin randevularını ve takvimini görebilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_CREATE_OWN]: {
    label: 'Kendine randevu ekler',
    description: 'Kendi takvimine yeni randevu oluşturabilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_CREATE_ALL]: {
    label: 'Herkese randevu ekler',
    description: 'Başka personelin takvimine randevu oluşturabilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN]: {
    label: 'Kendi randevusunu yönetir',
    description: 'Kendi randevusunu onaylar, tamamlar, gelmedi işaretler, iptal eder, erteler.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL]: {
    label: 'Tüm randevuları yönetir',
    description: 'Başka personelin randevusunu da onaylayabilir, iptal edebilir, erteleyebilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_TRANSFER]: {
    label: 'Randevuyu başka personele aktarır',
    description: 'Bir randevunun atandığı personeli değiştirebilir.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_OVERLAP]: {
    label: 'Çakışan saate randevu ekler',
    description:
      'Dolu bir saate zorla randevu yazabilir. Oda ve ekipman kontrolü de atlanır.',
    group: 'Randevu ve takvim',
  },
  [STAFF_PERMISSIONS.APPOINTMENTS_BACKDATE]: {
    label: 'Geçmiş tarihe randevu ekler',
    description: 'Geçmiş bir gün veya saate randevu kaydı açabilir. Ciro raporunu etkiler.',
    group: 'Randevu ve takvim',
  },

  [STAFF_PERMISSIONS.WAITLIST_VIEW]: {
    label: 'Bekleme listesini görür',
    description: 'Bekleyen müşterilerin adını ve iletişim bilgisini görebilir.',
    group: 'Bekleme listesi',
  },
  [STAFF_PERMISSIONS.WAITLIST_MANAGE]: {
    label: 'Bekleme kaydı ekler ve siler',
    description: 'Listeye yeni kayıt girebilir, mevcut kaydı silebilir.',
    group: 'Bekleme listesi',
  },
  [STAFF_PERMISSIONS.WAITLIST_PRIORITY]: {
    label: 'Bekleme sırasını değiştirir',
    description: 'Bir kaydı sırada öne alabilir.',
    group: 'Bekleme listesi',
  },

  [STAFF_PERMISSIONS.TIMEOFF_VIEW]: {
    label: 'İzinleri görür',
    description: 'İzinleri ve kapalı saatleri takvimde görebilir.',
    group: 'İzin ve kapalı saat',
  },
  [STAFF_PERMISSIONS.TIMEOFF_MANAGE_OWN]: {
    label: 'Kendine izin ekler',
    description: 'Kendi takviminde kapalı saat veya izin tanımlayabilir.',
    group: 'İzin ve kapalı saat',
  },
  [STAFF_PERMISSIONS.TIMEOFF_MANAGE_ALL]: {
    label: 'Herkese izin ekler',
    description:
      'Tüm personel veya işletme geneli için izin tanımlayabilir. Çakışan randevular toplu iptal edilir.',
    group: 'İzin ve kapalı saat',
  },

  [STAFF_PERMISSIONS.RESOURCES_VIEW]: {
    label: 'Oda ve ekipmanları görür',
    description: 'Tanımlı oda, kabin ve ekipmanları görebilir.',
    group: 'Oda ve ekipman',
  },
  [STAFF_PERMISSIONS.RESOURCES_MANAGE]: {
    label: 'Oda ve ekipman yönetir',
    description: 'Kaynak ekleyebilir, düzenleyebilir, bakım kaydı girebilir.',
    group: 'Oda ve ekipman',
  },

  [STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN]: {
    label: 'Kendi adisyonlarını görür',
    description: 'Yalnızca kendi kestiği adisyonları listeleyebilir.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_VIEW_ALL]: {
    label: 'Tüm adisyonları görür',
    description: 'Bütün personelin adisyonlarını ve ciro dökümünü görebilir.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_CREATE]: {
    label: 'Adisyon keser',
    description: 'Satış kapatıp tahsilat alabilir.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_CREATE_FOR_OTHERS]: {
    label: 'Başka personel adına adisyon keser',
    description: 'Ciro ve bahşiş seçtiği personele yazılır.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_CREDIT]: {
    label: 'Veresiye satış yapar',
    description: 'Adisyonu tahsilatsız veya kısmi tahsilatla kapatabilir; kalan borç yazılır.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_COUPON]: {
    label: 'Kupon uygular',
    description: 'Adisyonda indirim kuponu kullanabilir.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_EDIT_CLOSED]: {
    label: 'Kapanmış adisyonu düzenler',
    description: 'Ödenmiş bir adisyonun tutarını, indirimini veya ödeme yöntemini değiştirebilir.',
    group: 'Adisyon',
  },
  [STAFF_PERMISSIONS.CHECKOUTS_CANCEL]: {
    label: 'Adisyon iptal eder',
    description: 'Stok, kupon, paket seansı ve prim ters kaydı ile birlikte adisyonu iptal eder.',
    group: 'Adisyon',
  },

  [STAFF_PERMISSIONS.DEBTS_VIEW]: {
    label: 'Borçları görür',
    description: 'Borçlu müşteri listesini ve toplam alacağı görebilir.',
    group: 'Borç ve tahsilat',
  },
  [STAFF_PERMISSIONS.DEBTS_COLLECT]: {
    label: 'Borç tahsilatı alır',
    description: 'Müşteriden borcuna karşılık tahsilat girebilir.',
    group: 'Borç ve tahsilat',
  },
  [STAFF_PERMISSIONS.DEBTS_CREATE]: {
    label: 'Deftere borç yazar',
    description: 'Adisyon kesmeden müşteri adına borç kaydı açabilir.',
    group: 'Borç ve tahsilat',
  },
  [STAFF_PERMISSIONS.DEBTS_PAYMENT_CANCEL]: {
    label: 'Tahsilat iptal eder',
    description: 'Alınmış bir tahsilatı iptal eder; borç yeniden açılır.',
    group: 'Borç ve tahsilat',
  },

  [STAFF_PERMISSIONS.EXPENSES_VIEW]: {
    label: 'Masrafları görür',
    description: 'Masraf listesini ve dönem toplamını görebilir.',
    group: 'Masraf',
  },
  [STAFF_PERMISSIONS.EXPENSES_MANAGE]: {
    label: 'Masraf ekler ve düzenler',
    description: 'Yeni masraf girebilir, mevcut masrafı değiştirebilir.',
    group: 'Masraf',
  },
  [STAFF_PERMISSIONS.EXPENSES_CANCEL]: {
    label: 'Masraf iptal eder',
    description: 'Girilmiş bir masrafı iptal edebilir.',
    group: 'Masraf',
  },
  [STAFF_PERMISSIONS.EXPENSES_CATEGORIES_MANAGE]: {
    label: 'Masraf kategorisi yönetir',
    description: 'İşletmeye özel masraf kategorisi ekleyebilir.',
    group: 'Masraf',
  },

  [STAFF_PERMISSIONS.CASH_REPORT_VIEW]: {
    label: 'Kasa raporunu görür',
    description: 'Günlük kasa raporunu görebilir: tahsilat, masraf, net kasa.',
    group: 'Kasa ve raporlar',
  },
  [STAFF_PERMISSIONS.CASH_REPORT_HISTORY]: {
    label: 'Geçmiş kasa raporlarını görür',
    description: 'Bugünden önceki günlerin kasa raporuna erişebilir.',
    group: 'Kasa ve raporlar',
  },
  [STAFF_PERMISSIONS.REPORTS_VIEW_OWN]: {
    label: 'Kendi gelir raporunu görür',
    description: 'Kendi cirosunu, randevu ve müşteri sayılarını görebilir.',
    group: 'Kasa ve raporlar',
  },
  [STAFF_PERMISSIONS.REPORTS_VIEW_ALL]: {
    label: 'İşletme raporunu görür',
    description: 'Tüm personelin cirosunu ve işletme geneli rakamları görebilir.',
    group: 'Kasa ve raporlar',
  },
  [STAFF_PERMISSIONS.REPORTS_EXPORT]: {
    label: 'Rapor indirir',
    description: 'Gelir raporunu CSV olarak dışa aktarabilir.',
    group: 'Kasa ve raporlar',
  },

  [STAFF_PERMISSIONS.COMMISSIONS_VIEW_OWN]: {
    label: 'Kendi primini görür',
    description: 'Kendi hak edişini, ödenen ve kalan tutarı görebilir.',
    group: 'Prim',
  },
  [STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL]: {
    label: 'Tüm primleri görür',
    description: 'Bütün personelin prim özetini görebilir.',
    group: 'Prim',
  },
  [STAFF_PERMISSIONS.COMMISSIONS_RULES_VIEW]: {
    label: 'Prim oranlarını görür',
    description: 'Tanımlı prim kurallarını ve oranlarını görebilir.',
    group: 'Prim',
  },
  [STAFF_PERMISSIONS.COMMISSIONS_RULES_MANAGE]: {
    label: 'Prim kuralı yönetir',
    description: 'Prim kuralı ekleyebilir, düzenleyebilir, silebilir.',
    group: 'Prim',
  },
  [STAFF_PERMISSIONS.COMMISSIONS_PAYOUT]: {
    label: 'Prim ödemesi kaydeder',
    description: 'Personele prim ödemesi girebilir; kasaya masraf olarak da yazılır.',
    group: 'Prim',
  },

  [STAFF_PERMISSIONS.CUSTOMERS_VIEW]: {
    label: 'Müşteri defterini görür',
    description: 'Müşteri listesini görebilir ve arama yapabilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_CONTACT_VIEW]: {
    label: 'Müşteri telefonunu görür',
    description: 'Müşterinin telefon ve e-posta bilgisine erişebilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_MANAGE]: {
    label: 'Müşteri ekler ve düzenler',
    description: 'Yeni müşteri kaydı açabilir, mevcut kaydı güncelleyebilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_IMPORT]: {
    label: 'Rehberden müşteri aktarır',
    description: 'Telefon rehberinden toplu müşteri ekleyebilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_BLOCK]: {
    label: 'Müşteri engeller',
    description: 'Müşteriyi randevu alamaz hale getirebilir, engelini kaldırabilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_DELETE]: {
    label: 'Müşteri siler',
    description: 'Müşteri kaydını pasife alabilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_NOTES_VIEW]: {
    label: 'Müşteri notlarını görür',
    description: 'Müşteriye yazılmış işletme notunu okuyabilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.CUSTOMERS_NOTES_MANAGE]: {
    label: 'Müşteri notu yazar',
    description: 'Müşteri kaydına not ekleyebilir ve güncelleyebilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.REVIEWS_VIEW]: {
    label: 'Yorumları görür',
    description: 'Müşteri değerlendirmelerini ve puanları görebilir.',
    group: 'Müşteriler',
  },
  [STAFF_PERMISSIONS.REVIEWS_REPLY]: {
    label: 'Yoruma yanıt verir',
    description: 'Müşteri yorumuna işletme adına yanıt yazabilir.',
    group: 'Müşteriler',
  },

  [STAFF_PERMISSIONS.SERVICES_VIEW]: {
    label: 'Hizmet listesini görür',
    description: 'Panelde hizmetleri, fiyatlarını ve sürelerini görebilir.',
    group: 'Hizmetler',
  },
  [STAFF_PERMISSIONS.SERVICES_MANAGE]: {
    label: 'Hizmet yönetir',
    description: 'Hizmet ekleyebilir, fiyat ve süre değiştirebilir, bölüme taşıyabilir.',
    group: 'Hizmetler',
  },
  [STAFF_PERMISSIONS.SECTIONS_MANAGE]: {
    label: 'Bölüm yönetir',
    description: 'Bölüm oluşturabilir, düzenleyebilir, gizleyebilir.',
    group: 'Hizmetler',
  },
  [STAFF_PERMISSIONS.CATEGORIES_MANAGE]: {
    label: 'Kategori yönetir',
    description: 'Hizmet kategorisi ekleyebilir, düzenleyebilir, silebilir.',
    group: 'Hizmetler',
  },

  [STAFF_PERMISSIONS.PACKAGES_TEMPLATES_MANAGE]: {
    label: 'Paket tanımlar',
    description: 'Seans paketi şablonu oluşturabilir ve düzenleyebilir.',
    group: 'Paketler',
  },
  [STAFF_PERMISSIONS.PACKAGES_SELL]: {
    label: 'Paket satar',
    description: 'Müşteriye seans paketi satabilir.',
    group: 'Paketler',
  },
  [STAFF_PERMISSIONS.PACKAGES_ADJUST]: {
    label: 'Paket düzeltmesi yapar',
    description: 'Seans ekleyip düşebilir, paketi dondurabilir, uzatabilir, iade edebilir.',
    group: 'Paketler',
  },

  [STAFF_PERMISSIONS.PRODUCTS_VIEW]: {
    label: 'Ürün ve stoğu görür',
    description: 'Ürün listesini, stok miktarlarını ve stok geçmişini görebilir.',
    group: 'Ürün ve stok',
  },
  [STAFF_PERMISSIONS.PRODUCTS_MANAGE]: {
    label: 'Ürün yönetir',
    description: 'Ürün ekleyebilir, fiyat ve reçete düzenleyebilir.',
    group: 'Ürün ve stok',
  },
  [STAFF_PERMISSIONS.PRODUCTS_STOCK]: {
    label: 'Stok hareketi girer',
    description: 'Alım, sayım düzeltmesi ve fire kaydı girebilir.',
    group: 'Ürün ve stok',
  },
  [STAFF_PERMISSIONS.PRODUCTS_SELL]: {
    label: 'Ürün satar',
    description: 'Adisyona ürün kalemi ekleyebilir.',
    group: 'Ürün ve stok',
  },
  [STAFF_PERMISSIONS.PRODUCTS_REPORT]: {
    label: 'Ürün kâr raporunu görür',
    description: 'Ürünlerin alış fiyatını ve kâr marjını görebilir.',
    group: 'Ürün ve stok',
  },

  [STAFF_PERMISSIONS.COUPONS_VIEW]: {
    label: 'Kuponları görür',
    description: 'Tanımlı indirim kuponlarını ve kullanım sayılarını görebilir.',
    group: 'Kupon ve kampanya',
  },
  [STAFF_PERMISSIONS.COUPONS_MANAGE]: {
    label: 'Kupon yönetir',
    description: 'İndirim kuponu oluşturabilir, düzenleyebilir, silebilir.',
    group: 'Kupon ve kampanya',
  },
  [STAFF_PERMISSIONS.CAMPAIGNS_MANAGE]: {
    label: 'Kampanya yönetir',
    description: 'Süreli indirim kampanyası oluşturabilir ve kapatabilir.',
    group: 'Kupon ve kampanya',
  },

  [STAFF_PERMISSIONS.STAFF_VIEW]: {
    label: 'Personel listesini görür',
    description: 'Ekipteki personeli ve detaylarını görebilir.',
    group: 'Personel',
  },
  [STAFF_PERMISSIONS.STAFF_MANAGE]: {
    label: 'Personel yönetir',
    description: 'Personel ekleyebilir, bilgilerini düzenleyebilir, çıkarabilir.',
    group: 'Personel',
  },
  [STAFF_PERMISSIONS.STAFF_PERMISSIONS_VIEW]: {
    label: 'Personel yetkilerini görür',
    description: 'Diğer personelin hangi yetkilere sahip olduğunu görebilir.',
    group: 'Personel',
  },
  [STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE]: {
    label: 'Personel yetkilerini düzenler',
    description:
      'Diğer personelin yetkilerini değiştirebilir. Kendisinde olmayan bir yetkiyi veremez ve kendi yetkisini düzenleyemez.',
    group: 'Personel',
  },
  [STAFF_PERMISSIONS.STAFF_SERVICES_MANAGE]: {
    label: 'Personelin hizmetlerini düzenler',
    description: 'Bir personelin hangi hizmetleri verdiğini değiştirebilir.',
    group: 'Personel',
  },
  [STAFF_PERMISSIONS.STAFF_HOURS_MANAGE]: {
    label: 'Personelin saatlerini düzenler',
    description: 'Bir personelin çalışma saatlerini değiştirebilir.',
    group: 'Personel',
  },

  [STAFF_PERMISSIONS.SETTINGS_VIEW]: {
    label: 'İşletme bilgilerini görür',
    description: 'İşletme adı, iletişim ve çalışma saatlerini görebilir.',
    group: 'İşletme ayarları',
  },
  [STAFF_PERMISSIONS.SETTINGS_MANAGE]: {
    label: 'İşletme bilgilerini düzenler',
    description: 'İşletme adı, açıklama, iletişim ve bildirim ayarlarını değiştirebilir.',
    group: 'İşletme ayarları',
  },
  [STAFF_PERMISSIONS.HOURS_MANAGE]: {
    label: 'Çalışma saatlerini düzenler',
    description: 'İşletmenin açılış ve kapanış saatlerini değiştirebilir.',
    group: 'İşletme ayarları',
  },
  [STAFF_PERMISSIONS.GALLERY_MANAGE]: {
    label: 'Salon fotoğraflarını yönetir',
    description: 'İşletme galerisine fotoğraf ekleyebilir ve silebilir.',
    group: 'İşletme ayarları',
  },
  [STAFF_PERMISSIONS.PORTFOLIO_MANAGE]: {
    label: 'Portfolyoyu yönetir',
    description: 'Yapılan işlerin fotoğraflarını ekleyebilir ve silebilir.',
    group: 'İşletme ayarları',
  },
  [STAFF_PERMISSIONS.SOCIAL_MANAGE]: {
    label: 'Sosyal medya bağlantılarını düzenler',
    description: 'İşletmenin sosyal medya adreslerini değiştirebilir.',
    group: 'İşletme ayarları',
  },
};

export const ALL_PERMISSIONS = Object.values(STAFF_PERMISSIONS);

/**
 * GENIS YETKI DAR YETKIYI KAPSAR.
 *
 * "Tum randevulari gorur" yetkisi olan biri kendi randevularini da gorur.
 * Bu tabloyu tek yerde tutuyoruz; aksi halde her cagri yerinde iki ayri
 * kontrol yazmak gerekirdi ve biri unutuldugunda yetkili kullanici kendi
 * kaydini goremez hale gelirdi.
 */
const IMPLIES: Partial<Record<StaffPermission, StaffPermission[]>> = {
  [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL]: [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN],
  [STAFF_PERMISSIONS.APPOINTMENTS_CREATE_ALL]: [STAFF_PERMISSIONS.APPOINTMENTS_CREATE_OWN],
  [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL]: [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN],
  [STAFF_PERMISSIONS.TIMEOFF_MANAGE_ALL]: [STAFF_PERMISSIONS.TIMEOFF_MANAGE_OWN],
  [STAFF_PERMISSIONS.CHECKOUTS_VIEW_ALL]: [STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN],
  [STAFF_PERMISSIONS.REPORTS_VIEW_ALL]: [STAFF_PERMISSIONS.REPORTS_VIEW_OWN],
  [STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL]: [STAFF_PERMISSIONS.COMMISSIONS_VIEW_OWN],
};

/**
 * Yeni eklenen personelin varsayilan yetkileri.
 *
 * Bir kuaforun ise baslar baslamaz yapabilmesi gerekenler: takvimini gorur,
 * kendi randevusunu yonetir, satis keser, musteri ekler. Isletme sahibi
 * personel ekleme ekranindan bunu degistirebilir.
 *
 * Para ve ayar yetkileri (kasa, prim oranlari, masraf, hizmet fiyati)
 * BILINCLI OLARAK YOK.
 */
export const DEFAULT_STAFF_PERMISSIONS: StaffPermission[] = [
  STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN,
  STAFF_PERMISSIONS.APPOINTMENTS_CREATE_OWN,
  STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN,
  STAFF_PERMISSIONS.TIMEOFF_VIEW,
  STAFF_PERMISSIONS.RESOURCES_VIEW,
  STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN,
  STAFF_PERMISSIONS.CHECKOUTS_CREATE,
  STAFF_PERMISSIONS.CHECKOUTS_COUPON,
  STAFF_PERMISSIONS.CUSTOMERS_VIEW,
  STAFF_PERMISSIONS.CUSTOMERS_CONTACT_VIEW,
  STAFF_PERMISSIONS.CUSTOMERS_MANAGE,
  STAFF_PERMISSIONS.CUSTOMERS_NOTES_VIEW,
  STAFF_PERMISSIONS.CUSTOMERS_NOTES_MANAGE,
  STAFF_PERMISSIONS.SERVICES_VIEW,
  STAFF_PERMISSIONS.PACKAGES_SELL,
  STAFF_PERMISSIONS.PRODUCTS_VIEW,
  STAFF_PERMISSIONS.PRODUCTS_SELL,
  STAFF_PERMISSIONS.REPORTS_VIEW_OWN,
  STAFF_PERMISSIONS.COMMISSIONS_VIEW_OWN,
  STAFF_PERMISSIONS.STAFF_VIEW,
  STAFF_PERMISSIONS.SETTINGS_VIEW,
];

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

  // isActive SART. Isten cikarilip pasife alinan personelin kullanici hesabi
  // calismaya devam edebiliyor; filtre olmadan yetkileri de uzerinde kalirdi ve
  // ornegin appointments.manage.all verilmis eski bir personel baskasinin
  // randevusuna erisebilirdi. assertBusinessMember bu sarti tasiyor ama
  // resolveViewerScope birkac yerde tek basina cagriliyor.
  const staff = await prisma.staff.findFirst({
    where: { businessId, userId, isActive: true },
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

/**
 * ISLETME SAHIBININ KENDINE KOYAMAYACAGI KISITLAR.
 *
 * Sahip kendi yetkilerini kisabiliyor (kullanmadigi ekranlari kapatip paneli
 * sadelestirmek icin). Ama bu anahtarlari kapatabilseydi YETKI EKRANINA BIR
 * DAHA GIREMEZDI: listeyi goremez, yetki duzenleyemez, yani kendi kararini
 * geri alamazdi. Geri donusu yalnizca veritabanindan olurdu.
 *
 * Bu yuzden dordu sahipte DAIMA aciktir; arayuz de onlari kilitli gosterir.
 */
export const OWNER_ALWAYS_ALLOWED: StaffPermission[] = [
  STAFF_PERMISSIONS.STAFF_VIEW,
  STAFF_PERMISSIONS.STAFF_PERMISSIONS_VIEW,
  STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE,
  STAFF_PERMISSIONS.SETTINGS_VIEW,
];

/**
 * Isletme sahibi varsayilan olarak her seye erisir, ama KENDINI KISITLAYABILIR.
 *
 * Kural: sahibin kayitli listesi BOSSA hic kisit koymamis demektir ve her sey
 * aciktir. Bir liste kaydettiyse o liste gecerlidir — OWNER_ALWAYS_ALLOWED
 * haric, onlar her zaman acik kalir (bkz. yukarisi).
 *
 * Bos listeyi "hicbir sey yapamaz" diye yorumlamak yanlis olurdu: staff kaydi
 * hic olmayan sahipler de bos liste ile gelir ve panelden tamamen dislanirlardi.
 */
export function hasPermission(scope: ViewerScope, permission: StaffPermission): boolean {
  if (scope.isOwner) {
    if (scope.permissions.length === 0) return true;
    if (OWNER_ALWAYS_ALLOWED.includes(permission)) return true;
  }
  if (scope.permissions.includes(permission)) return true;
  // Genis yetki dar yetkiyi kapsar (bkz. IMPLIES).
  return scope.permissions.some((held) => IMPLIES[held]?.includes(permission) ?? false);
}

export function assertPermission(scope: ViewerScope, permission: StaffPermission): void {
  if (!hasPermission(scope, permission)) {
    const label = PERMISSION_LABELS[permission]?.label ?? 'bu işlem';
    throw new AppError(`"${label}" için yetkiniz yok`, 403, ErrorCodes.FORBIDDEN);
  }
}

/**
 * Yetki dagitirken YUKSELME DELIGINI kapatir.
 *
 * staff.permissions.manage yetkisi olan bir personel:
 *  - kendisinde OLMAYAN bir yetkiyi baskasina veremez,
 *  - kendi yetkisini duzenleyemez.
 * Aksi halde bu yetkiyi bir kez alan personel kendini sahip seviyesine cikarir.
 *
 * Isletme sahibi bu kisitlarin disindadir.
 */
export function assertCanGrant(
  scope: ViewerScope,
  hedefStaffId: string,
  mevcut: string[],
  yeni: StaffPermission[],
): void {
  if (scope.isOwner) {
    // Sahip kendini kisitlarken de yetki ekranina donus yolunu kapatamaz.
    // Bos liste "kisit yok" anlamina geldigi icin muaf.
    const kendini = !!scope.staffId && hedefStaffId === scope.staffId;
    if (kendini && yeni.length > 0) {
      const dusen = OWNER_ALWAYS_ALLOWED.find((izin) => !yeni.includes(izin));
      if (dusen) {
        const label = PERMISSION_LABELS[dusen]?.label ?? dusen;
        throw new AppError(
          `"${label}" yetkisini kendinizden kaldıramazsınız; kaldırırsanız yetki ekranına bir daha giremezsiniz`,
          400,
          ErrorCodes.BAD_REQUEST,
        );
      }
    }
    return;
  }

  if (scope.staffId && hedefStaffId === scope.staffId) {
    throw new AppError('Kendi yetkilerinizi düzenleyemezsiniz', 403, ErrorCodes.FORBIDDEN);
  }

  const eklenen = yeni.filter((permission) => !mevcut.includes(permission));
  const veremeyecegi = eklenen.find((permission) => !hasPermission(scope, permission));
  if (veremeyecegi) {
    const label = PERMISSION_LABELS[veremeyecegi]?.label ?? veremeyecegi;
    throw new AppError(
      `Kendinizde olmayan bir yetkiyi veremezsiniz: "${label}"`,
      403,
      ErrorCodes.FORBIDDEN,
    );
  }
}
