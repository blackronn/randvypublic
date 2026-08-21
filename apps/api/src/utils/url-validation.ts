import { isProductionRuntime } from './runtime-env.js';
function configuredOrigin(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

export function isAllowedStoredImageUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let candidate: URL;
  try {
    candidate = new URL(value);
  } catch {
    return false;
  }

  if (candidate.username || candidate.password || candidate.search || candidate.hash) return false;
  if (candidate.protocol !== 'https:' && candidate.protocol !== 'http:') return false;

  const r2Base = configuredOrigin(process.env.R2_PUBLIC_URL);
  if (r2Base && candidate.origin === r2Base.origin) {
    const prefix = `${r2Base.pathname.replace(/\/+$/, '')}/uploads/`;
    return candidate.pathname.startsWith(prefix);
  }

  const apiBase = configuredOrigin(process.env.API_URL);
  if (apiBase && candidate.origin === apiBase.origin && candidate.pathname.startsWith('/uploads/')) {
    return true;
  }

  return !isProductionRuntime()
    && candidate.protocol === 'http:'
    && (candidate.hostname === 'localhost' || candidate.hostname === '127.0.0.1')
    && candidate.pathname.startsWith('/uploads/');
}
