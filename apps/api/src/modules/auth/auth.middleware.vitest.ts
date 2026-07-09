import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { authenticate } from './auth.middleware.js';

const mockJwt = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
}));

const mockDb = vi.hoisted(() => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('../../utils/jwt.js', () => mockJwt);
vi.mock('@appointly/database', () => mockDb);

function reqFor(originalUrl: string): Request {
  return {
    headers: { authorization: 'Bearer token' },
    originalUrl,
  } as Request;
}

describe('authenticate forced password handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockJwt.verifyAccessToken.mockReturnValue({
      userId: 'user-1',
      email: 'owner@example.com',
      role: 'BUSINESS_OWNER',
    });
  });

  it('rejects protected routes while the user must change their password', async () => {
    mockDb.prisma.user.findUnique.mockResolvedValue({ mustChangePassword: true });
    const next = vi.fn() as NextFunction;

    await expect(authenticate(reqFor('/api/businesses/me'), {} as Response, next)).rejects.toMatchObject({
      statusCode: 403,
    });

    expect(next).not.toHaveBeenCalled();
  });

  it.each(['/api/auth/change-password', '/api/auth/me', '/api/auth/logout'])(
    'allows %s while the user must change their password',
    async (url) => {
      mockDb.prisma.user.findUnique.mockResolvedValue({ mustChangePassword: true });
      const next = vi.fn() as NextFunction;

      await authenticate(reqFor(url), {} as Response, next);

      expect(next).toHaveBeenCalledTimes(1);
    },
  );

  it('allows protected routes after the forced password change is complete', async () => {
    mockDb.prisma.user.findUnique.mockResolvedValue({ mustChangePassword: false });
    const next = vi.fn() as NextFunction;

    await authenticate(reqFor('/api/businesses/me'), {} as Response, next);

    expect(next).toHaveBeenCalledTimes(1);
  });
});
