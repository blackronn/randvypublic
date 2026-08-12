'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  clearAuth,
  hasSessionMarker,
  purgeLegacyTokens,
  setSessionMarker,
  setStoredUser,
} from '@/lib/auth-storage';
import type { User } from '@/types';

interface AuthState {
  user: User | null;
  isHydrated: boolean;
  isSessionValidated: boolean;
  setAuth: (data: { user: User }) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setHydrated: () => void;
  setSessionValidated: (validated: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isHydrated: false,
      isSessionValidated: false,
      setAuth: ({ user }) => {
        setSessionMarker();
        setStoredUser(user);
        set({ user, isSessionValidated: true });
      },
      setUser: (user) => {
        setStoredUser(user);
        set({ user });
      },
      logout: () => {
        clearAuth();
        set({ user: null, isSessionValidated: true });
      },
      setHydrated: () => set({ isHydrated: true }),
      setSessionValidated: (validated) => set({ isSessionValidated: validated }),
    }),
    {
      name: 'appointly-auth',
      merge: (persisted, current) => {
        const stored = persisted as { user?: User | null } | undefined;
        return { ...current, user: stored?.user ?? null };
      },
      onRehydrateStorage: () => (state) => {
        purgeLegacyTokens();
        if (state?.user) setSessionMarker();
        state?.setSessionValidated(!state.user);
        state?.setHydrated();
      },
    },
  ),
);

export function isAuthenticated() {
  return hasSessionMarker();
}
