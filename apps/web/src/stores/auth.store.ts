'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  clearAuth,
  getToken,
  setToken,
  setRefreshToken,
  setStoredUser,
} from '@/lib/auth-storage';
import type { User } from '@/types';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isHydrated: boolean;
  setAuth: (data: { user: User; accessToken: string; refreshToken: string }) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setHydrated: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isHydrated: false,
      setAuth: ({ user, accessToken, refreshToken }) => {
        setToken(accessToken);
        setRefreshToken(refreshToken);
        setStoredUser(user);
        set({ user, accessToken, refreshToken });
      },
      setUser: (user) => {
        setStoredUser(user);
        set({ user });
      },
      logout: () => {
        clearAuth();
        set({ user: null, accessToken: null, refreshToken: null });
      },
      setHydrated: () => set({ isHydrated: true }),
    }),
    {
      name: 'appointly-auth',
      onRehydrateStorage: () => (state) => {
        // Eski cookies ile localstorage sync — token cookie'sini güncelle
        if (state?.accessToken) setToken(state.accessToken);
        if (state?.refreshToken) setRefreshToken(state.refreshToken);
        state?.setHydrated();
      },
    },
  ),
);

export function isAuthenticated() {
  return !!getToken();
}
