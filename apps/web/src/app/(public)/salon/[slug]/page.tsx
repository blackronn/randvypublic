import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import axios from 'axios';
import { API_URL } from '@/lib/resolve-url';
import type { BusinessDetail } from '@/types';
import BusinessProfileClient from './BusinessProfileClient';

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
  if (!business) return { title: 'İşletme bulunamadı' };
  return {
    title: `${business.name} — Online Randevu`,
    description:
      business.description ??
      `${business.name}'den online randevu al. ${business.address?.city ?? ''}`,
    openGraph: {
      title: business.name,
      description: business.description ?? '',
      images: business.coverImageUrl ? [business.coverImageUrl] : [],
    },
  };
}

export default async function Page({ params }: PageProps) {
  const business = await fetchBusiness(params.slug);
  if (!business) notFound();
  return <BusinessProfileClient initial={business} />;
}
