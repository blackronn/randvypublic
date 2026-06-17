export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'https://randvyapi-production.up.railway.app'
).replace(/\/+$/, ''); // sondaki slash(lar)ı temizle — `${API_URL}/api/...` çift slash (//api) olmasın
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://randvy.com';

/**
 * Resolves backend image URLs:
 * - Relative paths (/uploads/x) → prepended with API_URL
 * - Absolute URLs returned as-is
 */
export function resolveImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  // Ölü/eski localhost URL'leri (GCS öncesi yüklemeler) → placeholder göster,
  // tarayıcıda "mixed content / connection refused" hatası verme.
  if (url.includes('localhost') || url.includes('127.0.0.1')) return undefined;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${API_URL}${url}`;
  return url;
}
