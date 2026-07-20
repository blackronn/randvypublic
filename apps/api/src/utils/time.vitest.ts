import { describe, expect, it } from 'vitest';
import {
  formatIstanbulDateTR,
  formatIstanbulTimeTR,
  getLocalDateString,
  getLocalDayOfWeek,
  getLocalMinutesFromDate,
  parseDateOnlyUtc,
} from './time.js';

describe('Istanbul appointment time helpers', () => {
  it('reads calendar date, weekday and minutes in Istanbul time', () => {
    const justAfterMidnightInIstanbul = new Date('2026-07-15T21:49:00.000Z');

    expect(getLocalDateString(justAfterMidnightInIstanbul)).toBe('2026-07-16');
    expect(getLocalDayOfWeek(justAfterMidnightInIstanbul)).toBe(4);
    expect(getLocalMinutesFromDate(justAfterMidnightInIstanbul)).toBe(49);
    expect(formatIstanbulDateTR(justAfterMidnightInIstanbul, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })).toBe('16 Temmuz 2026');
    expect(formatIstanbulTimeTR(justAfterMidnightInIstanbul)).toBe('00:49');
  });
});

describe('parseDateOnlyUtc', () => {
  it('keeps a database date stable regardless of the server timezone', () => {
    expect(parseDateOnlyUtc('2026-07-20').toISOString()).toBe('2026-07-20T00:00:00.000Z');
  });
});
