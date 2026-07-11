import { API_URL } from '@/services/api';
import { proxyRandvyR2Image } from './image-proxy-url';

/**
 * Relative path'leri (/uploads/...) absolute URL'e çevirir.
 * Zaten absolute URL ise (http/https) dokunmaz.
 */
export function resolveImageUrl(url?: string | null): string {
  if (!url) return '';

  // Zaten absolute URL
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // Eğer localhost URL'iyse ve biz farklı bir host kullanıyorsak, düzelt
    const localhostMatch = url.match(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)/);
    if (localhostMatch && API_URL && !API_URL.includes('localhost') && !API_URL.includes('127.0.0.1')) {
      // localhost URL'ini mevcut API_URL ile değiştir
      return `${API_URL}${localhostMatch[3]}`;
    }
    return proxyRandvyR2Image(url);
  }

  // Relative path → absolute URL
  if (url.startsWith('/')) {
    return `${API_URL}${url}`;
  }

  return url;
}
