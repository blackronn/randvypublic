import jwt from 'jsonwebtoken';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { isProductionRuntime } from '../../utils/runtime-env.js';

function requireJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('JWT_SECRET ayari eksik', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return secret;
}

export function isAllowedReturnTarget(raw: string) {
  const value = raw.trim();
  const lower = value.toLowerCase();
  if (
    lower.startsWith('randvy://') ||
    lower.startsWith('appointly://') ||
    (!isProductionRuntime()
      && (lower.startsWith('exp://') || lower.startsWith('exp+')))
  ) {
    return true;
  }

  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && (url.hostname === 'randvy.com' || url.hostname.endsWith('.randvy.com'))) {
      return true;
    }
    if (
      !isProductionRuntime()
      && url.protocol === 'http:'
      && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function createSubscriptionReturnState(input: {
  attemptId: string;
  returnTarget: string;
}): string {
  if (!isAllowedReturnTarget(input.returnTarget)) {
    throw new AppError('Return target gecersiz', 400, ErrorCodes.BAD_REQUEST);
  }

  return jwt.sign(
    { attemptId: input.attemptId, returnTarget: input.returnTarget },
    requireJwtSecret(),
    { expiresIn: '20m' } as jwt.SignOptions,
  );
}

export function verifySubscriptionReturnState(token: string): {
  attemptId: string;
  returnTarget: string;
} {
  const decoded = jwt.verify(token, requireJwtSecret()) as {
    attemptId?: string;
    returnTarget?: string;
  };

  if (!decoded.attemptId || !decoded.returnTarget || !isAllowedReturnTarget(decoded.returnTarget)) {
    throw new AppError('Return state gecersiz', 400, ErrorCodes.BAD_REQUEST);
  }

  return {
    attemptId: decoded.attemptId,
    returnTarget: decoded.returnTarget,
  };
}
