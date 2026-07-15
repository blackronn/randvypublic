import assert from 'node:assert/strict';
import test from 'node:test';
import {
  combineIstanbulDateTime,
  formatLocalDate,
  getIstanbulHour,
  getIstanbulMinutes,
  isSameIstanbulDay,
} from './local-date';

test('preserves the selected local calendar day', () => {
  const selected = new Date(2026, 6, 9, 0, 0, 0);
  assert.equal(formatLocalDate(selected), '2026-07-09');
});

test('formats dates in Istanbul instead of UTC', () => {
  const justAfterMidnightInIstanbul = new Date('2026-07-15T21:49:00.000Z');
  assert.equal(formatLocalDate(justAfterMidnightInIstanbul), '2026-07-16');
  assert.equal(getIstanbulHour(justAfterMidnightInIstanbul), 0);
  assert.equal(getIstanbulMinutes(justAfterMidnightInIstanbul), 49);
  assert.equal(isSameIstanbulDay(justAfterMidnightInIstanbul, new Date('2026-07-16T06:00:00.000Z')), true);
});

test('combines an editable form date and time in Istanbul timezone', () => {
  assert.equal(
    combineIstanbulDateTime('2026-07-10', '09:15'),
    '2026-07-10T06:15:00.000Z',
  );
});
