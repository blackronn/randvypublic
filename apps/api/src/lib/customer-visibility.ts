import { STAFF_PERMISSIONS, hasPermission, type ViewerScope } from './staff-permissions.js';

/**
 * MUSTERI GIZLILIGI: GORULEMEYEN ALAN YANITA HIC KONMAZ.
 *
 * Maskeleme ISTEMCIDE YAPILMAZ. Telefon tarayiciya gidip CSS ile gizlenirse
 * gizlenmis olmaz; ag sekmesi, mobil proxy ya da eski bir istemci surumu onu
 * oldugu gibi okur. Kirpma daima sunucuda, yaniti kurarken yapilir.
 *
 * ALAN NULL'A CEVRILMEZ, ANAHTAR HIC KONMAZ (undefined). Arayuz "telefonu
 * yok" ile "telefonu goremiyorsun" ayrimini ancak anahtarin yoklugundan
 * anlayabilir; null ikisini ayni gosterir ve "numara girilmemis" gibi yanlis
 * bir bos alan cizdirir.
 *
 * Musteri iletisim bilgisi donduren HER yanit bu dosyayi kullanir: musteri
 * listesi, musteri karti, adisyon listesi ve detayi, borc listesi, bekleme
 * listesi.
 */

type WithContact = { phone?: unknown; email?: unknown };
type WithNotes = { notes?: unknown };

/** customers.contact.view — telefon ve e-posta gorulebilir mi? */
export function canViewCustomerContact(scope: ViewerScope): boolean {
  return hasPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_CONTACT_VIEW);
}

/** customers.notes.view — musteri karti notu okunabilir mi? */
export function canViewCustomerNotes(scope: ViewerScope): boolean {
  return hasPermission(scope, STAFF_PERMISSIONS.CUSTOMERS_NOTES_VIEW);
}

export function stripCustomerContact<T extends WithContact>(row: T): Omit<T, 'phone' | 'email'>;
export function stripCustomerContact<T extends WithContact>(
  row: T | null,
): Omit<T, 'phone' | 'email'> | null;
export function stripCustomerContact<T extends WithContact>(
  row: T | null | undefined,
): Omit<T, 'phone' | 'email'> | null | undefined {
  if (!row) return row;
  const { phone: _phone, email: _email, ...rest } = row;
  return rest;
}

export function stripCustomerNotes<T extends WithNotes>(row: T): Omit<T, 'notes'>;
export function stripCustomerNotes<T extends WithNotes>(row: T | null): Omit<T, 'notes'> | null;
export function stripCustomerNotes<T extends WithNotes>(
  row: T | null | undefined,
): Omit<T, 'notes'> | null | undefined {
  if (!row) return row;
  const { notes: _notes, ...rest } = row;
  return rest;
}

/**
 * Iletisim alanlarini yalnizca yetki yoksa kaldirir.
 *
 * Cagri yerinde "yetkisi varsa aynen, yoksa kirp" ucluleri yazilmasin diye
 * burada tek yerde duruyor; biri unutulursa telefon sizar.
 */
export function customerContactFor<T extends WithContact>(
  row: T,
  canSeeContact: boolean,
): T | Omit<T, 'phone' | 'email'>;
export function customerContactFor<T extends WithContact>(
  row: T | null,
  canSeeContact: boolean,
): T | Omit<T, 'phone' | 'email'> | null;
export function customerContactFor<T extends WithContact>(
  row: T | null | undefined,
  canSeeContact: boolean,
): T | Omit<T, 'phone' | 'email'> | null | undefined {
  if (!row || canSeeContact) return row;
  return stripCustomerContact(row);
}

/**
 * Musteri defteri kaydini cagiranin yetkisine gore kirpar: iletisim bilgisi
 * ve not ayri anahtarlara bagli, ikisi birlikte degerlendirilir.
 */
export function visibleCustomer<T extends WithContact & WithNotes>(row: T, scope: ViewerScope) {
  const withoutContact = canViewCustomerContact(scope) ? row : stripCustomerContact(row);
  return canViewCustomerNotes(scope) ? withoutContact : stripCustomerNotes(withoutContact);
}
