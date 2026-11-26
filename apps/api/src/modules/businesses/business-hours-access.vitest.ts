import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ businessHour: { findMany: vi.fn() } }));
const permissions = vi.hoisted(() => ({ assertPermission: vi.fn() }));
vi.mock('@appointly/database', () => ({ prisma: db }));
vi.mock('../../lib/business-access.js', () => ({
  assertBusinessMember: vi.fn(async () => undefined),
  assertBusinessOwnerOrAdmin: vi.fn(async (_businessId: string, _userId: string, role: string) => {
    if (role === 'STAFF') throw new Error('owner only');
  }),
}));
vi.mock('../../lib/staff-permissions.js', () => ({
  STAFF_PERMISSIONS: { SETTINGS_VIEW: 'settings.view' },
  resolveViewerScope: vi.fn(async () => ({ staffId: 'staff-1', permissions: [] })),
  assertPermission: permissions.assertPermission,
}));

import { businessesService } from './businesses.service.js';

describe('business hours access', () => {
  it('lets a business member see opening hours without settings permission', async () => {
    db.businessHour.findMany.mockResolvedValue([{ dayOfWeek: 1, openTime: '09:00', closeTime: '21:00', isClosed: false }]);
    expect(await businessesService.getHours('business-1', 'user-1', 'STAFF')).toEqual([
      { dayOfWeek: 1, openTime: '09:00', closeTime: '21:00', isClosed: false },
    ]);
    expect(permissions.assertPermission).not.toHaveBeenCalled();
  });
  it('rejects staff changing business opening hours even with a permission grant', async () => {
    await expect(businessesService.updateHours('business-1', 'user-1', 'STAFF', [])).rejects.toThrow('owner only');
  });
});
