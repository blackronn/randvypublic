import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * YETKI EKRANININ KAYDETME KAPISI
 *
 * Yasanan hata: isletme sahibi kendinden "personel yonetir"i (staff.manage)
 * kapatti ve yetki ekranini bir daha kaydedemedi — bos ekranda kaldi. Kilit
 * listesi (OWNER_ALWAYS_ALLOWED) yetki ekranina donus yolunu koruyordu ama
 * yolun kendisi, yani PUT /staff/:id, staff.manage istiyordu. Kilit bir
 * varsayima dayaniyordu; hicbir test "bu dort yetkiyle gercekten
 * kaydedebilir misin" diye sormuyordu.
 *
 * Bu dosya tam olarak onu soruyor.
 */

const db = vi.hoisted(() => ({
  business: { findUnique: vi.fn() },
  staff: { findFirst: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
  staffService: { deleteMany: vi.fn(), createMany: vi.fn() },
  staffWorkHour: { findMany: vi.fn(), deleteMany: vi.fn() },
  service: { findMany: vi.fn() },
  section: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('@appointly/database', () => ({ prisma: db }));
vi.mock('../../lib/business-audit.js', () => ({
  recordBusinessChange: vi.fn(async () => undefined),
  resolveAuditActor: vi.fn(() => ({ userId: 'user-sahip' })),
  hoursSnapshot: vi.fn((hours: unknown) => hours),
  staffSnapshot: vi.fn((staff: unknown) => staff),
}));
vi.mock('../../lib/business-access.js', () => ({
  assertBusinessMember: vi.fn(async () => undefined),
  assertBusinessOwnerOrAdmin: vi.fn(async () => undefined),
}));

import {
  OWNER_ALWAYS_ALLOWED,
  STAFF_PERMISSIONS,
} from '../../lib/staff-permissions.js';
import { staffService } from './staff.service.js';

const BIZ = 'biz-1';
const OWNER_USER = 'user-sahip';
const OWNER_STAFF = 'staff-sahip';

function sahipKaydi(permissions: string[]) {
  db.business.findUnique.mockResolvedValue({ ownerId: OWNER_USER });
  // resolveViewerScope ve update icindeki findFirst ayni mock'tan besleniyor.
  db.staff.findFirst.mockResolvedValue({
    id: OWNER_STAFF,
    businessId: BIZ,
    userId: OWNER_USER,
    permissions,
    isActive: true,
  });
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.staff.update.mockResolvedValue({ id: OWNER_STAFF });
  db.staff.findUniqueOrThrow.mockResolvedValue({
    id: OWNER_STAFF, firstName: 'Sahip', lastName: 'Kisi', permissions, staffServices: [],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isletme sahibi yetki ekranini her zaman kaydedebilir', () => {
  it('saves permissions when the owner holds ONLY the locked keys', async () => {
    // Sahip "personel yonetir" dahil her seyi kapatti, geriye yalnizca kilitli
    // dortlu kaldi. Bu, kilidin var olma sebebi olan durum: buradan geri
    // donebilmeli.
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);

    await expect(
      staffService.update(BIZ, OWNER_STAFF, OWNER_USER, 'BUSINESS_OWNER', {
        permissions: [],
      }),
    ).resolves.toBeDefined();

    expect(db.staff.update).toHaveBeenCalledTimes(1);
  });

  it('does NOT require staff.manage for a permissions-only update', async () => {
    // Personel de ayni yoldan geciyor: yalnizca yetki dagitma yetkisi olan
    // resepsiyonist "personel yonetir" olmadan da yetki kaydedebilmeli.
    db.business.findUnique.mockResolvedValue({ ownerId: 'baska-biri' });
    db.staff.findFirst.mockResolvedValue({
      id: 'staff-resepsiyon',
      businessId: BIZ,
      userId: 'user-resepsiyon',
      permissions: [
        STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE,
        STAFF_PERMISSIONS.CUSTOMERS_VIEW,
      ],
      isActive: true,
    });
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
    db.staff.update.mockResolvedValue({ id: 'staff-hedef' });
    db.staff.findUniqueOrThrow.mockResolvedValue({
      id: 'staff-hedef', firstName: 'Hedef', lastName: 'Kisi', permissions: [], staffServices: [],
    });

    await expect(
      staffService.update(BIZ, 'staff-hedef', 'user-resepsiyon', 'STAFF', {
        permissions: [STAFF_PERMISSIONS.CUSTOMERS_VIEW],
      }),
    ).resolves.toBeDefined();
  });

  it('still requires staff.manage when record fields are being edited', async () => {
    // Kapiyi yalnizca yetki icin actik; ad/bolum/aktiflik hala staff.manage ister.
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);

    await expect(
      staffService.update(BIZ, OWNER_STAFF, OWNER_USER, 'BUSINESS_OWNER', {
        firstName: 'Yeni Ad',
      }),
    ).rejects.toThrow(/Personel yönetir/);
  });

  it('allows staff to update their own slotIntervalMinutes without staff.manage', async () => {
    db.business.findUnique.mockResolvedValue({ ownerId: 'baska-biri' });
    db.staff.findFirst.mockResolvedValue({
      id: 'staff-1',
      businessId: BIZ,
      userId: 'user-1',
      permissions: [],
      isActive: true,
    });
    db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
    db.staff.update.mockResolvedValue({ id: 'staff-1', slotIntervalMinutes: 30 });
    db.staff.findUniqueOrThrow.mockResolvedValue({
      id: 'staff-1', firstName: 'Ahmet', lastName: 'Yilmaz', permissions: [], staffServices: [], slotIntervalMinutes: 30,
    });

    await expect(
      staffService.update(BIZ, 'staff-1', 'user-1', 'STAFF', {
        slotIntervalMinutes: 30,
      }),
    ).resolves.toBeDefined();

    expect(db.staff.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'staff-1' },
        data: expect.objectContaining({ slotIntervalMinutes: 30 }),
      }),
    );
  });

  it('rejects staff changing another person\'s slotIntervalMinutes', async () => {
    db.business.findUnique.mockResolvedValue({ ownerId: 'baska-biri' });
    db.staff.findFirst.mockResolvedValue({
      id: 'staff-1',
      businessId: BIZ,
      userId: 'user-1',
      permissions: [],
      isActive: true,
    });

    await expect(
      staffService.update(BIZ, 'staff-2', 'user-1', 'STAFF', {
        slotIntervalMinutes: 30,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('every locked key is enough to reach the permissions screen end-to-end', () => {
    // Kilit listesi ile kaydetme kapisinin gerektirdikleri BIRBIRINI TUTMALI.
    // Kapi artik yalnizca STAFF_PERMISSIONS_MANAGE istiyor; o da kilitte.
    expect(OWNER_ALWAYS_ALLOWED).toContain(STAFF_PERMISSIONS.STAFF_PERMISSIONS_MANAGE);
    expect(OWNER_ALWAYS_ALLOWED).toContain(STAFF_PERMISSIONS.STAFF_PERMISSIONS_VIEW);
    expect(OWNER_ALWAYS_ALLOWED).toContain(STAFF_PERMISSIONS.STAFF_VIEW);
  });

  it('rejects owner changing another person\'s appointment-start interval', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED, STAFF_PERMISSIONS.STAFF_MANAGE]);
    await expect(staffService.update(BIZ, 'staff-ismail', OWNER_USER, 'BUSINESS_OWNER', {
      slotIntervalMinutes: 40,
    })).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects owner changing another person\'s working hours', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED, STAFF_PERMISSIONS.STAFF_HOURS_MANAGE]);
    await expect(staffService.updateStaffHours(BIZ, 'staff-ismail', OWNER_USER, 'BUSINESS_OWNER', [])).rejects.toMatchObject({ statusCode: 403 });
  });

  it('allows owner to reset only their own working hours to business inheritance', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);
    db.staffWorkHour.findMany.mockResolvedValue([{ staffId: OWNER_STAFF, dayOfWeek: 1, openTime: '09:00', closeTime: '18:00', isClosed: false }]);
    db.staffWorkHour.deleteMany.mockResolvedValue({ count: 1 });
    await expect(staffService.resetStaffHours(BIZ, OWNER_STAFF, OWNER_USER, 'BUSINESS_OWNER')).resolves.toEqual([]);
    expect(db.staffWorkHour.deleteMany).toHaveBeenCalledWith({ where: { staffId: OWNER_STAFF } });
  });

  it('preserves platform admin ability to maintain staff hours', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);
    db.$transaction.mockResolvedValue([]);
    db.staffWorkHour.findMany.mockResolvedValue([]);
    await expect(staffService.updateStaffHours(BIZ, 'staff-ismail', OWNER_USER, 'ADMIN', [])).resolves.toEqual([]);
  });
});

describe('kazanc gosterimi kisisel tercihtir', () => {
  it('lets a person turn off their own earnings without staff.manage', async () => {
    // Sahip "personel yonetir"i kapatmis olsa bile kendi tercihini degistirebilmeli.
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);
    expect(OWNER_ALWAYS_ALLOWED).not.toContain(STAFF_PERMISSIONS.STAFF_MANAGE);

    await expect(
      staffService.update(BIZ, OWNER_STAFF, OWNER_USER, 'BUSINESS_OWNER', { showEarnings: false }),
    ).resolves.toBeDefined();
    expect(db.staff.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: OWNER_STAFF }, data: expect.objectContaining({ showEarnings: false }) }),
    );
  });

  it('rejects changing someone else\'s earnings visibility, even for the owner', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED, STAFF_PERMISSIONS.STAFF_MANAGE]);
    await expect(
      staffService.update(BIZ, 'staff-ismail', OWNER_USER, 'BUSINESS_OWNER', { showEarnings: false }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(db.staff.update).not.toHaveBeenCalled();
  });

  it('still requires staff.manage when the self-update carries other fields', async () => {
    sahipKaydi([...OWNER_ALWAYS_ALLOWED]);
    await expect(
      staffService.update(BIZ, OWNER_STAFF, OWNER_USER, 'BUSINESS_OWNER', {
        showEarnings: false,
        firstName: 'Yeni',
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});
