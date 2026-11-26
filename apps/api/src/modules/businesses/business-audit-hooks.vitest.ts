import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * DENETIM KANCALARI — updateHours ve servicesService.update
 *
 * Kanca servis fonksiyonunun sonunda calisir; burada sabitlenenler:
 *  - updateHours: once/sonra 7 gunun tamami 'hours.update' kaydina yazilir,
 *  - service.update: yalnizca degisen alan (price) before/after'a girer,
 *  - denetim yazimi patlasa da ana islem basarili doner.
 */

const db = vi.hoisted(() => ({
  business: { findUnique: vi.fn() },
  staff: { findFirst: vi.fn() },
  businessHour: { findMany: vi.fn(), upsert: vi.fn() },
  service: { findFirst: vi.fn(), update: vi.fn() },
  businessAuditLog: { create: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
}));
vi.mock('@appointly/database', () => ({ prisma: db }));

import { businessesService } from './businesses.service.js';
import { servicesService } from '../services/services.service.js';

const BIZ = 'biz-1';
const OWNER = 'user-sahip';

const day = (d: number, open: string, close: string, isClosed = false) => ({
  id: `h-${d}`, businessId: BIZ, dayOfWeek: d, openTime: open, closeTime: close, isClosed,
});
const WEEK_OLD = [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, '09:00', '18:00', d === 0));
const WEEK_NEW = [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, '10:00', '19:00', d === 0));

beforeEach(() => {
  vi.clearAllMocks();
  db.business.findUnique.mockResolvedValue({ id: BIZ, ownerId: OWNER, isActive: true });
  db.staff.findFirst.mockResolvedValue(null);
  db.businessAuditLog.create.mockResolvedValue({ id: 'log' });
  db.businessHour.upsert.mockImplementation(async (args: { create: unknown }) => args.create);
  db.businessHour.findMany
    .mockResolvedValueOnce(WEEK_OLD)
    .mockResolvedValueOnce(WEEK_NEW);
});

describe('updateHours audit hook', () => {
  const input = WEEK_NEW.map((h) => ({
    dayOfWeek: h.dayOfWeek, openTime: h.openTime, closeTime: h.closeTime, isClosed: h.isClosed,
  }));

  it('records hours.update with full 7-day before/after tables as OWNER', async () => {
    const result = await businessesService.updateHours(BIZ, OWNER, 'BUSINESS_OWNER', input);
    expect(result).toEqual(WEEK_NEW);

    expect(db.businessAuditLog.create).toHaveBeenCalledTimes(1);
    const data = db.businessAuditLog.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      businessId: BIZ, actorUserId: OWNER, actorRole: 'OWNER',
      action: 'hours.update', entityType: 'hours', entityId: BIZ,
    });
    expect(data.before.days).toHaveLength(7);
    expect(data.after.days).toHaveLength(7);
    expect(data.before.days[1]).toEqual({ day: 1, open: '09:00', close: '18:00', closed: false });
    expect(data.after.days[1]).toEqual({ day: 1, open: '10:00', close: '19:00', closed: false });
    expect(data.before.days[0].closed).toBe(true);
  });

  it('still returns the new hours when the audit write fails', async () => {
    db.businessAuditLog.create.mockRejectedValue(new Error('db down'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      businessesService.updateHours(BIZ, OWNER, 'BUSINESS_OWNER', input),
    ).resolves.toEqual(WEEK_NEW);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('rejects staff changes to business hours even when hours.manage was granted', async () => {
    db.staff.findFirst.mockResolvedValue({
      id: 'staff-1', businessId: BIZ, userId: 'user-personel', isActive: true,
      permissions: ['hours.manage'],
    });
    await expect(businessesService.updateHours(BIZ, 'user-personel', 'STAFF', input)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.businessAuditLog.create).not.toHaveBeenCalled();
  });
});

describe('servicesService.update audit hook', () => {
  it('writes service.update with before{price} after{price} only', async () => {
    const existing = {
      id: 's-1', businessId: BIZ, name: 'Sac Kesimi', description: null,
      price: { toNumber: () => 300 }, maxPrice: null, durationMinutes: 30,
      isActive: true, categoryId: 'cat-1', sectionId: null,
    };
    db.service.findFirst.mockResolvedValue(existing);
    db.service.update.mockResolvedValue({ ...existing, price: { toNumber: () => 450 }, category: null });

    const result = await servicesService.update(BIZ, 's-1', OWNER, 'BUSINESS_OWNER', { price: 450 });
    expect(result.price).toBe(450);

    const data = db.businessAuditLog.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      action: 'service.update', entityType: 'service', entityId: 's-1',
      entityLabel: 'Sac Kesimi', actorRole: 'OWNER',
      before: { price: 300 }, after: { price: 450 },
    });
    expect(Object.keys(data.before)).toEqual(['price']);
  });
});
