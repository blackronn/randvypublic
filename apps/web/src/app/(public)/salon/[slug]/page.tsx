import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import axios from 'axios';
import { API_URL } from '@/lib/resolve-url';
import type { BusinessDetail } from '@/types';
import BusinessProfileClient from './BusinessProfileClient';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  absUrl,
  businessJsonLd,
  breadcrumbJsonLd,
  isNonIndexableBusinessSlug,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
}

class BusinessFetchNotFoundError extends Error {}

async function fetchBusiness(slug: string): Promise<BusinessDetail> {
  try {
    const res = await axios.get<{ data: BusinessDetail }>(`${API_URL}/api/businesses/${slug}`, {
      timeout: 12000,
    });
    return res.data.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      throw new BusinessFetchNotFoundError('Business not found');
    }
    throw error;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  if (isNonIndexableBusinessSlug(slug)) {
    return {
      title: 'Test Isletmesi',
      robots: { index: false, follow: false },
    };
  }

  try {
    const business = await fetchBusiness(slug);
    const city = business.address?.city ?? '';
    const district = business.address?.district ?? '';
    const cat = business.category?.name ?? 'Randevu';
    const loc = [district, city].filter(Boolean).join(', ');
    const title = `${business.name} - ${cat}${city ? ` ${city}` : ''} Online Randevu`;
    const description =
      business.description?.trim()?.slice(0, 155) ||
      `${business.name}${loc ? `, ${loc}` : ''} icin online randevu al. ${cat} hizmetleri, fiyatlari, calisma saatleri ve gercek yorumlar Randvy'de. Hemen ucretsiz randevu olustur.`;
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
  } catch (error) {
    if (error instanceof BusinessFetchNotFoundError) {
      return {
        title: 'Isletme bulunamadi',
        robots: { index: false, follow: false },
      };
    }

    return {
      title: 'Randvy Isletme Sayfasi',
      description: 'Randvy uzerinden isletme detaylari, hizmetler ve uygun randevu saatlerini inceleyin.',
      alternates: { canonical: `/salon/${slug}` },
    };
  }
}

export default async function Page({ params }: PageProps) {
  const { slug } = await params;
  if (slug.startsWith('mock-')) {
    notFound();
  }

  try {
    const business = await fetchBusiness(slug);
    const city = business.address?.city;

    if (isNonIndexableBusinessSlug(slug)) {
      return <BusinessProfileClient initial={business} />;
    }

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
  } catch (error) {
    if (error instanceof BusinessFetchNotFoundError) {
      notFound();
    }
    throw error;
  }
}
