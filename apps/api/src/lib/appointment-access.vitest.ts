import { describe, expect, it } from 'vitest';
import { appointmentManageKey, appointmentViewKey } from './appointment-access.js';
import { STAFF_PERMISSIONS, hasPermission, type ViewerScope } from './staff-permissions.js';

const OWN_STAFF = 'staff-1';
const OTHER_STAFF = 'staff-2';

function scope(over: Partial<ViewerScope> = {}): ViewerScope {
  return { isOwner: false, staffId: OWN_STAFF, permissions: [], ...over };
}

/**
 * Randevu yetkisi iki parcadir: hangi anahtarin sorulacagi (kendi randevusu mu,
 * baskasininki mi) ve o anahtarin kapsamda olup olmadigi. Burada birincisi
 * test ediliyor; ikincisi staff-permissions testlerinde.
 */
describe('randevu kapsam anahtari', () => {
  it('kendi randevusunda dar anahtari secer', () => {
    expect(appointmentViewKey(scope(), OWN_STAFF)).toBe(STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN);
    expect(appointmentManageKey(scope(), OWN_STAFF)).toBe(
      STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN,
    );
  });

  it('baskasinin randevusunda genis anahtari secer', () => {
    expect(appointmentViewKey(scope(), OTHER_STAFF)).toBe(STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL);
    expect(appointmentManageKey(scope(), OTHER_STAFF)).toBe(
      STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL,
    );
  });

  it('personel kaydi olmayan cagirana dar anahtar vermez', () => {
    // staffId null iken "kendi randevusu" diye bir sey yok; aksi halde
    // personel kaydi olmayan biri dar yetkiyle her randevuya erisirdi.
    const staffsiz = scope({ staffId: null });
    expect(appointmentManageKey(staffsiz, OWN_STAFF)).toBe(
      STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL,
    );
  });
});

describe('secilen anahtarin kapsamla birlesimi', () => {
  it('yalnizca kendi randevusunu yoneten personel baskasininkine dokunamaz', () => {
    const dar = scope({ permissions: [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN] });
    expect(hasPermission(dar, appointmentManageKey(dar, OWN_STAFF))).toBe(true);
    expect(hasPermission(dar, appointmentManageKey(dar, OTHER_STAFF))).toBe(false);
  });

  it('genis yetkili personel her iki randevuya da erisir', () => {
    // Genis yetki dar yetkiyi kapsadigi icin kendi randevusu ayrica
    // verilmek zorunda degil.
    const genis = scope({ permissions: [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL] });
    expect(hasPermission(genis, appointmentManageKey(genis, OWN_STAFF))).toBe(true);
    expect(hasPermission(genis, appointmentManageKey(genis, OTHER_STAFF))).toBe(true);
  });

  it('isletme sahibi her randevuya erisir', () => {
    const sahip = scope({ isOwner: true, staffId: null, permissions: [] });
    expect(hasPermission(sahip, appointmentManageKey(sahip, OTHER_STAFF))).toBe(true);
    expect(hasPermission(sahip, appointmentViewKey(sahip, OTHER_STAFF))).toBe(true);
  });
});
