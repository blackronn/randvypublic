import type { NextFunction, Request, Response } from 'express';
import type { ValidationError } from 'express-validator';
import { isProductionRuntime } from './runtime-env.js';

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

/**
 * Postgres/Prisma es zamanlilik catismasi mi?
 *
 * P2034  — Prisma: "Transaction failed due to a write conflict or a deadlock"
 * 40001  — Postgres: serialization_failure (Serializable seviyesinde cakisma)
 * 40P01  — Postgres: deadlock_detected
 *
 * Prisma bu kodlari her surumde ayni sekilde sarmiyor; hem `code` alanina hem de
 * mesaj metnine bakiyoruz.
 */
export function isConcurrencyConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'P2034' || code === '40001' || code === '40P01') return true;
  return /\b(40001|40P01|write conflict|deadlock|could not serialize)\b/i.test(error.message);
}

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

  // Es zamanlilik catismasi kullanicinin hatasi degil, tekrar denenebilir bir
  // durum. Adisyon kesimi Serializable transaction kullaniyor; iki kasiyer ayni
  // anda islem yaptiginda cikan bu hata "Sunucu hatasi" olarak gorunuyor ve
  // isletmeci musteri kasada beklerken ne yapacagini bilmiyordu.
  if (isConcurrencyConflict(err)) {
    console.warn('[api] Es zamanlilik catismasi:', (err as Error).message);
    res.status(409).json({
      success: false,
      data: null,
      error: ErrorCodes.CONFLICT,
      message: 'İşlem aynı anda başka bir yerden değiştirildi. Lütfen tekrar deneyin.',
    });
    return;
  }

  console.error('[api] Beklenmeyen hata:', err);
  res.status(500).json({
    success: false,
    data: null,
    error: ErrorCodes.INTERNAL_ERROR,
    // Ham hata mesaji yalnizca gelistirmede disari cikar; uretim karari
    // runtime-env'den gelir ki yanlis NODE_ENV ile ic detay sizmasin.
    message: isProductionRuntime() ? 'Sunucu hatası' : err.message,
  });
}

export function formatValidationErrors(errors: ValidationError[]): unknown[] {
  return errors.map((e) => ({
    field: 'path' in e ? String(e.path) : e.type,
    message: e.msg,
  }));
}
