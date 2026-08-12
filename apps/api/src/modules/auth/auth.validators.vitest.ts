import { describe, expect, it } from 'vitest';
import { validationResult } from 'express-validator';
import { logoutValidator, refreshTokenValidator, registerValidator, updateMeValidator } from './auth.validators.js';

async function collectErrors(
  validators: Array<{ run(req: any): Promise<unknown> }>,
  body: Record<string, unknown>,
) {
  const req = { body } as any;
  for (const validator of validators) {
    await validator.run(req);
  }
  return validationResult(req).array();
}

describe('auth phone validation', () => {
  it('accepts landline-style business phone numbers during registration', async () => {
    const errors = await collectErrors(registerValidator, {
      firstName: 'Test',
      lastName: 'Owner',
      email: 'test@example.com',
      password: 'Test1234',
      phone: '+90 312 555 44 33',
      role: 'BUSINESS_OWNER',
      termsAccepted: true,
      termsVersion: '2026-07-10',
    });

    expect(errors).toEqual([]);
  });

  it('accepts formatted non-mobile phone numbers on profile update', async () => {
    const errors = await collectErrors(updateMeValidator, {
      phone: '+90 232 444 55 66',
    });

    expect(errors).toEqual([]);
  });
});

describe('logout validation', () => {
  it('accepts an Expo device token', async () => {
    const errors = await collectErrors(logoutValidator, {
      deviceToken: 'ExponentPushToken[test-device-token]',
    });
    expect(errors).toEqual([]);
  });
});

describe('refresh token validation', () => {
  it('accepts an empty body for HttpOnly cookie sessions', async () => {
    expect(await collectErrors(refreshTokenValidator, {})).toEqual([]);
  });

  it('still accepts a body token for native mobile clients', async () => {
    expect(await collectErrors(refreshTokenValidator, { refreshToken: 'mobile-token' })).toEqual([]);
  });
});
