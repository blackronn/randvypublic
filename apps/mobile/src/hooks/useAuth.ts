import { useAuthStore } from '@/stores/auth.store';

export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);
  const updateUser = useAuthStore((s) => s.updateUser);
  const hydrate = useAuthStore((s) => s.hydrate);

  const isBusinessOwner = user?.role === 'BUSINESS_OWNER';

  return {
    user,
    isAuthenticated,
    isHydrated,
    isLoading,
    isBusinessOwner,
    login,
    logout,
    updateUser,
    hydrate,
  };
}
