/**
 * useTabRouter — User-tabs (PagerView tabanlı) için tab navigation context.
 * Mevcut router.push('/(tabs)/search') çağrıları doğrudan çalışmaz çünkü (tabs)
 * artık tek bir route (PagerView içeride). Bu hook context'e setPage çağrısı
 * göndermek için kullanılır.
 */
import { createContext, useContext } from 'react';

export type UserTab = 'index' | 'search' | 'appointments' | 'notifications' | 'profile' | 'business-tab';

export const USER_TAB_INDEX: Record<UserTab, number> = {
  index: 0,
  search: 1,
  appointments: 2,
  notifications: 3,
  profile: 4,
  'business-tab': 5,
};

export interface TabRouterContextValue {
  goTo: (tab: UserTab) => void;
  current: UserTab;
}

export const TabRouterContext = createContext<TabRouterContextValue | null>(null);

export function useTabRouter(): TabRouterContextValue {
  const ctx = useContext(TabRouterContext);
  if (!ctx) {
    // Henüz provider altında değiliz (örn. root layout) → no-op fallback.
    return {
      goTo: () => {
        if (__DEV__) console.warn('useTabRouter: provider yok, goTo no-op');
      },
      current: 'index',
    };
  }
  return ctx;
}
