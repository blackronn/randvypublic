import { describe, expect, it } from 'vitest';
import { isWithinPublicBookingWindow, PUBLIC_BOOKING_WINDOW_DAYS } from './booking-window.js';

describe('public booking window', () => {
  const now = new Date('2026-08-07T09:00:00.000Z'); // Istanbul: 7 August 12:00

  it('shows today plus the following 30 calendar days', () => {
    expect(PUBLIC_BOOKING_WINDOW_DAYS).toBe(31);
    expect(isWithinPublicBookingWindow(new Date('2026-09-06T18:00:00.000Z'), now)).toBe(true);
    expect(isWithinPublicBookingWindow(new Date('2026-09-07T09:00:00.000Z'), now)).toBe(false);
  });

  it('rejects a previous Istanbul calendar day', () => {
    expect(isWithinPublicBookingWindow(new Date('2026-08-06T20:59:59.000Z'), now)).toBe(false);
  });
});
