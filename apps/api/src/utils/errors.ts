import type { NextFunction, Request, Response } from 'express';
import type { ValidationError } from 'express-validator';

export const ErrorCodes = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  CONFLICT: 'CONFLICT',
  BAD_REQUEST: 'BAD_REQUEST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  APP_UPDATE_REQUIRED: 'APP_UPDATE_REQUIRED',
  APP_MAINTENANCE: 'APP_MAINTENANCE',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: ErrorCode = ErrorCodes.INTERNAL_ERROR,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next);
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  message: string | null = null,
): void {
  res.status(statusCode).json({
    success: true,
    data,
    error: null,
    message,
  });
}

export function globalErrorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err.name === 'MulterError') {
    const uploadError = err as Error & { code?: string };
    res.status(uploadError.code === 'LIMIT_FILE_SIZE' ? 413 : 422).json({
      success: false,
      data: null,
      error: ErrorCodes.VALIDATION_ERROR,
      message: uploadError.code === 'LIMIT_FILE_SIZE'
        ? 'Dosya boyutu izin verilen sınırı aşıyor'
        : 'Dosya yükleme isteği geçersiz',
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      data: null,
      error: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  console.error('[api] Beklenmeyen hata:', err);
  res.status(500).json({
    success: false,
    data: null,
    error: ErrorCodes.INTERNAL_ERROR,
    message: process.env.NODE_ENV === 'production' ? 'Sunucu hatası' : err.message,
  });
}

export function formatValidationErrors(errors: ValidationError[]): unknown[] {
  return errors.map((e) => ({
    field: 'path' in e ? String(e.path) : e.type,
    message: e.msg,
  }));
}
