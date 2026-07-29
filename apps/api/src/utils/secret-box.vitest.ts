import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isSealedSecret, needsSecretReseal, openSecret, sealSecret } from './secret-box.js';

describe('secret-box', () => {
  const previousSecret = process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY;
  const previousJwtSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY = 'test-encryption-key-with-enough-entropy';
    process.env.JWT_SECRET = 'test-jwt-secret-with-enough-entropy';
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY;
    else process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY = previousSecret;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  it('encrypts and decrypts a secret with authenticated encryption', () => {
    const sealed = sealSecret('google-refresh-token');
    expect(isSealedSecret(sealed)).toBe(true);
    expect(sealed).not.toContain('google-refresh-token');
    expect(openSecret(sealed)).toBe('google-refresh-token');
  });

  it('accepts legacy plaintext values during migration', () => {
    expect(openSecret('legacy-token')).toBe('legacy-token');
  });

  it('rejects tampered ciphertext', () => {
    const sealed = sealSecret('sensitive');
    expect(() => openSecret(`${sealed.slice(0, -1)}x`)).toThrow();
  });

  it('can rotate from the JWT fallback to a dedicated key', () => {
    delete process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY;
    const legacySealed = sealSecret('refresh-token');

    process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY = 'new-dedicated-encryption-key-32-chars';
    expect(openSecret(legacySealed)).toBe('refresh-token');
    expect(needsSecretReseal(legacySealed)).toBe(true);

    const rotated = sealSecret(openSecret(legacySealed));
    expect(needsSecretReseal(rotated)).toBe(false);
  });
});
