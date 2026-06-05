'use client';
import Link from 'next/link';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { categoryImage } from '@/lib/category-images';

export default function CategoriesPage() {
  const { data: categories = [], isLoading } = useServiceCategories();

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight mb-2">Kategoriler</h1>
        <p className="text-ink-dim">İhtiyacın olan hizmeti kategoriden keşfet.</p>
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
          {categories.map((c: { id?: string; name: string; slug?: string }) => {
            const img = categoryImage(c.slug);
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
                    alt={c.name}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="absolute inset-0 bg-primary-50 grid place-items-center text-4xl">⭐</div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <span className="absolute bottom-3 inset-x-3 text-white font-bold text-center drop-shadow-sm">
                  {c.name}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
