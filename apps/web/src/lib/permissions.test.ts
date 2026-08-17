import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, PERMISSIONS, groupCheckState, permissionSetHas } from './permissions';

describe('permissionSetHas', () => {
  it('elde tutulan anahtari dogrudan bulur', () => {
    const held = new Set<string>([PERMISSIONS.CUSTOMERS_VIEW]);
    expect(permissionSetHas(held, PERMISSIONS.CUSTOMERS_VIEW)).toBe(true);
    expect(permissionSetHas(held, PERMISSIONS.CUSTOMERS_MANAGE)).toBe(false);
  });

  it('genis yetki dar yetkiyi kapsar', () => {
    // Sunucudaki hasPermission ile ayni davranmali; aksi halde tum takvimi
    // gorebilen personelin Takvim sekmesi arayuzde gizlenirdi.
    const held = new Set<string>([PERMISSIONS.APPOINTMENTS_VIEW_ALL]);
    expect(permissionSetHas(held, PERMISSIONS.APPOINTMENTS_VIEW_OWN)).toBe(true);
  });

  it('dar yetki genis yetkiyi KAPSAMAZ', () => {
    const held = new Set<string>([PERMISSIONS.CHECKOUTS_VIEW_OWN]);
    expect(permissionSetHas(held, PERMISSIONS.CHECKOUTS_VIEW_ALL)).toBe(false);
  });

  it('bos kumede hicbir sey gecmez', () => {
    const held = new Set<string>();
    for (const key of ALL_PERMISSIONS) expect(permissionSetHas(held, key)).toBe(false);
  });
});

describe('groupCheckState', () => {
  const keys = ['a', 'b', 'c'];

  it('hicbiri secili degilse none', () => {
    expect(groupCheckState(keys, new Set())).toBe('none');
  });

  it('bir kismi seciliyse some', () => {
    expect(groupCheckState(keys, new Set(['a']))).toBe('some');
  });

  it('tamami seciliyse all', () => {
    expect(groupCheckState(keys, new Set(['a', 'b', 'c']))).toBe('all');
  });

  it('grup bossa none', () => {
    expect(groupCheckState([], new Set(['a']))).toBe('none');
  });
});
