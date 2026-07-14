'use client';
import Link from 'next/link';
import { Sparkles } from '@/components/icons';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { categoryImage } from '@/lib/category-images';

export default function CategoriesPage() {
  const { data: categories = [], isLoading } = useServiceCategories();

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="mb-10 max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mb-3">
          Ne yaptırmak istersin?
        </h1>
        <p className="text-ink-mid text-base leading-relaxed">
          Saçtan tırnağa, masajdan cilt bakımına kadar ihtiyacın olan hizmeti seç; sana en yakın ve en yüksek puanlı işletmeleri bulalım.
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-36 rounded-2xl bg-surface-low animate-pulse" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <p className="text-center text-ink-dim py-16">Henüz kategori yok.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {categories.map((c) => {
            const label = categoryLabel(c.slug, c.name);
            const img = categoryImage(c.slug, c.iconUrl);
            return (
              <Link
                key={c.id ?? c.slug ?? c.name}
                href={`/search?category=${encodeURIComponent(c.slug ?? c.name)}`}
                className="group relative h-36 rounded-2xl overflow-hidden border border-border-soft hover:shadow-lift transition-all"
              >
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img}
                    alt={label}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-primary-100 to-primary-50 grid place-items-center">
                    <Sparkles size={36} className="text-primary/60" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <span className="absolute bottom-3 inset-x-3 text-white font-bold text-center drop-shadow-sm">
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function categoryLabel(slug?: string | null, name?: string | null) {
  if (slug === 'tirnak-bakimi') return 'Tırnak Salonu';
  return name ?? '';
}
