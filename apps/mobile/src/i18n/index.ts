import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as SecureStore from 'expo-secure-store';
import { enUS, tr } from 'date-fns/locale';
import { resources } from './resources';

export type AppLocale = 'tr' | 'en';
const STORAGE_KEY = 'randvy.locale';

// Only ~4 of 55 screens actually use useTranslation() — the rest are hardcoded
// Turkish. Letting locale flip to 'en' (by device language or a previously
// stored preference) mixes English on those 4 screens with hardcoded Turkish
// everywhere else. Force 'tr' until the full screen migration
// (docs/i18n-screen-inventory.md) is done; re-enable deviceLocale()/stored
// preference afterwards.
const FORCE_TR_UNTIL_MIGRATION_DONE = true;

// Keep locale detection JavaScript-only so language infrastructure remains
// compatible with existing OTA-enabled binaries. Native expo-localization can
// be introduced later together with a new store build if it is ever needed.
const deviceLocale = (): AppLocale => {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
  return locale.startsWith('en') ? 'en' : 'tr';
};

void i18n.use(initReactI18next).init({
  resources,
  lng: FORCE_TR_UNTIL_MIGRATION_DONE ? 'tr' : deviceLocale(),
  fallbackLng: 'tr',
  defaultNS: 'common',
  ns: ['common', 'business', 'appointment', 'package'],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

export async function hydrateLocale() {
  if (FORCE_TR_UNTIL_MIGRATION_DONE) {
    await i18n.changeLanguage('tr');
    return 'tr' as const;
  }
  const stored = await SecureStore.getItemAsync(STORAGE_KEY);
  const locale: AppLocale = stored === 'tr' || stored === 'en' ? stored : deviceLocale();
  await i18n.changeLanguage(locale);
  return locale;
}

export async function setAppLocale(locale: AppLocale) {
  await SecureStore.setItemAsync(STORAGE_KEY, locale);
  await i18n.changeLanguage(locale);
}

export function getAppLocale(): AppLocale { return i18n.resolvedLanguage === 'en' ? 'en' : 'tr'; }
export function getDateFnsLocale(locale: AppLocale = getAppLocale()) { return locale === 'en' ? enUS : tr; }
export function formatCurrency(value: number, currency = 'TRY', locale: AppLocale = getAppLocale()) {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'tr-TR', { style: 'currency', currency }).format(value);
}
export function formatDateTime(value: Date | number | string, options?: Intl.DateTimeFormatOptions, locale: AppLocale = getAppLocale()) {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'tr-TR', options).format(new Date(value));
}

export default i18n;
