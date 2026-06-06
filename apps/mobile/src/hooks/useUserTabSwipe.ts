/**
 * User-tabs (müşteri) için role-aware swipe sırası.
 * _layout.tsx'teki gösterim mantığıyla aynı: misafir/customer/business kullanıcı
 * farklı tab seti görür.
 */
import { useAuthStore } from '@/stores/auth.store';

const ROUTES: Record<string, string> = {
  index: '/(tabs)',
  search: '/(tabs)/search',
  appointments: '/(tabs)/appointments',
  notifications: '/(tabs)/notifications',
  profile: '/(tabs)/profile',
};

export function useUserTabSwipe() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);

  const guest = !isAuthenticated;
  const isBusinessUser = role === 'BUSINESS_OWNER' || role === 'STAFF';

  // _layout.tsx ile aynı tab gösterim mantığı:
  //  - misafir: index, search, profile (giriş)
  //  - customer: index, search, appointments, notifications, profile
  //  - business: index, search, business-tab (business-tab swipe dışında — panel'e atlatıyor)
  let tabs: string[];
  if (guest) tabs = ['index', 'search', 'profile'];
  else if (isBusinessUser) tabs = ['index', 'search']; // business-tab swipe'a dahil değil
  else tabs = ['index', 'search', 'appointments', 'notifications', 'profile'];

  return { tabs, routes: ROUTES };
}
