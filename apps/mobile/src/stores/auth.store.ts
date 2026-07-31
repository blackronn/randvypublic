import { create } from 'zustand';
import * as Notifications from 'expo-notifications';
import { deleteSecureItem, getSecureItem, setSecureItem } from '@/utils/secure-storage';
import { resolveApiBaseUrl } from '@/utils/api-config';

const ACCESS_TOKEN_KEY = 'appointly_access_token';
const REFRESH_TOKEN_KEY = 'appointly_refresh_token';
const USER_KEY = 'appointly_user';
const PUSH_TOKEN_KEY = 'randvy_expo_push_token';

async function unregisterCurrentDevice(accessToken: string | null): Promise<void> {
  if (!accessToken) return;

  const pushToken = await getSecureItem(PUSH_TOKEN_KEY);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    let tokenRemoved = !pushToken;
    if (pushToken) {
      const removeResponse = await fetch(
        `${resolveApiBaseUrl()}/api/device-tokens/${encodeURIComponent(pushToken)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        },
      );
      tokenRemoved = removeResponse.ok;
    }

    const logoutResponse = await fetch(`${resolveApiBaseUrl()}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(pushToken ? { deviceToken: pushToken } : {}),
      signal: controller.signal,
    });

    if (!logoutResponse.ok && !tokenRemoved) {
      throw new Error(`REMOTE_LOGOUT_FAILED_${logoutResponse.status}`);
    }
  } finally {
    clearTimeout(timeout);
  }
}

export type UserRole = 'CUSTOMER' | 'BUSINESS_OWNER' | 'STAFF' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  isVerified?: boolean;
  mustChangePassword?: boolean;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isLoading: boolean;
  isHydrated: boolean;
  isAuthenticated: boolean;
  unreadNotifications: number;
  hydrate: () => Promise<void>;
  login: (payload: {
    user: AuthUser;
    accessToken: string;
    refreshToken: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: Partial<AuthUser>) => Promise<void>;
  setTokens: (accessToken: string, refreshToken?: string) => Promise<void>;
  setUnreadNotifications: (count: number) => void;
}

async function persistSession(
  user: AuthUser,
  accessToken: string,
  refreshToken: string,
): Promise<void> {
  await Promise.all([
    setSecureItem(ACCESS_TOKEN_KEY, accessToken),
    setSecureItem(REFRESH_TOKEN_KEY, refreshToken),
    setSecureItem(USER_KEY, JSON.stringify(user)),
  ]);
}

async function clearSession(): Promise<void> {
  await Promise.all([
    deleteSecureItem(ACCESS_TOKEN_KEY),
    deleteSecureItem(REFRESH_TOKEN_KEY),
    deleteSecureItem(USER_KEY),
  ]);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isLoading: false,
  isHydrated: false,
  isAuthenticated: false,
  unreadNotifications: 0,

  hydrate: async () => {
    try {
      const [accessToken, refreshToken, userJson] = await Promise.all([
        getSecureItem(ACCESS_TOKEN_KEY),
        getSecureItem(REFRESH_TOKEN_KEY),
        getSecureItem(USER_KEY),
      ]);

      if (accessToken && userJson) {
        const user = JSON.parse(userJson) as AuthUser;
        set({
          user,
          accessToken,
          refreshToken,
          isAuthenticated: true,
          isHydrated: true,
        });
      } else {
        set({ isHydrated: true });
      }
    } catch {
      set({ isHydrated: true });
    }
  },

  login: async ({ user, accessToken, refreshToken }) => {
    set({ isLoading: true });
    try {
      await persistSession(user, accessToken, refreshToken);
      set({
        user,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
      throw new Error('Oturum kaydedilemedi');
    }
  },

  logout: async () => {
    const accessToken = get().accessToken ?? (await getSecureItem(ACCESS_TOKEN_KEY));
    try {
      await unregisterCurrentDevice(accessToken);
    } catch {
      // Ağ olmasa bile kullanıcı cihazdaki oturumdan çıkabilmeli.
    }
    await clearSession();
    await Promise.allSettled([
      Notifications.dismissAllNotificationsAsync(),
      Notifications.setBadgeCountAsync(0),
    ]);
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      unreadNotifications: 0,
    });
  },

  updateUser: async (partial) => {
    const current = get().user;
    if (!current) return;
    const user = { ...current, ...partial };
    await setSecureItem(USER_KEY, JSON.stringify(user));
    set({ user });
  },

  setTokens: async (accessToken, refreshToken) => {
    await setSecureItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken) {
      await setSecureItem(REFRESH_TOKEN_KEY, refreshToken);
    }
    set({
      accessToken,
      ...(refreshToken ? { refreshToken } : {}),
    });
  },

  setUnreadNotifications: (count) => set({ unreadNotifications: count }),
}));
