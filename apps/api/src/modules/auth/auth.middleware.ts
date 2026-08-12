import type { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { prisma } from '@appointly/database';
import { AppError, ErrorCodes, formatValidationErrors } from '../../utils/errors.js';
import { verifyAccessToken } from '../../utils/jwt.js';
import { assertTrustedBrowserOrigin, readAccessCookie } from './auth.cookies.js';

export function validateRequest(req: Request, _res: Response, next: NextFunction): void {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(
      'Dogrulama hatasi',
      422,
      ErrorCodes.VALIDATION_ERROR,
      formatValidationErrors(errors.array()),
    );
  }
  next();
}

function canUseForcedPasswordRoute(originalUrl: string): boolean {
  return (
    originalUrl.startsWith('/api/auth/change-password') ||
    originalUrl.startsWith('/api/auth/me') ||
    originalUrl.startsWith('/api/auth/logout')
  );
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const cookieToken = bearerToken ? null : readAccessCookie(req);
  const token = bearerToken ?? cookieToken;

  if (!token) {
    throw new AppError("Yetkilendirme token'i gerekli", 401, ErrorCodes.UNAUTHORIZED);
  }

  if (cookieToken && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    assertTrustedBrowserOrigin(req);
  }

  try {
    req.user = verifyAccessToken(token);
  } catch {
    throw new AppError('Gecersiz veya suresi dolmus token', 401, ErrorCodes.UNAUTHORIZED);
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.userId },
    select: { mustChangePassword: true },
  });

  if (!user) {
    throw new AppError('Gecersiz veya suresi dolmus token', 401, ErrorCodes.UNAUTHORIZED);
  }

  if (user.mustChangePassword && !canUseForcedPasswordRoute(req.originalUrl)) {
    throw new AppError('Devam etmek icin sifrenizi degistirmeniz gerekiyor', 403, ErrorCodes.FORBIDDEN);
  }

  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AppError('Kimlik dogrulamasi gerekli', 401, ErrorCodes.UNAUTHORIZED);
    }

    if (!roles.includes(req.user.role)) {
      throw new AppError('Bu islem icin yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
    }

    next();
  };
}
