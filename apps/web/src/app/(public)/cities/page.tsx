import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/seo/JsonLd';
import { breadcrumbJsonLd } from '@/lib/seo';
import { citySlug, fetchCategories, fetchLocations } from '@/lib/seo-data';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: 'Şehirler — Türkiye Geneli Online Randevu',
  description:
    "Şehrini seç; kuaför, berber, güzellik merkezi, masaj ve tırnak salonlarından online randevu al. Türkiye genelinde binlerce işletme Randvy'de.",
  alternates: { canonical: '/cities' },
};

export default async function CitiesPage() {
  const [cats, locs] = await Promise.all([fetchCategories(), fetchLocations()]);

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Anasayfa', path: '/' },
          { name: 'Şehirler', path: '/cities' },
        ])}
      />

      <header className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">Şehirler</h1>
        <p className="mt-2 text-sm sm:text-base text-ink-mid max-w-2xl">
          Şehrini seç, kategoriye göre filtrele ve sana en yakın salondan online randevunu ücretsiz al.
        </p>
      </header>

      {locs.length === 0 ? (
        <p className="text-sm text-ink-dim">Şehir listesi yakında.</p>
      ) : (
        <div className="space-y-8">
          {locs.map((l) => {
            const slug = citySlug(l.city);
            return (
              <section key={l.city}>
                <div className="flex items-baseline gap-2 mb-3">
                  <h2 className="text-lg font-bold text-ink">
                    <Link href={`/kuafor/${slug}`} className="hover:text-primary">
                      {l.city}
                    </Link>
                  </h2>
                  <span className="text-xs text-ink-dim">{l.count} işletme</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {cats.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/${c.slug}/${slug}`}
                      className="inline-flex items-center h-9 px-3.5 rounded-full border border-border-soft bg-white text-sm text-ink-mid hover:border-primary/40 hover:text-primary transition-colors"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
