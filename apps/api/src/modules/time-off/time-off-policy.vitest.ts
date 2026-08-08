import { describe, expect, it } from 'vitest';
import { timeOffAppointmentRange, timeOffCancellationReason } from './time-off-policy.js';

describe('time-off appointment conflict policy', () => {
  it('uses complete Istanbul calendar days for the conflict range', () => {
    const range = timeOffAppointmentRange('2026-08-10', '2026-08-12');
    expect(range.start.toISOString()).toBe('2026-08-09T21:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-08-12T20:59:59.999Z');
  });

  it('builds a clear business cancellation reason', () => {
    expect(timeOffCancellationReason('Yıllık izin'))
      .toBe('İşletmenin izin veya tatil gününde olması (Yıllık izin)');
    expect(timeOffCancellationReason(null))
      .toBe('İşletmenin izin veya tatil gününde olması');
  });
});
