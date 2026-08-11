import test from 'node:test';
import assert from 'node:assert/strict';
import { getBusinessGreeting } from './date';

test('uses Istanbul time and returns the correct greeting at each boundary', () => {
  assert.equal(getBusinessGreeting(new Date('2026-08-10T02:59:00Z')), 'İyi geceler');
  assert.equal(getBusinessGreeting(new Date('2026-08-10T03:00:00Z')), 'Günaydın');
  assert.equal(getBusinessGreeting(new Date('2026-08-10T09:00:00Z')), 'İyi günler');
  assert.equal(getBusinessGreeting(new Date('2026-08-10T15:00:00Z')), 'İyi akşamlar');
  assert.equal(getBusinessGreeting(new Date('2026-08-10T19:00:00Z')), 'İyi geceler');
});
