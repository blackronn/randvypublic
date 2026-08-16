import clsx, { type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(price: number | null | undefined, currency = '₺') {
  if (price == null) return '—';
  return `${currency}${price.toLocaleString('tr-TR')}`;
}

export function formatPriceRange(price: number | null | undefined, maxPrice?: number | null, currency = '₺') {
  const minimum = formatPrice(price, currency);
  if (maxPrice == null || maxPrice === price) return minimum;
  return `${minimum} – ${formatPrice(maxPrice, currency)}`;
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} dk`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}

/**
 * API hatasından kullanıcıya gösterilecek mesajı çıkarır.
 * Sunucu Türkçe bir `message` döndüyse onu, yoksa verilen yedeği kullanır.
 */
export function apiMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { data?: { message?: string; error?: string } } })
    ?.response;
  return response?.data?.message ?? response?.data?.error ?? fallback;
}

export function initialsFromName(name?: string | null) {
  if (!name) return '';
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
