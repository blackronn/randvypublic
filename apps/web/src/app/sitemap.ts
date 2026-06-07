import type { MetadataRoute } from 'next';
import axios from 'axios';
import { API_URL, SITE_URL } from '@/lib/resolve-url';
import { citySlug, fetchCategories, fetchLocations } from '@/lib/seo-data';

export const revalidate = 86400; // günde 1 yenile

async function fetchAllBusinessSlugs(): Promise<{ slug: string; updatedAt?: string }[]> {
  const out: { slug: string; updatedAt?: string }[] = [];
  for (let page = 1; page <= 60; page++) {
    try {
      const r = await axios.get(`${API_URL}/api/businesses`, {
        params: { page, limit: 500 },
        timeout: 15000,
      });
      const items = (r.data?.data?.items ?? r.data?.items ?? []) as any[];
      out.push(...items.map((b) => ({ slug: b.slug, updatedAt: b.updatedAt })));
      if (items.length < 500) break;
    } catch {
      break;
    }
  }
  return out;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cats, locs, businesses] = await Promise.all([
    fetchCategories(),
    fetchLocations(),
    fetchAllBusinessSlugs(),
  ]);

  const now = new Date();

  const statics: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'daily', priority: 1, lastModified: now },
    { url: `${SITE_URL}/search`, changeFrequency: 'daily', priority: 0.6, lastModified: now },
    { url: `${SITE_URL}/categories`, changeFrequency: 'weekly', priority: 0.5, lastModified: now },
    { url: `${SITE_URL}/cities`, changeFrequency: 'weekly', priority: 0.5, lastModified: now },
    { url: `${SITE_URL}/for-business`, changeFrequency: 'monthly', priority: 0.4, lastModified: now },
  ];

  // Kategori ulusal hub'ları
  const catHubs: MetadataRoute.Sitemap = cats.map((c) => ({
    url: `${SITE_URL}/${c.slug}`,
    changeFrequency: 'weekly',
    priority: 0.7,
    lastModified: now,
  }));

  // Şehir × kategori
  const cityCat: MetadataRoute.Sitemap = locs.flatMap((l) =>
    cats.map((c) => ({
      url: `${SITE_URL}/${c.slug}/${citySlug(l.city)}`,
      changeFrequency: 'daily' as const,
      priority: 0.8,
      lastModified: now,
    })),
  );

  // İlçe × kategori (yalnız arzı olan ilçeler)
  const cityCatDist: MetadataRoute.Sitemap = locs.flatMap((l) =>
    (l.districts ?? []).flatMap((d) =>
      cats.map((c) => ({
        url: `${SITE_URL}/${c.slug}/${citySlug(l.city)}/${citySlug(d)}`,
        changeFrequency: 'daily' as const,
        priority: 0.7,
        lastModified: now,
      })),
    ),
  );

  // İşletmeler
  const bizUrls: MetadataRoute.Sitemap = businesses.map((b) => ({
    url: `${SITE_URL}/salon/${b.slug}`,
    lastModified: b.updatedAt ? new Date(b.updatedAt) : now,
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  return [...statics, ...catHubs, ...cityCat, ...cityCatDist, ...bizUrls];
}
