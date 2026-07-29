import { expect, test } from 'vitest';
import { canRenewSubscription } from './subscription-policy';

const now = new Date('2026-07-09T12:00:00.000Z');

test('mirrors the three-day renewal window in the web UI', () => {
  expect(
    canRenewSubscription(
      { status: 'CANCELLED', endDate: '2026-07-13T12:00:01.000Z' },
      now,
    ),
  ).toBe(false);
  expect(
    canRenewSubscription(
      { status: 'ACTIVE', endDate: '2026-07-12T12:00:00.000Z' },
      now,
    ),
  ).toBe(true);
  expect(canRenewSubscription(null, now)).toBe(true);
});
