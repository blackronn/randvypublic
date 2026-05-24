/** Misafir (giriş yapmamış) kullanıcının erişebileceği rotalar */

const GUEST_TAB_SCREENS = new Set(['index', 'search', 'profile']);

const PROTECTED_TAB_SCREENS = new Set(['appointments', 'notifications', 'business-tab']);

export function isGuestAllowedSegments(segments: string[]): boolean {
  const root = segments[0];
  if (!root) return true;
  if (root === '(auth)') return true;
  if (root === 'business') return true;
  if (root === '(tabs)') {
    const tab = segments[1];
    if (!tab || GUEST_TAB_SCREENS.has(tab)) return true;
    return false;
  }
  return false;
}

export function getGuestAuthRedirect(segments: string[]): '/(auth)/login' | null {
  const root = segments[0];
  if (root === 'business-panel' || root === 'appointment' || root === '(business-panel)') {
    return '/(auth)/login';
  }
  if (root === '(tabs)' && segments[1] && PROTECTED_TAB_SCREENS.has(segments[1])) {
    return '/(auth)/login';
  }
  return null;
}
