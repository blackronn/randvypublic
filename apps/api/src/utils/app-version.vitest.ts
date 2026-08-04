import { describe, expect, it } from 'vitest';
import { compareAppVersions, isValidAppVersion } from './app-version.js';

describe('app version helpers', () => {
  it('validates strict numeric store versions', () => {
    expect(isValidAppVersion('1.0.2')).toBe(true);
    expect(isValidAppVersion('1.10.0')).toBe(true);
    expect(isValidAppVersion('1.x')).toBe(false);
    expect(isValidAppVersion('01.0.0')).toBe(false);
    expect(isValidAppVersion('1.0')).toBe(false);
  });

  it('compares each numeric part instead of comparing strings', () => {
    expect(compareAppVersions('1.10.0', '1.9.0')).toBe(1);
    expect(compareAppVersions('1.0.1', '1.0.1')).toBe(0);
    expect(compareAppVersions('1.0.0', '1.0.1')).toBe(-1);
  });

  it('rejects invalid versions', () => {
    expect(() => compareAppVersions('1.x', '1.0.0')).toThrow('Gecersiz uygulama surumu');
  });
});
