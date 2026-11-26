import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isCustomInterval,
  parseCustomInterval,
  resolveEditableHours,
} from './working-hours';

const DAYS = [1, 2, 0];
const row = (dayOfWeek: number, openTime: string, closeTime: string, isClosed = false) => ({
  dayOfWeek,
  openTime,
  closeTime,
  isClosed,
});

test('a person with no personal rows opens the editor with business hours', () => {
  const business = [row(1, '09:00', '22:00'), row(2, '09:00', '22:00'), row(0, '10:00', '16:00', true)];
  const result = resolveEditableHours(DAYS, [], business);
  assert.deepEqual(result, [business[0], business[1], business[2]]);
});

test('personal rows win over business hours, per day', () => {
  const business = [row(1, '09:00', '22:00'), row(2, '09:00', '22:00')];
  const personal = [row(1, '09:00', '18:00')];
  const result = resolveEditableHours([1, 2], personal, business);
  assert.deepEqual(result[0], row(1, '09:00', '18:00'));
  assert.deepEqual(result[1], row(2, '09:00', '22:00'));
});

test('falls back to fixed defaults when the business query failed', () => {
  const result = resolveEditableHours(DAYS, undefined, undefined);
  assert.equal(result.length, 3);
  assert.deepEqual(result[0], row(1, '09:00', '18:00'));
  // Pazar varsayılan olarak kapalı.
  assert.deepEqual(result[2], row(0, '09:00', '18:00', true));
});

test('accepts custom intervals such as 40 and 50 minutes', () => {
  assert.equal(parseCustomInterval('40'), 40);
  assert.equal(parseCustomInterval(' 50 '), 50);
  assert.equal(parseCustomInterval('5'), 5);
  assert.equal(parseCustomInterval('240'), 240);
});

test('rejects custom intervals outside 5-240 or non-integers', () => {
  for (const bad of ['', '  ', '4', '241', '0', '-30', '40.5', 'abc', '4 0']) {
    assert.equal(parseCustomInterval(bad), null, `"${bad}" should be rejected`);
  }
});

test('custom chip is active only for non-preset intervals', () => {
  assert.equal(isCustomInterval(null), false); // işletme varsayılanı
  assert.equal(isCustomInterval(undefined), false);
  assert.equal(isCustomInterval(30), false);
  assert.equal(isCustomInterval(40), true);
  assert.equal(isCustomInterval(50), true);
});
