export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'https://randvy-api-84999502891.europe-west10.run.app';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';

/**
 * Resolves backend image URLs:
 * - Relative paths (/uploads/x) → prepended with API_URL
 * - Absolute URLs returned as-is
 */
export function resolveImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${API_URL}${url}`;
  return url;
}
