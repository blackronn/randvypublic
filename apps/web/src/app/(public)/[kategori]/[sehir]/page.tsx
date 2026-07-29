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
  findLocationBySlug,
} from '@/lib/seo-data';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/seo';

export const revalidate = 86400;
export const dynamicParams = true;

interface PageProps {
  params: Promise<{ kategori: string; sehir: string }>;
}

export async function generateStaticParams() {
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);
  const topCities = locs.slice(0, 8); // Faz 1: en popüler 8 şehir prerender
  const out: { kategori: string; sehir: string }[] = [];
  for (const c of cats) for (const l of topCities) out.push({ kategori: c.slug, sehir: citySlug(l.city) });
  return out;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { kategori, sehir } = await params;
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);
  const cat = findCategoryBySlug(cats, kategori);
  const loc = findLocationBySlug(locs, sehir);
  if (!cat || !loc) return { title: 'Bulunamadı', robots: { index: false, follow: false } };

  const biz = await fetchBusinessList({ category: cat.slug, city: loc.city, limit: 24 });
  const n = biz.length;
  const catLower = cat.name.toLocaleLowerCase('tr');
  const title =
    n >= 2
      ? `${loc.city} ${cat.name} — En İyi ${n}+ Salon, Online Randevu (2026)`
      : `${loc.city} ${cat.name} — Online Randevu, Fiyatlar ve Yorumlar`;
  const description =
    n >= 2
      ? `${loc.city}'de ${n}+ ${catLower} arasından seç, gerçek yorumları oku, fiyatları karşılaştır ve saniyeler içinde online randevunu al. Tüm ilçeler Randvy'de.`
      : `${loc.city}'de ${catLower} arıyorsan doğru yerdesin. Gerçek müşteri yorumlarını oku, fiyatları gör ve saniyeler içinde online randevunu ücretsiz al — Randvy'de.`;

  return {
    title,
    description,
    alternates: { canonical: `/${cat.slug}/${sehir}` },
    openGraph: { type: 'website', title, description, url: `/${cat.slug}/${sehir}` },
    // İnce içerik koruması: hiç işletme yoksa indeksleme ama linkleri takip et.
    ...(n < 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function Page({ params }: PageProps) {
  const { kategori, sehir } = await params;
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);
  const cat = findCategoryBySlug(cats, kategori);
  const loc = findLocationBySlug(locs, sehir);
  if (!cat || !loc) notFound();

  const businesses = await fetchBusinessList({ category: cat.slug, city: loc.city, limit: 24 });
  const catName = cat.name;
  const catLower = catName.toLocaleLowerCase('tr');
  const city = loc.city;

  const districtLinks = (loc.districts ?? []).slice(0, 40).map((d) => ({
    label: `${d} ${catName}`,
    href: `/${cat.slug}/${sehir}/${citySlug(d)}`,
  }));
  const otherCatsInCity = cats
    .filter((c) => c.slug !== cat.slug)
    .map((c) => ({ label: `${city} ${c.name}`, href: `/${c.slug}/${sehir}` }));
  const otherCities = locs
    .filter((l) => l.city !== city)
    .slice(0, 12)
    .map((l) => ({ label: `${l.city} ${catName}`, href: `/${cat.slug}/${citySlug(l.city)}` }));

  const faqs = [
    {
      q: `${city}'de ${catLower} randevusu nasıl alınır?`,
      a: `Randvy'de ${city} ${catLower} listesinden salonu seç, müsait saati gör ve online randevunu ücretsiz oluştur.`,
    },
    {
      q: `${city} ${catLower} fiyatları ne kadar?`,
      a: `${city}'de ${catLower} fiyatları hizmete ve salona göre değişir; her işletmenin güncel fiyatlarını Randvy'de görebilirsin.`,
    },
    {
      q: `${city}'de hafta sonu açık ${catLower} var mı?`,
      a: `Birçok ${catLower} hafta sonu da hizmet verir. Randvy'de salonların çalışma saatlerini görüp sana uygun günü seçebilirsin.`,
    },
  ];

  const breadcrumb = [
    { name: 'Anasayfa', path: '/' },
    { name: catName, path: `/${cat.slug}` },
    { name: city, path: `/${cat.slug}/${sehir}` },
  ];

  return (
    <>
      <JsonLd
        data={[
          itemListJsonLd(businesses, `/${cat.slug}/${sehir}`),
          faqJsonLd(faqs),
          breadcrumbJsonLd(breadcrumb),
        ]}
      />
      <SeoLanding
        breadcrumb={breadcrumb.map((b) => ({ name: b.name, href: b.path }))}
        h1={`${city} ${catName} — Online Randevu`}
        subtitle={`${city}'de ${catLower} arıyorsan doğru yerdesin. Puanları, yorumları ve fiyatları karşılaştır, müsait saati seç ve online randevunu ücretsiz al.`}
        ctaHref={`/search?category=${cat.slug}&city=${encodeURIComponent(city)}`}
        ctaLabel={`${city}'deki tüm ${catName} salonları`}
        businesses={businesses}
        emptyText={`${city} ${catLower} için henüz işletme eklenmedi. Yakında burada olacak.`}
        sections={[
          { title: `${city} ilçelerine göre ${catName}`, links: districtLinks },
          { title: `${city}'de diğer kategoriler`, links: otherCatsInCity },
          { title: `Diğer şehirlerde ${catName}`, links: otherCities },
        ]}
        faqs={faqs}
        localText={`${city}'de ${catLower} mı arıyorsun? Randvy, ${city} genelindeki ${catLower} salonlarını tek sayfada toplar. İşletmelerin hizmetlerini, başlangıç fiyatlarını, çalışma saatlerini ve gerçek müşteri puanlarını karşılaştırabilir; sana en yakın veya en çok beğenilen salonu kolayca bulabilirsin. Beğendiğin salonun müsait saatini seçip online randevunu birkaç saniyede, ücretsiz oluşturursun. ${city}'nin tüm ilçelerinde ${catLower} randevusu Randvy'de.`}
      />
    </>
  );
}
