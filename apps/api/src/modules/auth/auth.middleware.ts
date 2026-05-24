import type { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { AppError, ErrorCodes, formatValidationErrors } from '../../utils/errors.js';
import { verifyAccessToken } from '../../utils/jwt.js';

export function validateRequest(req: Request, _res: Response, next: NextFunction): void {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(
      'Doğrulama hatası',
      422,
      ErrorCodes.VALIDATION_ERROR,
      formatValidationErrors(errors.array()),
    );
  }
  next();
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError('Yetkilendirme token\'ı gerekli', 401, ErrorCodes.UNAUTHORIZED);
  }

  const token = authHeader.slice(7);

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    throw new AppError('Geçersiz veya süresi dolmuş token', 401, ErrorCodes.UNAUTHORIZED);
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AppError('Kimlik doğrulaması gerekli', 401, ErrorCodes.UNAUTHORIZED);
    }

    if (!roles.includes(req.user.role)) {
      throw new AppError('Bu işlem için yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
    }

    next();
  };
}
