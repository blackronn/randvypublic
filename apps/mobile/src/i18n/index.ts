import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { enUS, tr } from 'date-fns/locale';
import { resources } from './resources';

export type AppLocale = 'tr' | 'en';
const STORAGE_KEY = 'randvy.locale';

const deviceLocale = (): AppLocale => getLocales()[0]?.languageCode === 'en' ? 'en' : 'tr';

void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLocale(),
  fallbackLng: 'tr',
  defaultNS: 'common',
  ns: ['common', 'business', 'appointment', 'package'],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

export async function hydrateLocale() {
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
