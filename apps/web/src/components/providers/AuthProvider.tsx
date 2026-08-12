'use client';
import { useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuthStore } from '@/stores/auth.store';
import { api, unwrap } from '@/lib/api';
import {
  AUTH_INVALIDATED_EVENT,
  validatePersistedSession,
} from '@/lib/auth-session';
import type { User } from '@/types';

/**
 * Auth state hydration helper. Zustand persist already loads from localStorage,
 * Sunucudaki HttpOnly oturumu doğrular; middleware cookie'si yalnızca yönlendirme ipucudur.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const setSessionValidated = useAuthStore((s) => s.setSessionValidated);
  const validated = useRef(false);

  useEffect(() => {
    const invalidate = () => logout();
    window.addEventListener(AUTH_INVALIDATED_EVENT, invalidate);
    return () => window.removeEventListener(AUTH_INVALIDATED_EVENT, invalidate);
  }, [logout]);

  useEffect(() => {
    if (!isHydrated || !user || validated.current) return;
    validated.current = true;

    void validatePersistedSession({
      fetchMe: () => api.get<{ data: User }>('/api/auth/me').then(unwrap),
      isValid: (serverUser) => serverUser.isActive !== false,
      shouldLogoutOnError: (error) => {
        if (!axios.isAxiosError(error)) return true;
        return error.response?.status === 401 || error.response?.status === 403;
      },
      setUser,
      logout,
      onSettled: () => setSessionValidated(true),
    });
  }, [isHydrated, user, setUser, logout, setSessionValidated]);

  return <>{children}</>;
}
