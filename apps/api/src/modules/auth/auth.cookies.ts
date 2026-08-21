import type { Request, Response } from 'express';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { isProductionRuntime } from '../../utils/runtime-env.js';

const PROD_ACCESS_COOKIE = '__Host-randvy_access';
const PROD_REFRESH_COOKIE = '__Secure-randvy_refresh';
const DEV_ACCESS_COOKIE = 'randvy_access';
const DEV_REFRESH_COOKIE = 'randvy_refresh';
// Gecis doneminde hem dogrudan API hem de ayni-origin /backend proxy akisini destekler.
const REFRESH_COOKIE_PATH = '/';

// Railway tespiti artik tek yerde (runtime-env.ts); burada ayri bir kopya
// tutulmuyordu diye odeme/hata/allowlist kodlari ayni tuzaga dusmustu.
const isProduction = isProductionRuntime();
export const ACCESS_COOKIE = isProduction ? PROD_ACCESS_COOKIE : DEV_ACCESS_COOKIE;
export const REFRESH_COOKIE = isProduction ? PROD_REFRESH_COOKIE : DEV_REFRESH_COOKIE;

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(header.split(';').flatMap((part) => {
    const separator = part.indexOf('=');
    if (separator < 1) return [];
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try {
      return [[key, decodeURIComponent(value)]];
    } catch {
      return [[key, value]];
    }
  }));
}

function browserCookieOptions(path: string, maxAge?: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    // Tarayici API istekleri web/admin alan adindaki /backend proxy'sinden gelir.
    sameSite: 'lax' as const,
    path,
    ...(maxAge === undefined ? {} : { maxAge }),
  };
}

function tokenMaxAge(token: string, fallbackMs: number): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      exp?: number;
    };
    if (typeof payload.exp === 'number') {
      return Math.max(0, payload.exp * 1000 - Date.now());
    }
  } catch {
    // JWT suresi okunamazsa cookie icin guvenli, kisa fallback kullanilir.
  }
  return fallbackMs;
}

export function isBrowserAuthClient(req: Request): boolean {
  const client = req.get('x-randvy-client')?.toLowerCase();
  return client === 'web' || client === 'admin';
}

export function readAccessCookie(req: Request): string | null {
  return parseCookies(req.headers.cookie)[ACCESS_COOKIE] ?? null;
}

export function readRefreshCookie(req: Request): string | null {
  return parseCookies(req.headers.cookie)[REFRESH_COOKIE] ?? null;
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string },
): void {
  res.cookie(
    ACCESS_COOKIE,
    tokens.accessToken,
    browserCookieOptions('/', tokenMaxAge(tokens.accessToken, 15 * 60 * 1000)),
  );
  res.cookie(
    REFRESH_COOKIE,
    tokens.refreshToken,
    browserCookieOptions(REFRESH_COOKIE_PATH, tokenMaxAge(tokens.refreshToken, 7 * 24 * 60 * 60 * 1000)),
  );
}

export function clearAuthCookies(res: Response): void {
  const access = browserCookieOptions('/');
  const refresh = browserCookieOptions(REFRESH_COOKIE_PATH);
  res.clearCookie(ACCESS_COOKIE, access);
  res.clearCookie(REFRESH_COOKIE, refresh);
}

function trustedOrigins(): Set<string> {
  return new Set([
    'https://randvy.com',
    'https://www.randvy.com',
    'http://localhost:3000',
    'http://localhost:3001',
    ...(process.env.CORS_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean),
  ]);
}

export function assertTrustedBrowserOrigin(req: Request): void {
  const origin = req.get('origin');
  const allowedPreview = origin ? /^https:\/\/randvy-[a-z0-9-]+\.vercel\.app$/i.test(origin) : false;
  if (!origin || (!trustedOrigins().has(origin) && !allowedPreview)) {
    throw new AppError('Gecersiz istek kaynagi', 403, ErrorCodes.FORBIDDEN);
  }
}
