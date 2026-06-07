import axios from 'axios';
import { API_URL } from './resolve-url';
import type { BusinessListItem } from '@/types';

/** Türkçe şehir/ilçe adı → URL-güvenli slug ("İstanbul" → "istanbul", "Şişli" → "sisli"). */
export function citySlug(s: string): string {
  return (s || '')
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface SeoCategory {
  id: string;
  name: string;
  slug: string;
}
export interface SeoLocation {
  city: string;
  districts: string[];
  count: number;
}

/** Tüm kategoriler (parent + children düzleştirilmiş, slug'lı). */
export async function fetchCategories(): Promise<SeoCategory[]> {
  try {
    const r = await axios.get(`${API_URL}/api/categories`, { timeout: 10000 });
    const raw: any[] = r.data?.data ?? r.data ?? [];
    const flat: SeoCategory[] = [];
    const seen = new Set<string>();
    const push = (c: any) => {
      if (c?.slug && !seen.has(c.slug)) {
        seen.add(c.slug);
        flat.push({ id: c.id, name: c.name, slug: c.slug });
      }
    };
    for (const c of raw) {
      push(c);
      for (const ch of c?.children ?? []) push(ch);
    }
    return flat;
  } catch {
    return [];
  }
}

/** Şehir + ilçe envanteri (popülerlik sırasıyla). */
export async function fetchLocations(city?: string): Promise<SeoLocation[]> {
  try {
    const r = await axios.get(`${API_URL}/api/businesses/locations`, {
      params: city ? { city } : {},
      timeout: 10000,
    });
    return (r.data?.data?.locations ?? r.data?.locations ?? []) as SeoLocation[];
  } catch {
    return [];
  }
}

/** İşletme listesi (kategori/şehir/ilçe filtreli). */
export async function fetchBusinessList(
  params: Record<string, string | number>,
): Promise<BusinessListItem[]> {
  try {
    const r = await axios.get(`${API_URL}/api/businesses`, { params, timeout: 12000 });
    return (r.data?.data?.items ?? r.data?.items ?? []) as BusinessListItem[];
  } catch {
    return [];
  }
}

export function findCategoryBySlug(cats: SeoCategory[], slug: string): SeoCategory | null {
  return cats.find((c) => c.slug === slug) ?? null;
}
export function findLocationBySlug(locs: SeoLocation[], slug: string): SeoLocation | null {
  return locs.find((l) => citySlug(l.city) === slug) ?? null;
}
export function findDistrictBySlug(loc: SeoLocation | null, slug: string): string | null {
  return (loc?.districts ?? []).find((d) => citySlug(d) === slug) ?? null;
}
