import { describe, expect, it } from 'vitest';
import { bareDigits, normalizePhone, phoneVariants } from './phone.js';

describe('phone helpers', () => {
  it('keeps explicit international numbers instead of forcing Turkey prefix', () => {
    expect(normalizePhone('+48572141619')).toBe('+48572141619');
    expect(bareDigits('+48572141619')).toBe('48572141619');
    expect(phoneVariants('+48572141619')).toContain('+48572141619');
  });

  it('defaults local Turkish mobile numbers to +90', () => {
    expect(normalizePhone('0537 990 93 18')).toBe('+905379909318');
    expect(normalizePhone('5379909318')).toBe('+905379909318');
  });
});
