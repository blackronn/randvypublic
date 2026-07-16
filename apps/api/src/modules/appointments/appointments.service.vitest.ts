import { describe, expect, it } from 'vitest';
import { shouldAutoConfirmAppointment } from './appointments.service.js';

describe('appointment auto-confirm policy', () => {
  it('auto-confirms only when the assigned staff enabled auto-confirm', () => {
    expect(shouldAutoConfirmAppointment({
      assignedStaffAutoConfirm: true,
    })).toBe(true);

    expect(shouldAutoConfirmAppointment({
      assignedStaffAutoConfirm: false,
    })).toBe(false);

    expect(shouldAutoConfirmAppointment({})).toBe(false);
  });
});
