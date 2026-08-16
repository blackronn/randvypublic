import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from '@/constants/theme';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'randvy.theme';

type ThemeContextValue = {
  colors: ThemeColors;
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Only a handful of screens (see docs/i18n-screen-inventory.md) have actually
// been migrated to consume `useTheme()` — most still import the old static
// `colors` export, which is always the light palette. Until every screen is
// migrated, letting resolvedTheme actually go dark (e.g. for anyone with the
// OS set to dark mode, which used to happen by default via 'system') puts a
// dark root background behind screens that render light-only content — the
// "dark mode bozuk" bug. Force light here; flip this back to the real logic
// once the full screen migration (theme + i18n) is done.
const FORCE_LIGHT_UNTIL_MIGRATION_DONE = true;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    if (FORCE_LIGHT_UNTIL_MIGRATION_DONE) return;
    void SecureStore.getItemAsync(STORAGE_KEY).then((stored) => {
      if (stored === 'light' || stored === 'dark' || stored === 'system') setPreferenceState(stored);
    });
  }, []);

  const setPreference = useCallback(async (next: ThemePreference) => {
    setPreferenceState(next);
    await SecureStore.setItemAsync(STORAGE_KEY, next);
  }, []);

  const resolvedTheme: ResolvedTheme = FORCE_LIGHT_UNTIL_MIGRATION_DONE
    ? 'light'
    : preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;
  const value = useMemo<ThemeContextValue>(() => ({
    colors: resolvedTheme === 'dark' ? darkColors : lightColors,
    preference,
    resolvedTheme,
    setPreference,
  }), [preference, resolvedTheme, setPreference]);

  // Durum çubuğu stili tek yerden yönetilir (`StatusBarBackdrop`): çubuğun
  // arkası her ekranda koyu yeşile boyandığı için ikonlar daima açık renk.
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
