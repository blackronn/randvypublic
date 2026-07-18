/**
 * User-tabs (müşteri) için role-aware swipe sırası.
 * _layout.tsx'teki gösterim mantığıyla aynı: misafir/customer/business kullanıcı
 * farklı tab seti görür.
 */
import { useAuthStore } from '@/stores/auth.store';
import type { Feather } from '@expo/vector-icons';

const ROUTES: Record<string, string> = {
  index: '/(tabs)',
  search: '/(tabs)/search',
  appointments: '/(tabs)/appointments',
  notifications: '/(tabs)/notifications',
  profile: '/(tabs)/profile',
};

// Swipe peek hint için sekme adı + ikon eşlemesi (parmakla sürüklerken yan ekranı tanıt)
export const USER_TAB_HINTS: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  index: { label: 'Keşfet', icon: 'compass' },
  search: { label: 'Ara', icon: 'search' },
  appointments: { label: 'Randevularım', icon: 'calendar' },
  notifications: { label: 'Bildirimler', icon: 'bell' },
  profile: { label: 'Profil', icon: 'user' },
};

export const PANEL_TAB_HINTS: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  index: { label: 'Bugün', icon: 'sun' },
  calendar: { label: 'Takvim', icon: 'calendar' },
  musteriler: { label: 'Müşteriler', icon: 'users' },
  menu: { label: 'Menü', icon: 'menu' },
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
  else if (isBusinessUser) tabs = ['index', 'search', 'appointments']; // business-tab swipe'a dahil değil
  else tabs = ['index', 'search', 'appointments', 'notifications', 'profile'];

  return { tabs, routes: ROUTES };
}
