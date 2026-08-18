import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SETUP_STEP_KEYS, buildSetupStatus, getBusinessSetupStatus } from './setup-status.js';

/**
 * "Isletmeni tamamla" kartinin degismezleri:
 *  1. Adimlar kullanicinin soyledigi SIRAYLA gelir: hizmet, personel, saat,
 *     fotograf. Arayuz ilk tamamlanmamis adimi vurguluyor; sira degisirse
 *     "simdi ne yapmaliyim" cevabi da degisir.
 *  2. Sahibin kendi personel kaydi PERSONEL SAYILMAZ. Isletme acilirken sahip
 *     otomatik bir kayit aliyor; o sayilsaydi "personel ekle" adimi daha
 *     kimse eklenmeden bitmis gorunurdu.
 *  3. Yalnizca count() — menu her acilista cagiriyor, liste cekilmez.
 */
const mockPrisma = vi.hoisted(() => ({
  service: { count: vi.fn(async (_args?: unknown) => 0) },
  staff: { count: vi.fn(async (_args?: unknown) => 0) },
  businessHour: { count: vi.fn(async (_args?: unknown) => 0) },
  businessImage: { count: vi.fn(async (_args?: unknown) => 0) },
}));

vi.mock('@appointly/database', () => ({ prisma: mockPrisma }));

const business = { id: 'business-1', ownerId: 'owner-1', coverUrl: null };

describe('buildSetupStatus', () => {
  it('adimlari kullanicinin sirasiyla verir: hizmet, personel, saat, fotograf', () => {
    expect(SETUP_STEP_KEYS).toEqual(['services', 'staff', 'hours', 'photos']);

    const status = buildSetupStatus({
      activeServices: 0,
      activeStaffExcludingOwner: 0,
      openDays: 0,
      galleryImages: 0,
      hasCover: false,
    });
    expect(status.steps.map((step) => step.key)).toEqual([...SETUP_STEP_KEYS]);
    expect(status.total).toBe(4);
  });

  it('bos isletmede hicbir adim tamamlanmamistir', () => {
    const status = buildSetupStatus({
      activeServices: 0,
      activeStaffExcludingOwner: 0,
      openDays: 0,
      galleryImages: 0,
      hasCover: false,
    });
    expect(status.completed).toBe(0);
    expect(status.allDone).toBe(false);
    expect(status.steps.every((step) => !step.done)).toBe(true);
  });

  it('kapak fotografi galeri bos olsa da fotograf adimini tamamlar', () => {
    const status = buildSetupStatus({
      activeServices: 1,
      activeStaffExcludingOwner: 0,
      openDays: 0,
      galleryImages: 0,
      hasCover: true,
    });
    expect(status.steps).toEqual([
      { key: 'services', done: true },
      { key: 'staff', done: false },
      { key: 'hours', done: false },
      { key: 'photos', done: true },
    ]);
    expect(status.completed).toBe(2);
    expect(status.allDone).toBe(false);
  });

  it('her adim doluysa allDone true olur', () => {
    const status = buildSetupStatus({
      activeServices: 3,
      activeStaffExcludingOwner: 1,
      openDays: 6,
      galleryImages: 2,
      hasCover: false,
    });
    expect(status.completed).toBe(4);
    expect(status.allDone).toBe(true);
  });
});

describe('getBusinessSetupStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sahibin kendi personel kaydini saymaz, hesapsiz personeli sayar', async () => {
    await getBusinessSetupStatus(business);

    expect(mockPrisma.staff.count).toHaveBeenCalledTimes(1);
    const where = (mockPrisma.staff.count.mock.calls[0]?.[0] as { where: Record<string, unknown> }).where;
    expect(where.businessId).toBe('business-1');
    // Isten cikarilan personel sayilmaz.
    expect(where.isActive).toBe(true);
    // Sahip haric; ama userId NULL olan (hesapsiz eklenen) personel dahil.
    expect(where.OR).toEqual([{ userId: null }, { userId: { not: 'owner-1' } }]);
  });

  it('yalnizca aktif hizmeti, acik gunu ve galeri fotografini sayar', async () => {
    await getBusinessSetupStatus(business);

    expect(mockPrisma.service.count).toHaveBeenCalledWith({
      where: { businessId: 'business-1', isActive: true },
    });
    // Tum gunler "kapali" kaydedildiyse calisma saati girilmis sayilmaz.
    expect(mockPrisma.businessHour.count).toHaveBeenCalledWith({
      where: { businessId: 'business-1', isClosed: false },
    });
    expect(mockPrisma.businessImage.count).toHaveBeenCalledWith({
      where: { businessId: 'business-1' },
    });
  });

  it('sayimlari adim durumuna cevirir', async () => {
    mockPrisma.service.count.mockResolvedValueOnce(2);
    mockPrisma.staff.count.mockResolvedValueOnce(0);
    mockPrisma.businessHour.count.mockResolvedValueOnce(5);
    mockPrisma.businessImage.count.mockResolvedValueOnce(0);

    const status = await getBusinessSetupStatus({ ...business, coverUrl: 'https://cdn/cover.jpg' });

    expect(status).toEqual({
      steps: [
        { key: 'services', done: true },
        { key: 'staff', done: false },
        { key: 'hours', done: true },
        { key: 'photos', done: true },
      ],
      completed: 3,
      total: 4,
      allDone: false,
    });
  });
});
