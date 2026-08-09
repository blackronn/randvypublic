'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n, { LOCALE_STORAGE_KEY, type AppLocale } from '@/i18n';

export type ThemePreference = 'light' | 'dark' | 'system';
type Preferences = {
  locale: AppLocale; setLocale: (locale: AppLocale) => void;
  theme: ThemePreference; setTheme: (theme: ThemePreference) => void;
};
const Context = createContext<Preferences | null>(null);

// Only a couple of pages/components actually consume translated strings or
// dark-mode-aware styling — most of the site is still hardcoded Turkish /
// light-only. Letting a returning visitor's stored 'dark' or 'en' preference
// (or OS dark mode, previously the 'system' default) apply site-wide mixes
// translated/dark-aware bits with hardcoded Turkish/light everywhere else.
// Force light/tr until the full page migration is done; re-enable the
// commented logic below afterwards.
const FORCE_LIGHT_TR_UNTIL_MIGRATION_DONE = true;

function applyTheme(theme: ThemePreference) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>('tr');
  const [theme, setThemeState] = useState<ThemePreference>('system');

  useEffect(() => {
    if (FORCE_LIGHT_TR_UNTIL_MIGRATION_DONE) {
      applyTheme('light');
      void i18n.changeLanguage('tr');
      return;
    }
    const htmlLocale = document.documentElement.lang === 'en' ? 'en' : 'tr';
    const storedTheme = document.documentElement.dataset.theme;
    setLocaleState(htmlLocale);
    void i18n.changeLanguage(htmlLocale);
    if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system') setThemeState(storedTheme);
  }, []);

  useEffect(() => {
    if (FORCE_LIGHT_TR_UNTIL_MIGRATION_DONE) return;
    if (theme !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const listener = () => applyTheme('system');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [theme]);

  const setLocale = useCallback((next: AppLocale) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
    document.documentElement.lang = next;
    setLocaleState(next);
    void i18n.changeLanguage(next);
  }, []);
  const setTheme = useCallback((next: ThemePreference) => {
    localStorage.setItem('randvy.theme', next);
    setThemeState(next);
    applyTheme(next);
  }, []);
  const value = useMemo(() => ({ locale, setLocale, theme, setTheme }), [locale, setLocale, theme, setTheme]);

  return <Context.Provider value={value}><I18nextProvider i18n={i18n}>{children}</I18nextProvider></Context.Provider>;
}

export function usePreferences() {
  const context = useContext(Context);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
}
