import { describe, expect, it } from 'vitest';
import {
  calculateGrantPeriod,
  calculateAdjustedEndDate,
  subscriptionPlanForMonths,
} from './manual-subscription.js';

describe('manual subscription policy', () => {
  const now = new Date('2026-07-11T10:00:00.000Z');

  it('extends a subscription that still has remaining time', () => {
    const result = calculateGrantPeriod(new Date('2026-08-20T10:00:00.000Z'), 3, now);
    expect(result.startDate).toEqual(now);
    expect(result.endDate).toEqual(new Date('2026-11-20T10:00:00.000Z'));
  });

  it('starts expired subscriptions from now', () => {
    const result = calculateGrantPeriod(new Date('2026-06-20T10:00:00.000Z'), 1, now);
    expect(result.endDate).toEqual(new Date('2026-08-11T10:00:00.000Z'));
  });

  it('maps supported durations to plans', () => {
    expect(subscriptionPlanForMonths(1)).toBe('MONTHLY');
    expect(subscriptionPlanForMonths(3)).toBe('QUARTERLY');
    expect(subscriptionPlanForMonths(6)).toBe('BIANNUAL');
    expect(subscriptionPlanForMonths(12)).toBe('ANNUAL');
  });

  it('adjusts dates by calendar months or days', () => {
    const endDate = new Date('2026-07-31T10:00:00.000Z');
    expect(calculateAdjustedEndDate(endDate, 'MONTHS', 1)).toEqual(
      new Date('2026-08-31T10:00:00.000Z'),
    );
    expect(calculateAdjustedEndDate(endDate, 'DAYS', -7)).toEqual(
      new Date('2026-07-24T10:00:00.000Z'),
    );
  });
});
