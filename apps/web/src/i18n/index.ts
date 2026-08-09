import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enUS, tr } from 'date-fns/locale';
import { resources } from './resources';

export type AppLocale = 'tr' | 'en';
export const LOCALE_STORAGE_KEY = 'randvy.locale';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources, lng: 'tr', fallbackLng: 'tr', defaultNS: 'common',
    ns: ['common', 'business', 'appointment', 'package', 'about'],
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
}

export function getDateFnsLocale(locale: AppLocale) { return locale === 'en' ? enUS : tr; }
export function formatCurrency(value: number, currency = 'TRY', locale: AppLocale = 'tr') {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'tr-TR', { style: 'currency', currency }).format(value);
}
export function formatDateTime(value: Date | number | string, options?: Intl.DateTimeFormatOptions, locale: AppLocale = 'tr') {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'tr-TR', options).format(new Date(value));
}

export default i18n;
