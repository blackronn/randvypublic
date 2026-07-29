import { describe, expect, it } from 'vitest';
import { calculateNoShowBanUntil } from './no-show-policy.js';

const now = new Date('2026-07-29T12:00:00.000Z');

describe('no-show booking ban policy', () => {
  it('applies a seven-day ban after three no-shows in the lookback period', () => {
    const result = calculateNoShowBanUntil([
      new Date('2026-07-28T12:00:00.000Z'),
      new Date('2026-07-20T12:00:00.000Z'),
      new Date('2026-07-10T12:00:00.000Z'),
    ], now);

    expect(result?.toISOString()).toBe('2026-08-04T12:00:00.000Z');
  });

  it('does not ban with fewer than three recent no-shows', () => {
    expect(calculateNoShowBanUntil([
      new Date('2026-07-28T12:00:00.000Z'),
      new Date('2026-07-20T12:00:00.000Z'),
    ], now)).toBeNull();
  });

  it('expires the ban seven days after the latest no-show', () => {
    expect(calculateNoShowBanUntil([
      new Date('2026-07-20T12:00:00.000Z'),
      new Date('2026-07-15T12:00:00.000Z'),
      new Date('2026-07-10T12:00:00.000Z'),
    ], now)).toBeNull();
  });
});
