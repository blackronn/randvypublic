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
} from '@/lib/seo-data';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/seo';

export const revalidate = 86400;
export const dynamicParams = true;

interface PageProps {
  params: Promise<{ kategori: string }>;
}

export async function generateStaticParams() {
  const cats = await fetchCategories();
  return cats.map((c) => ({ kategori: c.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { kategori } = await params;
  const cat = findCategoryBySlug(await fetchCategories(), kategori);
  if (!cat) return { title: 'Bulunamadı', robots: { index: false, follow: false } };
  const title = `${cat.name} Randevu — Online Randevu Al | Türkiye Geneli`;
  const description = `Türkiye genelinde ${cat.name.toLocaleLowerCase('tr')} salonlarından online randevu al. Fiyatları gör, gerçek yorumları oku, sana en yakın salonu bul. Randvy ile ücretsiz ve anında.`;
  return {
    title,
    description,
    alternates: { canonical: `/${cat.slug}` },
    openGraph: { type: 'website', title, description, url: `/${cat.slug}` },
  };
}

export default async function Page({ params }: PageProps) {
  const { kategori } = await params;
  const cats = await fetchCategories();
  const cat = findCategoryBySlug(cats, kategori);
  if (!cat) notFound();

  const [businesses, locs] = await Promise.all([
    fetchBusinessList({ category: cat.slug, limit: 12 }),
    fetchLocations(),
  ]);

  const catName = cat.name;
  const catLower = catName.toLocaleLowerCase('tr');

  const cityLinks = locs.slice(0, 48).map((l) => ({
    label: `${l.city} ${catName}`,
    href: `/${cat.slug}/${citySlug(l.city)}`,
  }));
  const otherCats = cats
    .filter((c) => c.slug !== cat.slug)
    .map((c) => ({ label: c.name, href: `/${c.slug}` }));

  const faqs = [
    {
      q: `${catName} randevusu nasıl alınır?`,
      a: `Randvy'de şehrini ve ${catLower} salonunu seç, müsait saatleri gör ve online randevunu saniyeler içinde ücretsiz oluştur.`,
    },
    {
      q: `Randvy'de randevu almak ücretli mi?`,
      a: `Hayır. Randvy üzerinden randevu almak tamamen ücretsizdir; yalnızca işletmenin hizmet ücretini ödersin.`,
    },
    {
      q: `Bana en yakın ${catLower} salonunu nasıl bulurum?`,
      a: `Şehrini ve ilçeni seçerek sana en yakın ${catLower} salonlarını listeleyebilir, puan, yorum ve fiyatlara göre karşılaştırabilirsin.`,
    },
  ];

  const breadcrumb = [
    { name: 'Anasayfa', path: '/' },
    { name: catName, path: `/${cat.slug}` },
  ];

  return (
    <>
      <JsonLd
        data={[
          itemListJsonLd(businesses, `/${cat.slug}`),
          faqJsonLd(faqs),
          breadcrumbJsonLd(breadcrumb),
        ]}
      />
      <SeoLanding
        breadcrumb={breadcrumb.map((b) => ({ name: b.name, href: b.path }))}
        h1={`${catName} Randevu Al`}
        subtitle={`Türkiye genelinde binlerce ${catLower} salonu arasından seç, gerçek yorumları oku ve online randevunu ücretsiz al.`}
        ctaHref={`/search?category=${cat.slug}`}
        ctaLabel={`Tüm ${catName} salonlarını gör`}
        businesses={businesses}
        sections={[
          { title: `Şehre göre ${catName}`, links: cityLinks },
          { title: 'Diğer kategoriler', links: otherCats },
        ]}
        faqs={faqs}
        localText={`Randvy, Türkiye genelindeki ${catLower} salonlarını tek platformda buluşturur. Şehrini ve ilçeni seçerek sana en yakın ${catLower} işletmelerini bulabilir; her birinin hizmetlerini, fiyatlarını, çalışma saatlerini ve gerçek müşteri yorumlarını inceleyebilirsin. Beğendiğin salonun müsait saatini seçip online randevunu birkaç saniyede, ücretsiz oluşturursun — telefonla uğraşmadan, 7/24.`}
      />
    </>
  );
}
