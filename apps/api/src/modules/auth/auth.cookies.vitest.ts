import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  assertTrustedBrowserOrigin,
  readAccessCookie,
  readRefreshCookie,
  setAuthCookies,
} from './auth.cookies.js';

function request(headers: Record<string, string>): Request {
  return {
    headers,
    get(name: string) {
      return headers[name.toLowerCase()];
    },
  } as Request;
}

describe('browser auth cookies', () => {
  it('reads access and refresh cookies without exposing them to client code', () => {
    const req = request({ cookie: `${ACCESS_COOKIE}=access-value; ${REFRESH_COOKIE}=refresh-value` });
    expect(readAccessCookie(req)).toBe('access-value');
    expect(readRefreshCookie(req)).toBe('refresh-value');
  });

  it('sets both tokens as HttpOnly cookies on their narrow paths', () => {
    const cookie = vi.fn();
    setAuthCookies({ cookie } as unknown as Response, {
      accessToken: 'invalid-jwt-access',
      refreshToken: 'invalid-jwt-refresh',
    });

    expect(cookie).toHaveBeenCalledWith(ACCESS_COOKIE, 'invalid-jwt-access', expect.objectContaining({
      httpOnly: true,
      path: '/',
    }));
    expect(cookie).toHaveBeenCalledWith(REFRESH_COOKIE, 'invalid-jwt-refresh', expect.objectContaining({
      httpOnly: true,
      path: '/',
    }));
  });

  it('rejects cookie-auth mutations from an untrusted origin', () => {
    expect(() => assertTrustedBrowserOrigin(request({ origin: 'https://evil.example' }))).toThrow();
    expect(() => assertTrustedBrowserOrigin(request({ origin: 'https://randvy.com' }))).not.toThrow();
  });
});

describe('Railway production cookies', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('sets Secure host cookies when Railway does not define NODE_ENV', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('RAILWAY_PROJECT_ID', 'railway-project');
    vi.resetModules();
    const productionCookies = await import('./auth.cookies.js');
    const cookie = vi.fn();

    productionCookies.setAuthCookies({ cookie } as unknown as Response, {
      accessToken: 'invalid-jwt-access',
      refreshToken: 'invalid-jwt-refresh',
    });

    expect(productionCookies.ACCESS_COOKIE).toBe('__Host-randvy_access');
    expect(cookie).toHaveBeenCalledWith(
      productionCookies.ACCESS_COOKIE,
      'invalid-jwt-access',
      expect.objectContaining({ secure: true, sameSite: 'lax' }),
    );
  });
});
