import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/seo/JsonLd';
import { SeoLanding } from '@/components/seo/SeoLanding';
import {
  citySlug,
  fetchBusinessList,
  fetchCategories,
  fetchLocations,
  findCategoryBySlug,
  findDistrictBySlug,
  findLocationBySlug,
} from '@/lib/seo-data';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/seo';

export const revalidate = 86400;
export const dynamicParams = true;

interface PageProps {
  params: { kategori: string; sehir: string; ilce: string };
}

// İlçe kombinasyonları çok fazla → ilk istekte üretilsin (build patlamasını önle).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);
  const cat = findCategoryBySlug(cats, params.kategori);
  const loc = findLocationBySlug(locs, params.sehir);
  const district = findDistrictBySlug(loc, params.ilce);
  if (!cat || !loc || !district) return { title: 'Bulunamadı', robots: { index: false, follow: false } };

  const biz = await fetchBusinessList({
    category: cat.slug,
    city: loc.city,
    district,
    limit: 24,
  });
  const n = biz.length;
  const catLower = cat.name.toLocaleLowerCase('tr');
  const title = `${district} ${cat.name} — Online Randevu, Fiyatlar ve Yorumlar`;
  const description =
    n >= 2
      ? `${district}'de ${n} ${catLower} arasından seç, gerçek müşteri yorumlarını oku, fiyatları gör ve saniyeler içinde online randevunu al. Randvy ile ücretsiz.`
      : `${district}'de ${catLower} arıyorsan en iyi salonları Randvy'de bul. Gerçek yorumları oku, fiyatları gör ve online randevunu saniyeler içinde ücretsiz al.`;

  return {
    title,
    description,
    alternates: { canonical: `/${cat.slug}/${params.sehir}/${params.ilce}` },
    openGraph: { type: 'website', title, description, url: `/${cat.slug}/${params.sehir}/${params.ilce}` },
    ...(n < 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function Page({ params }: PageProps) {
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);
  const cat = findCategoryBySlug(cats, params.kategori);
  const loc = findLocationBySlug(locs, params.sehir);
  const district = findDistrictBySlug(loc, params.ilce);
  if (!cat || !loc || !district) notFound();

  const businesses = await fetchBusinessList({
    category: cat.slug,
    city: loc.city,
    district,
    limit: 24,
  });
  const catName = cat.name;
  const catLower = catName.toLocaleLowerCase('tr');
  const city = loc.city;

  const nearbyDistricts = (loc.districts ?? [])
    .filter((d) => d !== district)
    .slice(0, 6)
    .map((d) => ({ label: `${d} ${catName}`, href: `/${cat.slug}/${params.sehir}/${citySlug(d)}` }));
  const otherCatsInDistrict = cats
    .filter((c) => c.slug !== cat.slug)
    .map((c) => ({ label: `${district} ${c.name}`, href: `/${c.slug}/${params.sehir}/${params.ilce}` }));

  const faqs = [
    {
      q: `${district}'de ${catLower} randevusu nasıl alınır?`,
      a: `Randvy'de ${district} ${catLower} listesinden salonu seç, müsait saati gör ve online randevunu ücretsiz oluştur.`,
    },
    {
      q: `${district} ${catLower} fiyatları ne kadar?`,
      a: `${district}'de ${catLower} fiyatları hizmete ve salona göre değişir; her işletmenin güncel fiyatlarını Randvy'de görebilirsin.`,
    },
    {
      q: `${district}'de en iyi ${catLower} hangisi?`,
      a: `Randvy'de ${district} ${catLower} salonlarını puan ve gerçek müşteri yorumlarına göre sıralayıp karşılaştırabilir, sana en uygun olanı seçebilirsin.`,
    },
  ];

  const breadcrumb = [
    { name: 'Anasayfa', path: '/' },
    { name: catName, path: `/${cat.slug}` },
    { name: city, path: `/${cat.slug}/${params.sehir}` },
    { name: district, path: `/${cat.slug}/${params.sehir}/${params.ilce}` },
  ];

  return (
    <>
      <JsonLd
        data={[
          itemListJsonLd(businesses, `/${cat.slug}/${params.sehir}/${params.ilce}`),
          faqJsonLd(faqs),
          breadcrumbJsonLd(breadcrumb),
        ]}
      />
      <SeoLanding
        breadcrumb={breadcrumb.map((b) => ({ name: b.name, href: b.path }))}
        h1={`${district} ${catName} Randevu`}
        subtitle={`${district}, ${city}'de ${catLower} arıyorsan en iyi salonları burada bulursun. Puan, yorum ve fiyatları karşılaştır, müsait saati seç, online randevunu ücretsiz al.`}
        ctaHref={`/search?category=${cat.slug}&city=${encodeURIComponent(city)}&district=${encodeURIComponent(district)}`}
        ctaLabel={`${district}'deki tüm ${catName} salonları`}
        businesses={businesses}
        emptyText={`${district} ${catLower} için henüz işletme eklenmedi. Yakındaki ilçelere göz atabilirsin.`}
        sections={[
          { title: `${city}'de yakın ilçeler`, links: nearbyDistricts },
          { title: `${district}'de diğer kategoriler`, links: otherCatsInDistrict },
          { title: city, links: [{ label: `${city} ${catName} (tümü)`, href: `/${cat.slug}/${params.sehir}` }] },
        ]}
        faqs={faqs}
        localText={`${district} (${city}) bölgesinde ${catLower} mı arıyorsun? Randvy, ${district} ve çevresindeki ${catLower} salonlarını tek sayfada toplar. İşletmelerin hizmetlerini, fiyatlarını, çalışma saatlerini ve gerçek müşteri puanlarını karşılaştırabilir; en yakın veya en beğenilen salonu kolayca seçebilirsin. Müsait saati belirleyip online randevunu birkaç saniyede, ücretsiz oluşturursun — telefonla uğraşmadan, 7/24.`}
      />
    </>
  );
}
