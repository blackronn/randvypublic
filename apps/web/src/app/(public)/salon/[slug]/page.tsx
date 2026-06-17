import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import axios from 'axios';
import { API_URL } from '@/lib/resolve-url';
import type { BusinessDetail } from '@/types';
import BusinessProfileClient from './BusinessProfileClient';
import { JsonLd } from '@/components/seo/JsonLd';
import { absUrl, businessJsonLd, breadcrumbJsonLd } from '@/lib/seo';

// İşletme verisi sık değişir + yeni işletmeler anında görünmeli → her istekte taze render.
// (Aksi halde sayfa statik render edilip bayat bir 404 cache'lenebiliyor.)
export const dynamic = 'force-dynamic';

interface PageProps {
  params: { slug: string };
}

async function fetchBusiness(slug: string): Promise<BusinessDetail | null> {
  try {
    const res = await axios.get<{ data: BusinessDetail }>(`${API_URL}/api/businesses/${slug}`, {
      timeout: 8000,
    });
    return res.data.data;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const business = await fetchBusiness(params.slug);
  if (!business) return { title: 'İşletme bulunamadı', robots: { index: false, follow: false } };

  const city = business.address?.city ?? '';
  const district = business.address?.district ?? '';
  const cat = business.category?.name ?? 'Randevu';
  const loc = [district, city].filter(Boolean).join(', ');
  const title = `${business.name} — ${cat}${city ? ` ${city}` : ''} Online Randevu`;
  const description =
    business.description?.trim()?.slice(0, 155) ||
    `${business.name}${loc ? `, ${loc}` : ''} için online randevu al. ${cat} hizmetleri, fiyatları, çalışma saatleri ve gerçek yorumlar Randvy'de. Hemen ücretsiz randevu oluştur.`;
  const img = business.coverUrl || business.avatarUrl || business.images?.[0]?.url || undefined;
  const url = absUrl(`/salon/${business.slug}`);

  return {
    title,
    description,
    alternates: { canonical: `/salon/${business.slug}` },
    openGraph: {
      type: 'website',
      title: business.name,
      description,
      url,
      ...(img ? { images: [img] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: business.name,
      description,
      ...(img ? { images: [img] } : {}),
    },
  };
}

export default async function Page({ params }: PageProps) {
  const business = await fetchBusiness(params.slug);
  if (!business) notFound();

  const city = business.address?.city;
  return (
    <>
      <JsonLd
        data={[
          businessJsonLd(business),
          breadcrumbJsonLd([
            { name: 'Anasayfa', path: '/' },
            ...(city ? [{ name: city, path: `/search?city=${encodeURIComponent(city)}` }] : []),
            { name: business.name, path: `/salon/${business.slug}` },
          ]),
        ]}
      />
      <BusinessProfileClient initial={business} />
    </>
  );
}
