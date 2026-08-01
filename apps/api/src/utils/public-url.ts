import { AppError, ErrorCodes } from './errors.js';

function railwayPublicApiUrl(): string | null {
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN?.trim().toLowerCase();
  if (!domain || !/^[a-z0-9.-]+\.up\.railway\.app$/.test(domain)) return null;
  return `https://${domain}`;
}

export function getTrustedApiBaseUrl(): string {
  const explicit = process.env.API_URL?.trim();
  let configured = explicit;

  // Railway'de development NODE_ENV veya eski localhost API_URL kalmis olsa
  // bile public callback/checkout adresi localhost olamaz. Railway'nin kendi
  // inject ettigi domain yalnizca bu hatali/eksik durumda guvenli fallback'tir.
  try {
    const explicitUrl = explicit ? new URL(explicit) : null;
    const isLocalhost = explicitUrl
      && (explicitUrl.hostname === 'localhost' || explicitUrl.hostname === '127.0.0.1');
    if (!explicit || isLocalhost) configured = railwayPublicApiUrl() ?? explicit;
  } catch {
    // Gecersiz explicit deger asagidaki ana dogrulamada reddedilir.
  }

  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new AppError('API_URL ayari eksik', 503, ErrorCodes.SERVICE_UNAVAILABLE);
    }
    return 'http://localhost:4000';
  }

  try {
    const url = new URL(configured);
    const protocolAllowed = process.env.NODE_ENV === 'production'
      ? url.protocol === 'https:'
      : url.protocol === 'https:' || url.protocol === 'http:';
    if (
      !protocolAllowed
      || url.username
      || url.password
      || url.search
      || url.hash
    ) throw new Error('unsafe API URL');
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    throw new AppError('API_URL ayari gecersiz', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
}

export function getTrustedWebBaseUrl(): string {
  const configured = process.env.APP_URL?.trim() || 'https://randvy.com';
  try {
    const url = new URL(configured);
    const isLocalDev = process.env.NODE_ENV !== 'production'
      && url.protocol === 'http:'
      && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (
      !(url.protocol === 'https:' || isLocalDev)
      || url.username
      || url.password
      || url.search
      || url.hash
    ) throw new Error('unsafe web URL');
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    throw new AppError('APP_URL ayari gecersiz', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
}
