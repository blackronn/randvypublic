import { describe, expect, it } from 'vitest';
import { getBookingEntryMode } from './booking-entry';

describe('getBookingEntryMode', () => {
  it('starts fresh whenever no service is explicitly selected', () => {
    expect(getBookingEntryMode(null)).toBe('fresh');
  });

  it('keeps direct service links preselected', () => {
    expect(getBookingEntryMode('service-id')).toBe('service');
  });
});
