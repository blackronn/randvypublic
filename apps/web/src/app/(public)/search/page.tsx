'use client';
import { Suspense, useState, useMemo } from 'react';
import nextDynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  MapPin,
  List,
  Map,
  Scissors,
  Sparkles,
  Smile,
  Star,
  X,
} from '@/components/icons';
import { useBusinesses } from '@/hooks/useBusinesses';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { BusinessCard } from '@/components/business/BusinessCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';

const BusinessMap = nextDynamic(
  () => import('@/components/business/BusinessMap').then((m) => m.BusinessMap),
  { ssr: false, loading: () => <Skeleton className="h-[600px] w-full rounded-2xl" /> },
);

// Kategori adına göre ikon eşleme — bilinen kategorilere özel ikon, diğerleri ⭐
const CATEGORY_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  kuafor: Scissors,
  'erkek-berberi': Scissors,
  berber: Scissors,
  'guzellik-merkezi': Sparkles,
  'masaj-spa': Sparkles,
  'tirnak-bakimi': Sparkles,
  cilt: Smile,
};

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const [view, setView] = useState<'list' | 'map' | 'split'>('list');
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [city, setCity] = useState(params.get('city') ?? '');
  const [categorySlug, setCategorySlug] = useState(params.get('category') ?? '');
  const [sortBy, setSortBy] = useState<'rating' | 'reviews' | 'name'>('rating');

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
  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (sortBy === 'reviews') {
      return [...list].sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    }
    // rating default
    return [...list].sort((a, b) => (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0));
  }, [data, sortBy]);

  const hasActiveFilters = !!(search || city || categorySlug);

  const clearFilters = () => {
    setSearch('');
    setCity('');
    setCategorySlug('');
  };

  return (
    <div>
      {/* ── Hero Search Banner ────────────────────────────────────────────── */}
      <div className="relative overflow-hidden bg-gradient-to-br from-primary via-primary to-primary/90">
        {/* Dekoratif şekiller */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/3" />
        <div className="absolute bottom-0 left-0 w-72 h-72 bg-white/5 rounded-full translate-y-1/2 -translate-x-1/3" />

        <div className="relative max-w-container mx-auto px-4 sm:px-6 pt-10 pb-8 sm:pt-14 sm:pb-12">
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1.5">
            Sana en uygun yeri keşfet
          </h1>
          <p className="text-white/80 text-sm sm:text-base mb-6 max-w-xl">
            Binlerce salon, kuaför, güzellik merkezi arasından anında randevu al
          </p>

          {/* Hero search box — büyük, gözle gözüken */}
          <div className="bg-white rounded-2xl shadow-2xl p-2 flex flex-col sm:flex-row gap-2">
            <div className="flex-1 flex items-center gap-3 px-4 min-w-0">
              <Search size={18} className="text-ink-dim shrink-0" />
              <input
                type="text"
                placeholder="Hizmet, salon, kategori ara..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 h-12 outline-none text-base bg-transparent min-w-0"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="text-ink-dim hover:text-ink"
                  aria-label="Aramayı temizle"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="hidden sm:block w-px bg-border-soft" />
            <div className="flex-1 sm:flex-none sm:w-56 flex items-center gap-3 px-4 min-w-0">
              <MapPin size={18} className="text-ink-dim shrink-0" />
              <input
                type="text"
                placeholder="Şehir"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="flex-1 h-12 outline-none text-base bg-transparent min-w-0"
              />
            </div>
            <button
              className="h-12 px-6 rounded-xl bg-primary text-white font-semibold hover:bg-primary/90 transition-colors text-sm sm:text-base whitespace-nowrap"
            >
              Ara
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
        {/* ── Kategori Çipleri ─────────────────────────────────────────────── */}
        <div className="flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
          <CategoryPill
            label="Tümü"
            icon={Star}
            active={!categorySlug}
            onClick={() => setCategorySlug('')}
          />
          {categories?.map((c) => {
            const Icon = CATEGORY_ICONS[c.slug ?? ''] ?? Star;
            const isActive = categorySlug === (c.slug ?? c.name);
            return (
              <CategoryPill
                key={c.id}
                label={c.name}
                icon={Icon}
                active={isActive}
                onClick={() => setCategorySlug(isActive ? '' : (c.slug ?? c.name))}
              />
            );
          })}
        </div>

        {/* ── Üst toolbar: sayım + sıralama + görünüm ─────────────────────── */}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="text-sm text-ink-mid">
            {isLoading ? (
              <span className="inline-block w-32 h-4 bg-surface-low rounded animate-pulse" />
            ) : (
              <>
                <strong className="text-ink">{items.length}</strong> sonuç
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="ml-3 text-primary hover:underline text-xs"
                  >
                    Filtreleri temizle
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Sıralama */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'rating' | 'reviews' | 'name')}
              className="h-9 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
            >
              <option value="rating">Puana göre</option>
              <option value="reviews">En çok yorum</option>
              <option value="name">İsme göre</option>
            </select>

            {/* Görünüm toggle */}
            <div className="flex bg-surface-low rounded-lg p-1">
              <ViewBtn
                Icon={List}
                label="Liste"
                active={view === 'list'}
                onClick={() => setView('list')}
              />
              <ViewBtn
                Icon={Map}
                label="Harita"
                active={view === 'map' || view === 'split'}
                onClick={() => setView(view === 'map' ? 'list' : 'map')}
              />
            </div>
          </div>
        </div>

        {/* ── Sonuç bölümü ────────────────────────────────────────────────── */}
        {isLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="rounded-xl overflow-hidden border border-border-soft bg-white">
                <Skeleton className="aspect-[16/10]" />
                <div className="p-4 space-y-2">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState onClearFilters={clearFilters} hasFilters={hasActiveFilters} />
        ) : view === 'map' ? (
          <div className="rounded-2xl overflow-hidden">
            <BusinessMap items={items} />
          </div>
        ) : view === 'split' ? (
          <div className="grid lg:grid-cols-[1fr_440px] gap-5">
            <div className="grid sm:grid-cols-2 gap-4 content-start">
              {items.map((b) => (
                <BusinessCard key={b.id} business={b} />
              ))}
            </div>
            <div className="lg:sticky lg:top-20 self-start h-[calc(100vh-120px)] rounded-2xl overflow-hidden">
              <BusinessMap items={items} />
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((b) => (
              <BusinessCard key={b.id} business={b} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Yardımcı bileşenler ───────────────────────────────────────────────────────

function CategoryPill({
  label,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'shrink-0 inline-flex items-center gap-2 px-4 h-10 rounded-full text-sm font-medium border transition-all',
        active
          ? 'bg-primary text-white border-primary shadow-md scale-105'
          : 'bg-white text-ink-mid border-border-soft hover:border-primary/40 hover:text-primary',
      )}
    >
      <Icon size={15} />
      {label}
    </button>
  );
}

function ViewBtn({
  Icon,
  label,
  active,
  onClick,
}: {
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'h-7 px-3 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors',
        active ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
      )}
    >
      <Icon size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function EmptyState({
  onClearFilters,
  hasFilters,
}: {
  onClearFilters: () => void;
  hasFilters: boolean;
}) {
  return (
    <div className="text-center py-16 sm:py-24">
      <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-surface-low mb-4">
        <Search size={32} className="text-ink-dim" />
      </div>
      <h3 className="text-xl font-semibold mb-2">Sonuç bulunamadı</h3>
      <p className="text-sm text-ink-dim max-w-sm mx-auto mb-6">
        Farklı bir hizmet, şehir veya kategori dene. Yakındaki tüm işletmeleri görmek için
        filtreleri kaldır.
      </p>
      {hasFilters && (
        <button
          onClick={onClearFilters}
          className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          <X size={14} />
          Filtreleri temizle
        </button>
      )}
    </div>
  );
}
