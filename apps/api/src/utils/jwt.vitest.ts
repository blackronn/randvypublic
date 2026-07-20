import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockDb = vi.hoisted(() => {
  process.env.JWT_SECRET = 'test-jwt-secret-with-enough-length';
  return { refreshToken: null as string | null };
});

vi.mock('@appointly/database', () => {
  const user = {
    findUnique: vi.fn(async () => ({ refreshToken: mockDb.refreshToken })),
    update: vi.fn(async ({ data }: { data: { refreshToken: string | null } }) => {
      mockDb.refreshToken = data.refreshToken;
      return { id: 'user-1' };
    }),
  };
  const tx = { $queryRaw: vi.fn(async () => []), user };
  return {
    prisma: {
      user,
      $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    },
  };
});

import {
  generateTokens,
  revokeSession,
  verifyAccessToken,
  verifyRefreshToken,
} from './jwt.js';

describe('multi-device refresh sessions', () => {
  beforeEach(() => {
    mockDb.refreshToken = null;
  });

  it('keeps web and mobile refresh tokens valid independently', async () => {
    const web = await generateTokens('user-1', 'test@randvy.com', 'BUSINESS_OWNER');
    const mobile = await generateTokens('user-1', 'test@randvy.com', 'BUSINESS_OWNER');

    await expect(verifyRefreshToken(web.refreshToken)).resolves.toMatchObject({ userId: 'user-1' });
    await expect(verifyRefreshToken(mobile.refreshToken)).resolves.toMatchObject({ userId: 'user-1' });
  });

  it('rotates and revokes only the selected session', async () => {
    const web = await generateTokens('user-1', 'test@randvy.com', 'BUSINESS_OWNER');
    const mobile = await generateTokens('user-1', 'test@randvy.com', 'BUSINESS_OWNER');
    const webSessionId = verifyAccessToken(web.accessToken).sessionId;
    const rotatedWeb = await generateTokens(
      'user-1',
      'test@randvy.com',
      'BUSINESS_OWNER',
      webSessionId,
    );

    await expect(verifyRefreshToken(web.refreshToken)).rejects.toThrow('INVALID_REFRESH_TOKEN');
    await expect(verifyRefreshToken(rotatedWeb.refreshToken)).resolves.toBeTruthy();
    await expect(verifyRefreshToken(mobile.refreshToken)).resolves.toBeTruthy();

    await revokeSession('user-1', webSessionId);
    await expect(verifyRefreshToken(rotatedWeb.refreshToken)).rejects.toThrow('INVALID_REFRESH_TOKEN');
    await expect(verifyRefreshToken(mobile.refreshToken)).resolves.toBeTruthy();
  });
});
