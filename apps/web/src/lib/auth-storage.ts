// Kimlik token'lari yalnizca API'nin HttpOnly cookie'lerinde tutulur.
// Bu cookie hassas veri icermez; sadece Next middleware'in yonlendirme ipucudur.
const SESSION_COOKIE = 'randvy_session';
const LEGACY_TOKEN_KEY = 'appointly_token';
const LEGACY_REFRESH_KEY = 'appointly_refresh_token';
const USER_KEY = 'appointly_user';
const ZUSTAND_AUTH_KEY = 'appointly-auth';

export function setSessionMarker() {
  if (typeof window === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SESSION_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`;
}

export function hasSessionMarker(): boolean {
  if (typeof window === 'undefined') return false;
  return document.cookie.split(';').some((part) => part.trim().startsWith(`${SESSION_COOKIE}=`));
}

export function purgeLegacyTokens() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
  const persisted = localStorage.getItem(ZUSTAND_AUTH_KEY);
  if (persisted) {
    try {
      const parsed = JSON.parse(persisted) as { state?: Record<string, unknown> };
      if (parsed.state) {
        delete parsed.state.accessToken;
        delete parsed.state.refreshToken;
        localStorage.setItem(ZUSTAND_AUTH_KEY, JSON.stringify(parsed));
      }
    } catch {
      localStorage.removeItem(ZUSTAND_AUTH_KEY);
    }
  }
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LEGACY_TOKEN_KEY}=; path=/; max-age=0; SameSite=Strict${secure}`;
}

export function clearAuth() {
  if (typeof window === 'undefined') return;
  purgeLegacyTokens();
  localStorage.removeItem(USER_KEY);
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`;
}

export function getStoredUser<T = unknown>(): T | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setStoredUser(user: unknown) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}
