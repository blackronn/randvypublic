import { AppError, ErrorCodes } from '../../utils/errors.js';

export interface TamiConfig {
  apiBaseUrl: string;
  portalBaseUrl: string;
  merchantNumber: string;
  terminalNumber: string;
  secretKey: string;
  jwkKid: string;
  jwkKey: string;
}

function requireEnv(env: NodeJS.ProcessEnv, key: string) {
  const value = env[key];
  if (!value || !value.trim()) {
    throw new AppError(`${key} ayari eksik`, 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return value.trim();
}

function requireHttpsUrl(value: string, key: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AppError(`${key} gecersiz`, 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  if (url.protocol !== 'https:') {
    throw new AppError(`${key} https olmali`, 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return url.toString().replace(/\/$/, '');
}

export function getTamiConfig(env: NodeJS.ProcessEnv = process.env): TamiConfig {
  return {
    apiBaseUrl: requireHttpsUrl(requireEnv(env, 'TAMI_API_BASE_URL'), 'TAMI_API_BASE_URL'),
    portalBaseUrl: requireHttpsUrl(requireEnv(env, 'TAMI_PORTAL_BASE_URL'), 'TAMI_PORTAL_BASE_URL'),
    merchantNumber: requireEnv(env, 'TAMI_MERCHANT_NUMBER'),
    terminalNumber: requireEnv(env, 'TAMI_TERMINAL_NUMBER'),
    secretKey: requireEnv(env, 'TAMI_SECRET_KEY'),
    jwkKid: requireEnv(env, 'TAMI_JWK_KID'),
    jwkKey: requireEnv(env, 'TAMI_JWK_K'),
  };
}
