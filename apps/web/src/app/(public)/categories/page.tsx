'use client';
import Link from 'next/link';
import { useServiceCategories } from '@/hooks/useBusinesses';

// Slug → emoji (iconUrl gelene kadar görsel ipucu)
const ICON: Record<string, string> = {
  kuafor: '✂️',
  'guzellik-merkezi': '💄',
  'masaj-spa': '💆',
  'tirnak-bakimi': '💅',
  'erkek-berberi': '🧔',
};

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
            <div key={i} className="h-32 rounded-2xl bg-surface-low animate-pulse" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <p className="text-center text-ink-dim py-16">Henüz kategori yok.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {categories.map((c: { id?: string; name: string; slug?: string }) => (
            <Link
              key={c.id ?? c.slug ?? c.name}
              href={`/search?category=${encodeURIComponent(c.slug ?? c.name)}`}
              className="group flex flex-col items-center justify-center gap-3 h-32 rounded-2xl border border-border-soft bg-white hover:border-primary/40 hover:shadow-lift transition-all"
            >
              <span className="text-4xl">{ICON[c.slug ?? ''] ?? '⭐'}</span>
              <span className="font-semibold text-ink group-hover:text-primary text-center px-2">
                {c.name}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
