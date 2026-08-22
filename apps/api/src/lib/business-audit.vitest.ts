import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ISLETME DENETIM KAYDI — recordBusinessChange
 *
 * Sabitlenenler:
 *  - diff: degismeyen alanlar before/after'dan duser, hic fark yoksa kayit yok,
 *  - Decimal/Date JSON'a duz deger olarak gider,
 *  - yazma hatasi DISARI CIKMAZ (ana islem bozulmasin),
 *  - actor rolu req.role + scope'tan dogru turetilir.
 */

const db = vi.hoisted(() => ({
  businessAuditLog: { create: vi.fn() },
}));
vi.mock('@appointly/database', () => ({ prisma: db }));

import {
  diffAuditSnapshots,
  recordBusinessChange,
  resolveAuditActor,
} from './business-audit.js';

const BASE = {
  businessId: 'biz-1',
  actor: { userId: 'u-1', role: 'OWNER' as const },
  entityType: 'service',
  entityId: 's-1',
};

beforeEach(() => {
  vi.clearAllMocks();
  db.businessAuditLog.create.mockResolvedValue({ id: 'log-1' });
});

describe('diffAuditSnapshots', () => {
  it('drops unchanged fields and keeps only the changed ones', () => {
    const result = diffAuditSnapshots(
      { name: 'Sac', price: 300, durationMinutes: 30 },
      { name: 'Sac', price: 450, durationMinutes: 30 },
    );
    expect(result).toEqual({ before: { price: 300 }, after: { price: 450 } });
  });

  it('returns null when nothing changed', () => {
    expect(diffAuditSnapshots({ a: 1, b: null }, { a: 1, b: undefined })).toBeNull();
  });

  it('normalizes Prisma Decimal and Date before comparing', () => {
    const decimal = { toNumber: () => 300 };
    const date = new Date('2026-01-01T00:00:00Z');
    expect(diffAuditSnapshots({ price: decimal, at: date }, { price: 300, at: date.toISOString() })).toBeNull();
    expect(diffAuditSnapshots({ price: decimal }, { price: 350 })).toEqual({
      before: { price: 300 },
      after: { price: 350 },
    });
  });
});

describe('recordBusinessChange', () => {
  it('writes service.update with before{price} after{price} only', async () => {
    const ok = await recordBusinessChange({
      ...BASE,
      action: 'service.update',
      entityLabel: 'Sac Kesimi',
      before: { name: 'Sac Kesimi', price: { toNumber: () => 300 }, durationMinutes: 30, isActive: true },
      after: { name: 'Sac Kesimi', price: { toNumber: () => 450 }, durationMinutes: 30, isActive: true },
    });
    expect(ok).toBe(true);
    expect(db.businessAuditLog.create).toHaveBeenCalledTimes(1);
    const data = db.businessAuditLog.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      businessId: 'biz-1',
      actorUserId: 'u-1',
      actorRole: 'OWNER',
      action: 'service.update',
      entityType: 'service',
      entityId: 's-1',
      entityLabel: 'Sac Kesimi',
      before: { price: 300 },
      after: { price: 450 },
    });
  });

  it('skips the write entirely when nothing changed', async () => {
    const ok = await recordBusinessChange({
      ...BASE,
      action: 'service.update',
      before: { name: 'A', price: 10 },
      after: { name: 'A', price: 10 },
    });
    expect(ok).toBe(false);
    expect(db.businessAuditLog.create).not.toHaveBeenCalled();
  });

  it('keeps the whole snapshot when diff is disabled (hours table)', async () => {
    const before = { days: [{ day: 0, open: '09:00', close: '18:00', closed: false }] };
    const after = { days: [{ day: 0, open: '10:00', close: '18:00', closed: false }] };
    await recordBusinessChange({ ...BASE, action: 'hours.update', before, after, diff: false });
    const data = db.businessAuditLog.create.mock.calls[0]![0].data;
    // diff kapali: yalnizca degisen alan degil, 7 gunluk tablonun tamami tutulur.
    expect(data.before).toEqual(before);
    expect(data.after).toEqual(after);
  });

  it('skips the write when diff is disabled but nothing changed (no noise on plain "Kaydet")', async () => {
    const days = { days: [{ day: 0, open: '09:00', close: '18:00', closed: false }] };
    await expect(
      recordBusinessChange({ ...BASE, action: 'hours.update', before: days, after: days, diff: false }),
    ).resolves.toBe(false);
    expect(db.businessAuditLog.create).not.toHaveBeenCalled();
  });

  it('writes create/delete events with a single side', async () => {
    await recordBusinessChange({ ...BASE, action: 'service.create', after: { name: 'Yeni', price: 100 } });
    const data = db.businessAuditLog.create.mock.calls[0]![0].data;
    expect(data.before).toBeUndefined();
    expect(data.after).toEqual({ name: 'Yeni', price: 100 });
  });

  it('swallows write errors so the main operation is not broken', async () => {
    db.businessAuditLog.create.mockRejectedValue(new Error('db down'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      recordBusinessChange({ ...BASE, action: 'service.update', before: { a: 1 }, after: { a: 2 } }),
    ).resolves.toBe(false);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe('resolveAuditActor', () => {
  it('maps ADMIN request role to ADMIN regardless of scope', () => {
    expect(resolveAuditActor('u', 'ADMIN', { isOwner: true, staffId: 'st' }).role).toBe('ADMIN');
  });
  it('prefers OWNER over STAFF when owner also has a staff row', () => {
    expect(resolveAuditActor('u', 'BUSINESS_OWNER', { isOwner: true, staffId: 'st' }).role).toBe('OWNER');
  });
  it('maps active staff to STAFF', () => {
    expect(resolveAuditActor('u', 'BUSINESS_OWNER', { isOwner: false, staffId: 'st' }).role).toBe('STAFF');
  });
  it('falls back to SYSTEM when the role cannot be determined', () => {
    expect(resolveAuditActor('u', 'CUSTOMER', null).role).toBe('SYSTEM');
  });
});
