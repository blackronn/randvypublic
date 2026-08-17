import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  OWNER_ALWAYS_ALLOWED,
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  assertCanGrant,
  hasPermission,
  isValidPermission,
  type StaffPermission,
  type ViewerScope,
} from './staff-permissions.js';

/**
 * Yetki sisteminin degismezleri:
 *  1. Isletme sahibinin yetkisi KISITLANAMAZ.
 *  2. Genis yetki dar yetkiyi KAPSAR (.all -> .own).
 *  3. Kimse kendisinde olmayan bir yetkiyi dagitamaz.
 *  4. Mevcut personel yeni sistemde HICBIR SEY KAYBETMEZ (backfill).
 */
function scope(over: Partial<ViewerScope> = {}): ViewerScope {
  return { isOwner: false, staffId: 'staff-1', permissions: [], ...over };
}

describe('hasPermission', () => {
  it('allows the owner everything when they have set no restrictions', () => {
    // Bos liste = "kisit koymadim". Staff kaydi hic olmayan sahip de boyle
    // gelir; bunu "hicbir sey yapamaz" saymak sahibi panelden dislardi.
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
    expect(hasPermission(staff, STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL)).toBe(false);
  });
});

describe('genis yetki dar yetkiyi kapsar', () => {
  const ciftler: Array<[StaffPermission, StaffPermission]> = [
    [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL, STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN],
    [STAFF_PERMISSIONS.APPOINTMENTS_CREATE_ALL, STAFF_PERMISSIONS.APPOINTMENTS_CREATE_OWN],
    [STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL, STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN],
    [STAFF_PERMISSIONS.TIMEOFF_MANAGE_ALL, STAFF_PERMISSIONS.TIMEOFF_MANAGE_OWN],
    [STAFF_PERMISSIONS.CHECKOUTS_VIEW_ALL, STAFF_PERMISSIONS.CHECKOUTS_VIEW_OWN],
    [STAFF_PERMISSIONS.REPORTS_VIEW_ALL, STAFF_PERMISSIONS.REPORTS_VIEW_OWN],
    [STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL, STAFF_PERMISSIONS.COMMISSIONS_VIEW_OWN],
  ];

  it.each(ciftler)('%s yetkisi %s yetkisini kapsar', (genis, dar) => {
    // Kapsama olmasaydi "tum randevulari gorur" diyen personel kendi
    // randevusunu goremezdi; her cagri yerinde iki kontrol gerekirdi.
    expect(hasPermission(scope({ permissions: [genis] }), dar)).toBe(true);
  });

  it('dar yetki genisi KAPSAMAZ', () => {
    for (const [genis, dar] of ciftler) {
      expect(hasPermission(scope({ permissions: [dar] }), genis)).toBe(false);
    }
  });
});

describe('assertCanGrant — yetki yukselme deligi', () => {
  it('lets the owner grant anything', () => {
    expect(() =>
      assertCanGrant(scope({ isOwner: true }), 'staff-2', [], [...ALL_PERMISSIONS]),
    ).not.toThrow();
  });

  it('refuses to grant a permission the granter does not hold', () => {
    const granter = scope({ permissions: [STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE] });
    expect(() =>
      assertCanGrant(granter, 'staff-2', [], [STAFF_PERMISSIONS.CASH_REPORT_VIEW]),
    ).toThrow(/Kendinizde olmayan/);
  });

  it('allows granting a permission the granter does hold', () => {
    const granter = scope({
      permissions: [
        STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE,
        STAFF_PERMISSIONS.CUSTOMERS_VIEW,
      ],
    });
    expect(() =>
      assertCanGrant(granter, 'staff-2', [], [STAFF_PERMISSIONS.CUSTOMERS_VIEW]),
    ).not.toThrow();
  });

  it('refuses self-editing', () => {
    // Kendi yetkisini duzenleyebilseydi bu yetkiyi alan herkes sahip olurdu.
    const granter = scope({
      staffId: 'staff-9',
      permissions: [STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE],
    });
    expect(() => assertCanGrant(granter, 'staff-9', [], [])).toThrow(/Kendi yetkilerinizi/);
  });

  it('allows REMOVING a permission the granter does not hold', () => {
    // Daraltmak tehlikeli degil; yalnizca genisletmek kontrol ister.
    const granter = scope({ permissions: [STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE] });
    expect(() =>
      assertCanGrant(granter, 'staff-2', [STAFF_PERMISSIONS.CASH_REPORT_VIEW], []),
    ).not.toThrow();
  });
});


describe('isletme sahibi kendini kisitlayabilir', () => {
  it('honours the owner own restriction list', () => {
    // Sahip kullanmadigi ekranlari kapatabilmeli: "baskasinin takvimini
    // yonetmek istemiyorum" gecerli bir istek.
    const owner = scope({
      isOwner: true,
      permissions: [
        ...OWNER_ALWAYS_ALLOWED,
        STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN,
      ],
    });
    expect(hasPermission(owner, STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN)).toBe(true);
    expect(hasPermission(owner, STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL)).toBe(false);
    expect(hasPermission(owner, STAFF_PERMISSIONS.CASH_REPORT_VIEW)).toBe(false);
  });

  it('keeps the way back open no matter what the owner saved', () => {
    // Yetki ekranina donus yolu kapanirsa karar geri alinamaz hale gelir.
    const owner = scope({
      isOwner: true,
      permissions: [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN],
    });
    for (const izin of OWNER_ALWAYS_ALLOWED) {
      expect(hasPermission(owner, izin)).toBe(true);
    }
  });

  it('refuses to save a self-restriction that removes the way back', () => {
    const owner = scope({ isOwner: true, staffId: 'sahip-1' });
    expect(() =>
      assertCanGrant(owner, 'sahip-1', [], [STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN]),
    ).toThrow(/kaldıramazsınız/);
  });

  it('accepts a self-restriction that keeps the way back', () => {
    const owner = scope({ isOwner: true, staffId: 'sahip-1' });
    expect(() =>
      assertCanGrant(owner, 'sahip-1', [], [
        ...OWNER_ALWAYS_ALLOWED,
        STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN,
      ]),
    ).not.toThrow();
  });

  it('treats clearing everything as removing the restriction', () => {
    // Bos liste = kisit yok; bu yolla sahip her zaman tam yetkiye doner.
    const owner = scope({ isOwner: true, staffId: 'sahip-1' });
    expect(() => assertCanGrant(owner, 'sahip-1', [], [])).not.toThrow();
    expect(hasPermission(scope({ isOwner: true, permissions: [] }),
      STAFF_PERMISSIONS.CASH_REPORT_VIEW)).toBe(true);
  });

  it('still lets the owner restrict OTHER staff freely', () => {
    const owner = scope({ isOwner: true, staffId: 'sahip-1' });
    expect(() => assertCanGrant(owner, 'personel-2', [], [])).not.toThrow();
  });
});

describe('isValidPermission', () => {
  it('accepts every catalogued key', () => {
    for (const permission of ALL_PERMISSIONS) {
      expect(isValidPermission(permission)).toBe(true);
    }
  });

  it('rejects anything outside the catalogue', () => {
    expect(isValidPermission('admin.everything')).toBe(false);
    expect(isValidPermission('')).toBe(false);
    // Faz 8'de var olan ama artik bolunmus eski anahtarlar da gecersiz.
    expect(isValidPermission('appointments.all')).toBe(false);
    expect(isValidPermission('checkouts.all')).toBe(false);
  });
});

describe('permission catalogue', () => {
  it('has a Turkish label, description and group for every permission', () => {
    for (const permission of ALL_PERMISSIONS) {
      const entry = PERMISSION_LABELS[permission];
      expect(entry?.label?.length ?? 0).toBeGreaterThan(0);
      expect(entry?.description?.length ?? 0).toBeGreaterThan(0);
      expect(entry?.group?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('has no duplicate keys', () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
  });

  it('keeps the default set inside the catalogue', () => {
    for (const permission of DEFAULT_STAFF_PERMISSIONS) {
      expect(isValidPermission(permission)).toBe(true);
    }
  });

  it('gives a new staff member no money or settings power by default', () => {
    // Yeni personel kasa, prim orani, hizmet fiyati ve ayar yetkisiyle
    // baslamamali; bunlar isletme sahibinin bilincli kararidir.
    const yasakli = [
      STAFF_PERMISSIONS.CASH_REPORT_VIEW,
      STAFF_PERMISSIONS.COMMISSIONS_RULES_VIEW,
      STAFF_PERMISSIONS.COMMISSIONS_VIEW_ALL,
      STAFF_PERMISSIONS.SERVICES_MANAGE,
      STAFF_PERMISSIONS.SETTINGS_MANAGE,
      STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE,
      STAFF_PERMISSIONS.EXPENSES_VIEW,
      STAFF_PERMISSIONS.PRODUCTS_REPORT,
    ];
    for (const permission of yasakli) {
      expect(DEFAULT_STAFF_PERMISSIONS).not.toContain(permission);
    }
  });
});

/**
 * BACKFILL — mevcut personel hicbir sey kaybetmemeli.
 *
 * Migration'i metin olarak okuyup katalogla karsilastiriyoruz. Veritabani
 * gerektirmez ve migration ile katalogun birbirinden kaymasini yakalar:
 * gecersiz bir anahtar yazilirsa `isValidPermission` filtresi onu sessizce
 * duserdi ve personel o yetkiyi hic almamis olurdu.
 */
function readBackfill(): string {
  const relative = join(
    'packages', 'database', 'prisma', 'migrations',
    '20260821000000_backfill_staff_permissions', 'migration.sql',
  );
  let dir = process.cwd();
  for (;;) {
    const candidate = join(dir, relative);
    if (existsSync(candidate)) return readFileSync(candidate, 'utf8');
    const parent = dirname(dir);
    if (parent === dir) throw new Error('backfill migration bulunamadi');
    dir = parent;
  }
}

describe('backfill migration', () => {
  const sql = readBackfill();
  const granted = [...sql.matchAll(/^\s*'([a-z_.]+)',?$/gm)].map((m) => m[1]!);

  it('only grants keys that exist in the catalogue', () => {
    const gecersiz = granted.filter((key) => !isValidPermission(key));
    expect(gecersiz).toEqual([]);
  });

  it('grants a meaningful set', () => {
    expect(granted.length).toBeGreaterThan(25);
  });

  it('does NOT widen access to money screens', () => {
    // Bu anahtarlar bugun izne bagli ve hicbir personelde yok; doldurmak
    // mevcut davranisi GENISLETIRDI.
    for (const key of ['cash_report.view', 'cash_report.history', 'expenses.view', 'commissions.view.all']) {
      expect(granted).not.toContain(key);
    }
  });

  it('does NOT widen access to owner-only screens', () => {
    for (const key of [
      'appointments.view.all', 'appointments.manage.all', 'checkouts.view.all',
      'reports.view.all', 'services.manage', 'sections.manage', 'coupons.manage',
      'staff.manage', 'staff.permissions.manage', 'settings.manage', 'hours.manage',
      'commissions.rules.view', 'commissions.rules.manage', 'commissions.payout',
      'customers.block', 'customers.delete', 'products.manage', 'products.stock',
    ]) {
      expect(granted).not.toContain(key);
    }
  });

  it('only fills rows that are still empty', () => {
    // Ikinci kez calisirsa sahibin daraltmalarini geri acmasin.
    expect(sql).toMatch(/WHERE "permissions" = ARRAY\[\]::TEXT\[\]/);
  });
});

/**
 * YENI KAYIT OLAN ISLETME SAHIBI TAM YETKIYLE GELIR.
 *
 * Zincir su: sahibin personel kaydi `permissions` YAZILMADAN acilir ->
 * Prisma `@default([])` -> bos liste -> hasPermission(isOwner, bos) = her sey.
 *
 * Kirilgan halka ortadaki: biri "tutarli olsun" diye sahibin olusturma
 * yoluna DEFAULT_STAFF_PERMISSIONS eklerse liste dolar ve yeni kural geregi
 * sahip O LISTEYLE SINIRLANIR — kasa raporunu, prim oranlarini ve hizmet
 * duzenlemeyi ilk gunden kaybeder. Hicbir mevcut test bunu yakalamaz,
 * cunku hata "yanlis deger" degil "fazladan deger".
 *
 * Bu yuzden olusturma yollarinin kaynagi metin olarak denetleniyor.
 */
function readSource(relative: string): string {
  let dir = process.cwd();
  for (;;) {
    const candidate = join(dir, relative);
    if (existsSync(candidate)) return readFileSync(candidate, 'utf8');
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`bulunamadi: ${relative}`);
    dir = parent;
  }
}

/** `tx.staff.create({ data: { ... } })` bloklarinin govdesini cikarir. */
function staffCreateBlocks(source: string): string[] {
  const bloklar: string[] = [];
  const isaret = /(?:tx|prisma)\.staff\.create\(\{/g;
  for (const eslesme of source.matchAll(isaret)) {
    let derinlik = 0;
    let i = eslesme.index! + eslesme[0].length - 1;
    const bas = i;
    for (; i < source.length; i += 1) {
      if (source[i] === '{') derinlik += 1;
      else if (source[i] === '}') {
        derinlik -= 1;
        if (derinlik === 0) break;
      }
    }
    bloklar.push(source.slice(bas, i + 1));
  }
  return bloklar;
}

describe('yeni isletme sahibi tam yetkiyle acilir', () => {
  const sahipYollari = [
    'apps/api/src/modules/businesses/businesses.service.ts',
    'apps/api/src/modules/admin/admin.service.ts',
  ];

  it.each(sahipYollari)('%s sahibin kaydina permissions YAZMAZ', (yol) => {
    const bloklar = staffCreateBlocks(readSource(yol));
    expect(bloklar.length).toBeGreaterThan(0);
    for (const blok of bloklar) {
      expect(blok).not.toMatch(/permissions\s*:/);
    }
  });

  it('bos listeli sahip katalogdaki her yetkiye sahiptir', () => {
    const yeniSahip = scope({ isOwner: true, permissions: [] });
    for (const permission of ALL_PERMISSIONS) {
      expect(hasPermission(yeniSahip, permission)).toBe(true);
    }
  });

  it('personel olusturma yolu ise varsayilani YAZAR', () => {
    // Personel icin durum tam tersi: bos liste "hicbir sey yapamaz" demek,
    // o yuzden orada varsayilan set yazilmak ZORUNDA.
    const blok = staffCreateBlocks(
      readSource('apps/api/src/modules/staff/staff.service.ts'),
    ).join('\n');
    expect(blok).toMatch(/DEFAULT_STAFF_PERMISSIONS/);
  });
});
