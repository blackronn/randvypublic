import assert from 'node:assert/strict';
import test from 'node:test';
import { canRenewSubscription } from './subscription-policy';

const now = new Date('2026-07-09T12:00:00.000Z');

test('mirrors the three-day renewal window in the web UI', () => {
  assert.equal(
    canRenewSubscription(
      { status: 'CANCELLED', endDate: '2026-07-13T12:00:01.000Z' },
      now,
    ),
    false,
  );
  assert.equal(
    canRenewSubscription(
      { status: 'ACTIVE', endDate: '2026-07-12T12:00:00.000Z' },
      now,
    ),
    true,
  );
  assert.equal(canRenewSubscription(null, now), true);
});
