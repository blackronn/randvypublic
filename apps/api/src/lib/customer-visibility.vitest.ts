import { describe, expect, it } from 'vitest';
import { STAFF_PERMISSIONS, type ViewerScope } from './staff-permissions.js';
import {
  canViewCustomerContact,
  canViewCustomerNotes,
  customerContactFor,
  stripCustomerContact,
  stripCustomerNotes,
  visibleCustomer,
} from './customer-visibility.js';

/**
 * MUSTERI GIZLILIGININ DEGISMEZI: gorulemeyen alan yanitta HIC OLMAMALI.
 *
 * Testler "null mu" degil "anahtar var mi" diye soruyor. Alan null'a
 * cevrilseydi arayuz "numarasi yok" gosterir, gizlilik de sizinti da fark
 * edilmezdi; toBeNull yerine bilincli olarak `in` kullaniliyor.
 */
function scope(over: Partial<ViewerScope> = {}): ViewerScope {
  return { isOwner: false, staffId: 'staff-1', permissions: [], ...over };
}

const musteri = {
  id: 'c-1',
  firstName: 'Ayşe',
  lastName: 'Yılmaz',
  phone: '+905321112233',
  email: 'ayse@example.com',
  notes: 'Boyada alerjisi var',
};

describe('stripCustomerContact', () => {
  it('anahtari null yapmaz, tamamen kaldirir', () => {
    const kirpilmis = stripCustomerContact(musteri);
    expect('phone' in kirpilmis).toBe(false);
    expect('email' in kirpilmis).toBe(false);
    expect(kirpilmis.firstName).toBe('Ayşe');
  });

  it('kaynak nesneyi degistirmez', () => {
    stripCustomerContact(musteri);
    expect(musteri.phone).toBe('+905321112233');
  });

  it('null kaydi oldugu gibi birakir', () => {
    expect(stripCustomerContact(null)).toBeNull();
  });
});

describe('stripCustomerNotes', () => {
  it('not alanini kaldirir', () => {
    const kirpilmis = stripCustomerNotes(musteri);
    expect('notes' in kirpilmis).toBe(false);
    expect(kirpilmis.phone).toBe('+905321112233');
  });
});

describe('customerContactFor', () => {
  it('yetki varsa kaydi aynen birakir', () => {
    expect(customerContactFor(musteri, true)).toBe(musteri);
  });

  it('yetki yoksa iletisim alanlarini dusurur', () => {
    const kirpilmis = customerContactFor(musteri, false);
    expect('phone' in kirpilmis).toBe(false);
  });
});

describe('visibleCustomer', () => {
  it('yetkisiz personelden telefonu da notu da gizler', () => {
    const gorunen = visibleCustomer(musteri, scope({ permissions: [STAFF_PERMISSIONS.CUSTOMERS_VIEW] }));
    expect('phone' in gorunen).toBe(false);
    expect('email' in gorunen).toBe(false);
    expect('notes' in gorunen).toBe(false);
    // Kimlik bilgisi kalir: defter yine kullanilabilir olmali.
    expect(gorunen.firstName).toBe('Ayşe');
  });

  it('yalnizca iletisim yetkisi olana telefonu verir, notu vermez', () => {
    const gorunen = visibleCustomer(
      musteri,
      scope({ permissions: [STAFF_PERMISSIONS.CUSTOMERS_CONTACT_VIEW] }),
    );
    expect((gorunen as typeof musteri).phone).toBe('+905321112233');
    expect('notes' in gorunen).toBe(false);
  });

  it('isletme sahibine her seyi verir', () => {
    const gorunen = visibleCustomer(musteri, scope({ isOwner: true }));
    expect(gorunen).toEqual(musteri);
  });
});

describe('yetki sorulari', () => {
  it('sahip her zaman gorur', () => {
    expect(canViewCustomerContact(scope({ isOwner: true }))).toBe(true);
    expect(canViewCustomerNotes(scope({ isOwner: true }))).toBe(true);
  });

  it('musteri defterini gormek telefonu gormeye yetmez', () => {
    const defterci = scope({ permissions: [STAFF_PERMISSIONS.CUSTOMERS_VIEW] });
    expect(canViewCustomerContact(defterci)).toBe(false);
    expect(canViewCustomerNotes(defterci)).toBe(false);
  });

  it('not yazma yetkisi tek basina notu okutmaz', () => {
    // Ayri anahtarlar: yazan herkes okuyabilir varsayimi yapilmaz.
    expect(canViewCustomerNotes(scope({ permissions: [STAFF_PERMISSIONS.CUSTOMERS_NOTES_MANAGE] })))
      .toBe(false);
  });
});
