import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertAssignedStaffOrAdmin } from './appointment-access.js';

const mockPrisma = vi.hoisted(() => ({
  business: {
    findUnique: vi.fn(),
  },
}));

vi.mock('@appointly/database', () => ({
  prisma: mockPrisma,
}));

describe('appointment access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows the business owner to manage appointments assigned to another staff member', async () => {
    mockPrisma.business.findUnique.mockResolvedValue({ ownerId: 'owner-1' });

    await expect(assertAssignedStaffOrAdmin(
      {
        businessId: 'business-1',
        staff: { userId: 'staff-1' },
      },
      'owner-1',
      'BUSINESS_OWNER',
    )).resolves.toBeUndefined();
  });

  it('keeps unrelated staff blocked from appointments assigned to someone else', async () => {
    mockPrisma.business.findUnique.mockResolvedValue({ ownerId: 'owner-1' });

    await expect(assertAssignedStaffOrAdmin(
      {
        businessId: 'business-1',
        staff: { userId: 'staff-1' },
      },
      'staff-2',
      'STAFF',
    )).rejects.toMatchObject({ statusCode: 403 });
  });
});
