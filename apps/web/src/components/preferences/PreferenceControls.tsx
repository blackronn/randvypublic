'use client';
import { useTranslation } from 'react-i18next';
import { usePreferences, type ThemePreference } from '@/components/providers/PreferencesProvider';

export function PreferenceControls({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation('common');
  const { locale, setLocale, theme, setTheme } = usePreferences();
  return (
    <div className={compact ? 'grid gap-3 p-3' : 'flex items-center gap-2'}>
      <label className="sr-only" htmlFor={`locale-${compact}`}>{t('language')}</label>
      <select id={`locale-${compact}`} value={locale} onChange={(e) => setLocale(e.target.value as 'tr' | 'en')} className="h-9 rounded-md border border-border bg-surface-card px-2 text-sm text-ink">
        <option value="tr">TR</option><option value="en">EN</option>
      </select>
      <label className="sr-only" htmlFor={`theme-${compact}`}>{t('theme')}</label>
      <select id={`theme-${compact}`} value={theme} onChange={(e) => setTheme(e.target.value as ThemePreference)} className="h-9 rounded-md border border-border bg-surface-card px-2 text-sm text-ink">
        <option value="system">{t('system')}</option><option value="light">{t('light')}</option><option value="dark">{t('dark')}</option>
      </select>
    </div>
  );
}
