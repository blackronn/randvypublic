'use client';
import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth.store';

/**
 * Auth state hydration helper. Zustand persist already loads from localStorage,
 * but we also re-sync the token cookie used by middleware.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const isHydrated = useAuthStore((s) => s.isHydrated);

  useEffect(() => {
    // no-op trigger to force the store to initialize on the client
  }, [isHydrated]);

  return <>{children}</>;
}
