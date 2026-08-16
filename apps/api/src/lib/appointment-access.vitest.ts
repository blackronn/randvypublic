import { describe, expect, it } from 'vitest';
import { assertOwnerOrAssignedStaff } from './appointment-access.js';

const OWNER = 'owner-user-id';
const ASSIGNED_STAFF = 'assigned-staff-user-id';
const OTHER_STAFF = 'other-staff-user-id';

/** Baska bir personele atanmis randevu. */
const appointment = {
  business: { ownerId: OWNER },
  staff: { userId: ASSIGNED_STAFF },
};

describe('appointment permissions — owner or assigned staff', () => {
  it('lets the business owner act on another staff member\'s appointment', async () => {
    await expect(
      assertOwnerOrAssignedStaff(appointment, OWNER, 'BUSINESS_OWNER'),
    ).resolves.toBeUndefined();
  });

  it('lets the assigned staff member act on their own appointment', async () => {
    await expect(
      assertOwnerOrAssignedStaff(appointment, ASSIGNED_STAFF, 'STAFF'),
    ).resolves.toBeUndefined();
  });

  it('blocks a staff member from acting on someone else\'s appointment', async () => {
    await expect(
      assertOwnerOrAssignedStaff(appointment, OTHER_STAFF, 'STAFF'),
    ).rejects.toThrow('Bu randevu üzerinde işlem yapma yetkiniz yok');
  });

  it('blocks an unrelated user even when the appointment has no linked staff account', async () => {
    const unassigned = { business: { ownerId: OWNER }, staff: { userId: null } };
    await expect(
      assertOwnerOrAssignedStaff(unassigned, OTHER_STAFF, 'STAFF'),
    ).rejects.toThrow('Bu randevu üzerinde işlem yapma yetkiniz yok');
  });

  it('still lets the owner act when the assigned staff has no linked account', async () => {
    const unassigned = { business: { ownerId: OWNER }, staff: { userId: null } };
    await expect(
      assertOwnerOrAssignedStaff(unassigned, OWNER, 'BUSINESS_OWNER'),
    ).resolves.toBeUndefined();
  });

  it('lets an admin act on any appointment', async () => {
    await expect(
      assertOwnerOrAssignedStaff(appointment, 'some-admin', 'ADMIN'),
    ).resolves.toBeUndefined();
  });
});
