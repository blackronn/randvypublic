import { describe, expect, it } from 'vitest';
import { createBookingLinkCode } from './booking-link-code.js';

describe('createBookingLinkCode', () => {
  it('creates a seven-character alphanumeric code', () => {
    for (let index = 0; index < 100; index += 1) {
      expect(createBookingLinkCode()).toMatch(/^[A-Za-z0-9]{7}$/);
    }
  });
});
