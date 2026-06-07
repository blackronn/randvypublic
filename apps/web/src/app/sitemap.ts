import type { MetadataRoute } from 'next';
import axios from 'axios';
import { API_URL, SITE_URL } from '@/lib/resolve-url';
import { citySlug, fetchCategories } from '@/lib/seo-data';

export const revalidate = 86400; // günde 1 yenile

interface BizRow {
  slug: string;
  updatedAt?: string;
  category?: { slug?: string | null } | null;
  address?: { city?: string | null; district?: string | null } | null;
}

async function fetchAllBusinesses(): Promise<BizRow[]> {
  const out: BizRow[] = [];
  for (let page = 1; page <= 60; page++) {
    try {
      const r = await axios.get(`${API_URL}/api/businesses`, {
        params: { page, limit: 500 },
        timeout: 15000,
      });
      const items = (r.data?.data?.items ?? r.data?.items ?? []) as BizRow[];
      out.push(...items);
      if (items.length < 500) break;
    } catch {
      break;
    }
  }
  return out;
}

// Sayfa noindex eşiğiyle hizalı: arzı olan (>=1 işletme) kombinasyonlar sitemap'e girer.
// (noindex URL'leri sitemap'e koymamak için — Search Console uyarısı önlenir.)
const MIN_FOR_SITEMAP = 1;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cats, businesses] = await Promise.all([fetchCategories(), fetchAllBusinesses()]);
  const now = new Date();

  const statics: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'daily', priority: 1, lastModified: now },
    { url: `${SITE_URL}/search`, changeFrequency: 'daily', priority: 0.6, lastModified: now },
    { url: `${SITE_URL}/categories`, changeFrequency: 'weekly', priority: 0.5, lastModified: now },
    { url: `${SITE_URL}/cities`, changeFrequency: 'weekly', priority: 0.5, lastModified: now },
    { url: `${SITE_URL}/for-business`, changeFrequency: 'monthly', priority: 0.4, lastModified: now },
  ];

  // Kategori ulusal hub'ları (içerik + iç link var → indexlenebilir).
  const catHubs: MetadataRoute.Sitemap = cats.map((c) => ({
    url: `${SITE_URL}/${c.slug}`,
    changeFrequency: 'weekly',
    priority: 0.7,
    lastModified: now,
  }));

  // Gerçek arzdan kombinasyon sayıları (yalnız var olan kategori×şehir / kategori×şehir×ilçe).
  const cityCount = new Map<string, number>();
  const distCount = new Map<string, number>();
  for (const b of businesses) {
    const cs = b.category?.slug;
    const city = b.address?.city;
    const dist = b.address?.district;
    if (!cs || !city) continue;
    const ck = `${cs}|${citySlug(city)}`;
    cityCount.set(ck, (cityCount.get(ck) ?? 0) + 1);
    if (dist) {
      const dk = `${cs}|${citySlug(city)}|${citySlug(dist)}`;
      distCount.set(dk, (distCount.get(dk) ?? 0) + 1);
    }
  }

  const cityCat: MetadataRoute.Sitemap = [];
  for (const [k, n] of cityCount) {
    if (n < MIN_FOR_SITEMAP) continue;
    const [cs, city] = k.split('|');
    cityCat.push({
      url: `${SITE_URL}/${cs}/${city}`,
      changeFrequency: 'daily',
      priority: 0.8,
      lastModified: now,
    });
  }

  const distCat: MetadataRoute.Sitemap = [];
  for (const [k, n] of distCount) {
    if (n < MIN_FOR_SITEMAP) continue;
    const [cs, city, dist] = k.split('|');
    distCat.push({
      url: `${SITE_URL}/${cs}/${city}/${dist}`,
      changeFrequency: 'daily',
      priority: 0.7,
      lastModified: now,
    });
  }

  const bizUrls: MetadataRoute.Sitemap = businesses.map((b) => ({
    url: `${SITE_URL}/salon/${b.slug}`,
    lastModified: b.updatedAt ? new Date(b.updatedAt) : now,
    changeFrequency: 'weekly',
    priority: 0.7,
  }));

  return [...statics, ...catHubs, ...cityCat, ...distCat, ...bizUrls];
}
