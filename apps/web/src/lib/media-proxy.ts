import { R2_IMAGE_HOST } from './resolve-url';

const ALLOWED_ROOTS = new Set(['uploads', 'categories']);

export function getR2ObjectUrl(path: string[]): string | null {
  if (path.length < 2 || !ALLOWED_ROOTS.has(path[0])) return null;
  if (path.some((segment) => !segment || segment === '.' || segment === '..' || /[\\/]/.test(segment))) {
    return null;
  }
  return `https://${R2_IMAGE_HOST}/${path.map(encodeURIComponent).join('/')}`;
}
