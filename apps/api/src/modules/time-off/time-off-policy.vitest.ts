import { describe, expect, it } from 'vitest';
import { timeOffAppointmentRange, timeOffCancellationReason } from './time-off-policy.js';

describe('time-off appointment conflict policy', () => {
  it('uses complete Istanbul calendar days for the conflict range', () => {
    const range = timeOffAppointmentRange({ startDate: '2026-08-10', endDate: '2026-08-12' });
    expect(range.start.toISOString()).toBe('2026-08-09T21:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-08-12T20:59:59.999Z');
  });

  it('uses the actual Istanbul times for a partial day', () => {
    const range = timeOffAppointmentRange({
      startDate: '2026-08-08',
      endDate: '2026-08-08',
      isAllDay: false,
      startTime: '13:00',
      endTime: '16:00',
    });

    expect(range.start.toISOString()).toBe('2026-08-08T10:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-08-08T13:00:00.000Z');
  });

  it('supports timed ranges spanning multiple Istanbul days', () => {
    const range = timeOffAppointmentRange({
      startDate: '2026-08-08',
      endDate: '2026-08-10',
      isAllDay: false,
      startTime: '13:00',
      endTime: '09:00',
    });

    expect(range.start.toISOString()).toBe('2026-08-08T10:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-08-10T06:00:00.000Z');
  });

  it('uses a half-open timed range at appointment boundaries', () => {
    const timeOff = timeOffAppointmentRange({
      startDate: '2026-08-08',
      endDate: '2026-08-08',
      isAllDay: false,
      startTime: '13:00',
      endTime: '16:00',
    });
    const startsWhenTimeOffEnds = {
      start: new Date('2026-08-08T13:00:00.000Z'),
      end: new Date('2026-08-08T13:30:00.000Z'),
    };

    expect(
      startsWhenTimeOffEnds.start < timeOff.end && startsWhenTimeOffEnds.end > timeOff.start,
    ).toBe(false);
  });

  it('builds a clear business cancellation reason', () => {
    expect(timeOffCancellationReason('Yıllık izin'))
      .toBe('İşletmenin izin veya tatil gününde olması (Yıllık izin)');
    expect(timeOffCancellationReason(null))
      .toBe('İşletmenin izin veya tatil gününde olması');
  });
});
