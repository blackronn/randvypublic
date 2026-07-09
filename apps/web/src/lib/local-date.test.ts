import assert from 'node:assert/strict';
import test from 'node:test';
import {
  combineIstanbulDateTime,
  formatLocalDate,
} from './local-date';

test('preserves the selected local calendar day', () => {
  const selected = new Date(2026, 6, 9, 0, 0, 0);
  assert.equal(formatLocalDate(selected), '2026-07-09');
});

test('combines an editable form date and time in Istanbul timezone', () => {
  assert.equal(
    combineIstanbulDateTime('2026-07-10', '09:15'),
    '2026-07-10T06:15:00.000Z',
  );
});
