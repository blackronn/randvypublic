const SESSION_COOKIE = 'randvy_admin_session';
const LEGACY_TOKEN_KEY = 'appointly_admin_token';

export function purgeLegacyToken() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LEGACY_TOKEN_KEY}=; path=/; max-age=0; SameSite=Strict${secure}`;
}

export function setSessionMarker() {
  if (typeof window === 'undefined') return;
  purgeLegacyToken();
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SESSION_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`;
}

export function clearToken() {
  if (typeof window === 'undefined') return;
  purgeLegacyToken();
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`;
}
