import { SITE_URL } from './resolve-url';
import type { BusinessDetail } from '@/types';

/** Marka / kuruluş sabitleri — JSON-LD ve meta için tek kaynak. */
export const ORG = {
  name: 'Randvy',
  description:
    "Randvy ile saç, güzellik, masaj, tırnak ve bakım için online randevu al. Türkiye genelinde binlerce kuaför, berber ve güzellik merkezi tek platformda — anında, ücretsiz, 7/24.",
  // Sosyal hesaplar açılınca doldur (Organization.sameAs → marka otoritesi).
  sameAs: [] as string[],
};

/** Mutlak URL üretir (canonical / JSON-LD için). */
export function absUrl(path = '/'): string {
  if (path.startsWith('http')) return path;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Demo/test profilleri uygulamada kullanilabilir, ancak arama motoruna sunulmaz. */
export function isNonIndexableBusinessSlug(slug: string): boolean {
  const normalized = slug.trim().toLowerCase();
  return normalized.startsWith('mock-')
    || normalized.startsWith('appstore-')
    || normalized.startsWith('test-')
    || normalized.endsWith('-test');
}

/** Kategori slug/ad → schema.org işletme tipi (LocalBusiness alt tipi). */
function businessSchemaType(slug?: string | null, name?: string | null): string {
  const s = `${slug ?? ''} ${name ?? ''}`.toLowerCase();
  if (s.includes('berber') || s.includes('kuafor') || s.includes('kuaför') || s.includes('saç') || s.includes('sac') || s.includes('hair'))
    return 'HairSalon';
  if (s.includes('tırnak') || s.includes('tirnak') || s.includes('nail')) return 'NailSalon';
  if (s.includes('masaj') || s.includes('spa') || s.includes('massage')) return 'DaySpa';
  if (s.includes('güzellik') || s.includes('guzellik') || s.includes('cilt') || s.includes('makyaj') || s.includes('beauty') || s.includes('estetik'))
    return 'BeautySalon';
  return 'HealthAndBeautyBusiness';
}

const SCHEMA_DAY = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: ORG.name,
    url: SITE_URL,
    logo: absUrl('/opengraph-image'),
    image: absUrl('/opengraph-image'),
    description: ORG.description,
    ...(ORG.sameAs.length ? { sameAs: ORG.sameAs } : {}),
  };
}

/** Google "sitelinks search box" için WebSite + SearchAction. */
export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: ORG.name,
    url: SITE_URL,
    inLanguage: 'tr-TR',
    publisher: { '@id': `${SITE_URL}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_URL}/search?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: absUrl(it.path),
    })),
  };
}

/** İşletme listesi (şehir/kategori sayfaları) için ItemList. */
export function itemListJsonLd(
  businesses: { slug: string; name: string }[],
  basePath: string,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    url: absUrl(basePath),
    numberOfItems: businesses.length,
    itemListElement: businesses.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: absUrl(`/salon/${b.slug}`),
      name: b.name,
    })),
  };
}

/** S.S.S blokları için FAQPage. */
export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

/** İşletme detay sayfası için LocalBusiness (HairSalon/BeautySalon/DaySpa/NailSalon...). */
export function businessJsonLd(b: BusinessDetail) {
  const anyB = b as unknown as Record<string, unknown>;
  // API alanı `avgRating`; web tipi `ratingAvg` — ikisini de oku.
  const rating =
    typeof anyB.avgRating === 'number'
      ? (anyB.avgRating as number)
      : typeof b.ratingAvg === 'number'
        ? b.ratingAvg
        : null;
  const count =
    typeof anyB.reviewCount === 'number'
      ? (anyB.reviewCount as number)
      : typeof b.reviewCount === 'number'
        ? b.reviewCount
        : 0;

  const img = b.coverUrl || b.avatarUrl || b.images?.[0]?.url || undefined;
  const addr = b.address;

  const hours = (b.workingHours ?? [])
    .filter((h) => !h.isClosed && h.openTime && h.closeTime)
    .map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${SCHEMA_DAY[h.dayOfWeek] ?? 'Monday'}`,
      opens: h.openTime,
      closes: h.closeTime,
    }));

  const offers = (b.services ?? []).slice(0, 30).map((s) => ({
    '@type': 'Offer',
    name: s.name,
    price: s.price,
    priceCurrency: 'TRY',
    ...(s.description ? { description: s.description } : {}),
  }));

  return {
    '@context': 'https://schema.org',
    '@type': businessSchemaType(b.category?.slug, b.category?.name),
    '@id': absUrl(`/salon/${b.slug}#business`),
    name: b.name,
    url: absUrl(`/salon/${b.slug}`),
    ...(b.description ? { description: b.description } : {}),
    ...(img ? { image: img } : {}),
    ...(b.phone ? { telephone: b.phone } : {}),
    priceRange: b.priceRange || '₺₺',
    currenciesAccepted: 'TRY',
    ...(addr
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(addr.street ? { streetAddress: addr.street } : {}),
            addressLocality: addr.district || addr.city,
            addressRegion: addr.city,
            ...(addr.postalCode ? { postalCode: addr.postalCode } : {}),
            addressCountry: 'TR',
          },
        }
      : {}),
    ...(addr?.latitude && addr?.longitude
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: addr.latitude,
            longitude: addr.longitude,
          },
        }
      : {}),
    ...(rating !== null && count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(rating.toFixed(1)),
            reviewCount: count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(offers.length ? { makesOffer: offers } : {}),
  };
}
