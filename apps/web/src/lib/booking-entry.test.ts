import { describe, expect, it } from 'vitest';
import { getBookingEntryMode } from './booking-entry';

describe('getBookingEntryMode', () => {
  it('starts fresh when opened through a short booking link', () => {
    expect(getBookingEntryMode(null, '1')).toBe('fresh');
  });

  it('keeps direct service links preselected', () => {
    expect(getBookingEntryMode('service-id', null)).toBe('service');
  });

  it('resumes an ordinary booking visit', () => {
    expect(getBookingEntryMode(null, null)).toBe('resume');
  });
});
