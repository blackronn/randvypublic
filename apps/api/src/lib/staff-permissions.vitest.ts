import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  hasPermission,
  isValidPermission,
  type ViewerScope,
} from './staff-permissions.js';

/**
 * Yetki sisteminin iki degismezi:
 *  1. Isletme sahibinin yetkisi KISITLANAMAZ.
 *  2. Izin verilmedikce personelin gorusu genislemez — bos dizi bugunku
 *     davranistir ve mevcut hicbir personelin erisimi degismez.
 */
function scope(over: Partial<ViewerScope> = {}): ViewerScope {
  return { isOwner: false, staffId: 'staff-1', permissions: [], ...over };
}

describe('hasPermission', () => {
  it('always allows the business owner', () => {
    const owner = scope({ isOwner: true, permissions: [] });
    for (const permission of ALL_PERMISSIONS) {
      expect(hasPermission(owner, permission)).toBe(true);
    }
  });

  it('denies a staff member with no permissions', () => {
    const staff = scope();
    for (const permission of ALL_PERMISSIONS) {
      expect(hasPermission(staff, permission)).toBe(false);
    }
  });

  it('allows exactly the granted permission and nothing more', () => {
    const staff = scope({ permissions: [STAFF_PERMISSIONS.CASH_REPORT_VIEW] });
    expect(hasPermission(staff, STAFF_PERMISSIONS.CASH_REPORT_VIEW)).toBe(true);
    expect(hasPermission(staff, STAFF_PERMISSIONS.EXPENSES_MANAGE)).toBe(false);
    expect(hasPermission(staff, STAFF_PERMISSIONS.COMMISSIONS_ALL)).toBe(false);
  });
});

describe('isValidPermission', () => {
  it('accepts every catalogued key', () => {
    for (const permission of ALL_PERMISSIONS) {
      expect(isValidPermission(permission)).toBe(true);
    }
  });

  it('rejects anything outside the catalogue', () => {
    // Gecersiz anahtarlar veritabaninda birikmemeli.
    expect(isValidPermission('admin.everything')).toBe(false);
    expect(isValidPermission('')).toBe(false);
  });
});

describe('permission catalogue', () => {
  it('has a Turkish label and description for every permission', () => {
    // Arayuz bu katalogdan besleniyor; etiketsiz bir izin ekranda bos gorunur.
    for (const permission of ALL_PERMISSIONS) {
      const entry = PERMISSION_LABELS[permission];
      expect(entry?.label?.length ?? 0).toBeGreaterThan(0);
      expect(entry?.description?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('has no duplicate keys', () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
  });
});
