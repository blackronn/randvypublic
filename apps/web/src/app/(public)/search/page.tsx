'use client';
import { Suspense, useState, useMemo } from 'react';
import nextDynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { Search, MapPin, List, Map, SlidersHorizontal } from '@/components/icons';
import { useBusinesses } from '@/hooks/useBusinesses';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { BusinessCard } from '@/components/business/BusinessCard';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';

const BusinessMap = nextDynamic(
  () => import('@/components/business/BusinessMap').then((m) => m.BusinessMap),
  { ssr: false, loading: () => <Skeleton className="h-[600px] w-full" /> },
);

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const [view, setView] = useState<'list' | 'map'>('list');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [city, setCity] = useState(params.get('city') ?? '');
  const [categorySlug, setCategorySlug] = useState(params.get('category') ?? '');

  const { data: categories } = useServiceCategories();
  const queryParams = useMemo(
    () => ({
      search: search || undefined,
      city: city || undefined,
      category: categorySlug || undefined,
      limit: 30,
    }),
    [search, city, categorySlug],
  );

  const { data, isLoading } = useBusinesses(queryParams);
  const items = data?.items ?? [];

  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
      {/* Search toolbar */}
      <div className="flex flex-col lg:flex-row gap-3 mb-6">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            icon={<Search size={16} />}
            placeholder="Hizmet, salon, kategori ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Input
            icon={<MapPin size={16} />}
            placeholder="Şehir"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <div className="flex bg-surface-low rounded-lg p-1">
            <button
              onClick={() => setView('list')}
              className={cn(
                'h-9 px-3 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors',
                view === 'list' ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
              )}
            >
              <List size={16} /> Liste
            </button>
            <button
              onClick={() => setView('map')}
              className={cn(
                'h-9 px-3 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors',
                view === 'map' ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
              )}
            >
              <Map size={16} /> Harita
            </button>
          </div>
          <Button variant="outline" size="md" className="hidden sm:inline-flex">
            <SlidersHorizontal size={16} /> Filtre
          </Button>
        </div>
      </div>

      {/* Category pills */}
      <div className="flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-2">
        <button
          onClick={() => setCategorySlug('')}
          className={cn(
            'shrink-0 px-4 h-9 rounded-full text-sm font-medium border transition-colors',
            !categorySlug
              ? 'bg-primary text-white border-primary'
              : 'bg-white text-ink-mid border-border-soft hover:border-primary',
          )}
        >
          Tümü
        </button>
        {categories?.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategorySlug(c.slug ?? c.name)}
            className={cn(
              'shrink-0 px-4 h-9 rounded-full text-sm font-medium border transition-colors',
              categorySlug === (c.slug ?? c.name)
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-ink-mid border-border-soft hover:border-primary',
            )}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Results */}
      <div className="text-sm text-ink-dim mb-4">
        {isLoading ? 'Yükleniyor…' : `${items.length} işletme bulundu`}
      </div>

      {view === 'list' ? (
        isLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="aspect-[16/10]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-20 text-ink-dim">Sonuç bulunamadı.</div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((b) => (
              <BusinessCard key={b.id} business={b} />
            ))}
          </div>
        )
      ) : (
        <BusinessMap items={items} />
      )}
    </div>
  );
}
