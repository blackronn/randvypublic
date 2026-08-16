import { describe, expect, it } from 'vitest';
import {
  eachDateInRange,
  timeOffAppointmentRange,
  timeOffAppointmentRanges,
  timeOffCancellationReason,
} from './time-off-policy.js';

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

  // Bu test eskiden cok gunlu saatlik iznin TEK kesintisiz blok oldugunu
  // dogruluyordu; o davranis hataliydi (aradaki gunler bastan sona kapaniyordu).
  // Dogrusu: her gun icin ayri aralik.
  it('splits a timed range into one range per Istanbul day', () => {
    const ranges = timeOffAppointmentRanges({
      startDate: '2026-08-08',
      endDate: '2026-08-10',
      isAllDay: false,
      startTime: '13:00',
      endTime: '15:00',
    });

    expect(ranges).toHaveLength(3);
    expect(ranges[0].start.toISOString()).toBe('2026-08-08T10:00:00.000Z');
    expect(ranges[0].end.toISOString()).toBe('2026-08-08T12:00:00.000Z');
    expect(ranges[2].start.toISOString()).toBe('2026-08-10T10:00:00.000Z');
    expect(ranges[2].end.toISOString()).toBe('2026-08-10T12:00:00.000Z');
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

describe('multi-day hourly time off', () => {
  it('creates one range per day instead of a single continuous block', () => {
    const ranges = timeOffAppointmentRanges({
      startDate: '2026-08-17',
      endDate: '2026-08-23',
      isAllDay: false,
      startTime: '09:00',
      endTime: '12:00',
    });

    // 17–23 Ağustos: 7 gün, her biri ayrı 09:00–12:00 aralığı.
    expect(ranges).toHaveLength(7);
    for (const range of ranges) {
      const hours = (range.end.getTime() - range.start.getTime()) / 3_600_000;
      expect(hours).toBe(3);
    }
  });

  it('leaves the afternoon of the first day open', () => {
    const [first, second] = timeOffAppointmentRanges({
      startDate: '2026-08-17',
      endDate: '2026-08-18',
      isAllDay: false,
      startTime: '09:00',
      endTime: '12:00',
    });
    // İlk günün bitişi, ikinci günün başlangıcından önce olmalı ve arada
    // kapatılmamış bir boşluk kalmalı.
    expect(first.end.getTime()).toBeLessThan(second.start.getTime());
  });

  it('keeps all-day leave as one continuous range', () => {
    const ranges = timeOffAppointmentRanges({
      startDate: '2026-08-17',
      endDate: '2026-08-23',
      isAllDay: true,
    });
    expect(ranges).toHaveLength(1);
  });

  it('lists every day between the two dates inclusive', () => {
    expect(eachDateInRange('2026-08-17', '2026-08-19'))
      .toEqual(['2026-08-17', '2026-08-18', '2026-08-19']);
  });

  it('returns a single day when both dates are the same', () => {
    expect(eachDateInRange('2026-08-17', '2026-08-17')).toEqual(['2026-08-17']);
  });
});
