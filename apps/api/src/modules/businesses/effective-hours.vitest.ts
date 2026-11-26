import { describe, expect, it } from 'vitest';
import { resolveEffectiveHours } from './effective-hours.js';

const business = { openTime: '09:00', closeTime: '21:00', isClosed: false };

describe('resolveEffectiveHours', () => {
  it('does not offer a closed business day even if staff works that day', () => {
    expect(resolveEffectiveHours({ ...business, isClosed: true }, { openTime: '09:00', closeTime: '18:00', isClosed: false })).toBeNull();
  });

  it('intersects personal hours with business hours', () => {
    expect(resolveEffectiveHours(business, { openTime: '14:00', closeTime: '22:00', isClosed: false }))
      .toEqual({ openTime: '14:00', closeTime: '21:00' });
  });

  it('inherits current business hours when there is no personal schedule', () => {
    expect(resolveEffectiveHours(business, null)).toEqual({ openTime: '09:00', closeTime: '21:00' });
  });

  it('has no hours when staff is personally closed', () => {
    expect(resolveEffectiveHours(business, { ...business, isClosed: true })).toBeNull();
  });
});
