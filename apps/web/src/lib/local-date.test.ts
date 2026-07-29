import { expect, test } from 'vitest';
import {
  combineIstanbulDateTime,
  formatLocalDate,
  getIstanbulHour,
  getIstanbulMinutes,
  isSameIstanbulDay,
} from './local-date';

test('preserves the selected local calendar day', () => {
  const selected = new Date(2026, 6, 9, 0, 0, 0);
  expect(formatLocalDate(selected)).toBe('2026-07-09');
});

test('formats dates in Istanbul instead of UTC', () => {
  const justAfterMidnightInIstanbul = new Date('2026-07-15T21:49:00.000Z');
  expect(formatLocalDate(justAfterMidnightInIstanbul)).toBe('2026-07-16');
  expect(getIstanbulHour(justAfterMidnightInIstanbul)).toBe(0);
  expect(getIstanbulMinutes(justAfterMidnightInIstanbul)).toBe(49);
  expect(isSameIstanbulDay(justAfterMidnightInIstanbul, new Date('2026-07-16T06:00:00.000Z'))).toBe(true);
});

test('combines an editable form date and time in Istanbul timezone', () => {
  expect(combineIstanbulDateTime('2026-07-10', '09:15')).toBe('2026-07-10T06:15:00.000Z');
});
