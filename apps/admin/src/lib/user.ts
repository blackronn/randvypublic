export interface CurrentUser {
  id?: string;
  email: string;
  firstName: string;
  lastName?: string;
  role: 'ADMIN' | 'BUSINESS_OWNER' | 'STAFF';
  businessId?: string; // fetched separately for BUSINESS_OWNER / STAFF
}

export function getCurrentUser(): CurrentUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('appointly_user');
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}

export function clearCurrentUser() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('appointly_user');
}
