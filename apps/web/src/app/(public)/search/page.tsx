'use client';
import { Suspense, useState, useMemo, useEffect, useRef } from 'react';
import nextDynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  MapPin,
  List,
  Map,
  Scissors,
  Sparkles,
  Smile,
  Star,
  Heart,
  X,
  ChevronDown,
} from '@/components/icons';
import { useBusinesses } from '@/hooks/useBusinesses';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { BusinessCard } from '@/components/business/BusinessCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { api, unwrap } from '@/lib/api';
import { cn } from '@/lib/utils';

interface LocationData {
  city: string;
  districts: string[];
  count: number;
}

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
  disci: Smile,
  kisiselantrenor: Heart,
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
  const [district, setDistrict] = useState(params.get('district') ?? '');
  const [categorySlug, setCategorySlug] = useState(params.get('category') ?? '');
  const [sortBy, setSortBy] = useState<'rating' | 'reviews' | 'name'>('rating');
  const [locationOpen, setLocationOpen] = useState(false);

  // Tüm şehirler + ilçeleri (autocomplete için)
  const { data: locationsData } = useQuery({
    queryKey: ['locations'],
    queryFn: () =>
      api.get<{ data: { locations: LocationData[] } }>('/api/businesses/locations').then(unwrap),
    staleTime: 1000 * 60 * 10, // 10 dk cache
  });
  const allLocations = locationsData?.locations ?? [];

  const { data: categories } = useServiceCategories();
  const queryParams = useMemo(
    () => ({
      search: search || undefined,
      city: city || undefined,
      district: district || undefined,
      category: categorySlug || undefined,
      limit: 30,
    }),
    [search, city, district, categorySlug],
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

  const hasActiveFilters = !!(search || city || district || categorySlug);

  const clearFilters = () => {
    setSearch('');
    setCity('');
    setDistrict('');
    setCategorySlug('');
  };

  // Şehir değişince ilçe sıfırlanır
  const selectCity = (newCity: string) => {
    setCity(newCity);
    setDistrict('');
    setLocationOpen(false);
  };

  const selectDistrict = (newDistrict: string) => {
    setDistrict(newDistrict);
    setLocationOpen(false);
  };

  return (
    <div>
      {/* ── Hero Search Banner ────────────────────────────────────────────── */}
      <div className="relative bg-gradient-to-br from-primary via-primary to-primary/90">
        {/* Dekoratif şekiller — overflow-hidden'ı SADECE bunlara uygula; hero'yu kırpma
            (yoksa masaüstünde aşağı açılan konum popover'ı kırpılıp "altta kalıyor"du) */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/3" />
          <div className="absolute bottom-0 left-0 w-72 h-72 bg-white/5 rounded-full translate-y-1/2 -translate-x-1/3" />
        </div>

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

            {/* Konum picker — şehir + ilçe popover'ı */}
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <button
                onClick={() => setLocationOpen(!locationOpen)}
                className="w-full h-12 flex items-center gap-3 px-4 text-left hover:bg-surface-low/50 rounded-xl transition-colors"
              >
                <MapPin size={18} className="text-ink-dim shrink-0" />
                <span className={cn('flex-1 truncate', !city && 'text-ink-dim')}>
                  {city && district ? `${district}, ${city}` : city || 'Şehir, ilçe seç'}
                </span>
                {(city || district) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setCity('');
                      setDistrict('');
                    }}
                    className="text-ink-dim hover:text-ink p-1 -m-1"
                    aria-label="Konumu temizle"
                  >
                    <X size={14} />
                  </button>
                )}
                <ChevronDown
                  size={14}
                  className={cn('text-ink-dim transition-transform', locationOpen && 'rotate-180')}
                />
              </button>

              {locationOpen && (
                <LocationPopover
                  locations={allLocations}
                  selectedCity={city}
                  selectedDistrict={district}
                  onSelectCity={selectCity}
                  onSelectDistrict={selectDistrict}
                  onClose={() => setLocationOpen(false)}
                />
              )}
            </div>

            <button
              onClick={() => setLocationOpen(false)}
              className="h-12 px-6 rounded-xl bg-primary text-white font-semibold hover:bg-primary/90 transition-colors text-sm sm:text-base whitespace-nowrap"
            >
              Ara
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
        {/* ── Kategori Çipleri ─────────────────────────────────────────────── */}
        {/* relative+z-0: overflow-x-auto burada stacking context oluşturuyor; popover (z-50)
            mobilde bunun ÜZERİNE binsin diye chip container'ı z-0'a indiriyoruz */}
        <div className="relative z-0 flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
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
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'rating' | 'reviews' | 'name')}
                className="h-9 pl-3 pr-9 rounded-lg border border-border-soft bg-white text-sm font-medium text-ink appearance-none cursor-pointer focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
              >
                <option value="rating">Puana göre</option>
                <option value="reviews">En çok yorum</option>
                <option value="name">İsme göre</option>
              </select>
              <ChevronDown size={15} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none" />
            </div>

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
              <div
                key={i}
                className="rounded-xl overflow-hidden border border-border-soft bg-white motion-safe:animate-fade-in"
                style={{ animationDelay: `${i * 60}ms` }}
              >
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

function LocationPopover({
  locations,
  selectedCity,
  selectedDistrict,
  onSelectCity,
  onSelectDistrict,
  onClose,
}: {
  locations: LocationData[];
  selectedCity: string;
  selectedDistrict: string;
  onSelectCity: (city: string) => void;
  onSelectDistrict: (district: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'cities' | 'districts'>(selectedCity ? 'districts' : 'cities');
  const [filter, setFilter] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Dış tıklamada kapat + mobilde arka plan scroll kilidi
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDoc);
    // Mobilde fixed popover, input'a basınca arka plan kayınca "üste kayıyor" gibi
    // görünüyordu → açıkken body scroll'ü kilitle.
    const isMobile =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches;
    const prevOverflow = document.body.style.overflow;
    if (isMobile) document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('mousedown', onDoc);
      if (isMobile) document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const cityData = locations.find((l) => l.city === selectedCity);
  const districts = cityData?.districts ?? [];

  const filteredCities = filter
    ? locations.filter((l) => l.city.toLowerCase().includes(filter.toLowerCase()))
    : locations;

  const filteredDistricts = filter
    ? districts.filter((d) => d.toLowerCase().includes(filter.toLowerCase()))
    : districts;

  return (
    <>
      {/* Mobilde tam-ekran modal backdrop'ı — alt katmandaki chip'lerin altında kalma sorunu son */}
      <div
        className="sm:hidden fixed inset-0 z-[90] bg-black/30"
        onClick={() => {
          /* dış tıklamayı kapsa — ref hook'u dış click handler'ı zaten yönetiyor */
        }}
        aria-hidden
      />
    <div
      ref={ref}
      className="fixed sm:absolute z-[100] sm:z-[60] inset-x-4 top-16 sm:inset-auto sm:mt-2 sm:left-0 sm:right-auto sm:w-80 max-h-[75vh] sm:max-h-none overflow-hidden bg-white rounded-2xl shadow-2xl border border-border-soft flex flex-col"
    >
      {/* Tab header — şehir varsa ilçe sekmesi de aktif */}
      <div className="flex border-b border-border-soft">
        <button
          onClick={() => setTab('cities')}
          className={cn(
            'flex-1 h-11 text-sm font-medium transition-colors',
            tab === 'cities' ? 'text-primary border-b-2 border-primary' : 'text-ink-dim',
          )}
        >
          Şehir
        </button>
        <button
          onClick={() => setTab('districts')}
          disabled={!selectedCity}
          className={cn(
            'flex-1 h-11 text-sm font-medium transition-colors',
            tab === 'districts' ? 'text-primary border-b-2 border-primary' : 'text-ink-dim',
            !selectedCity && 'opacity-40 cursor-not-allowed',
          )}
        >
          İlçe {selectedCity && `(${districts.length})`}
        </button>
      </div>

      {/* Arama input */}
      <div className="p-2 border-b border-border-soft">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none" />
          <input
            type="text"
            placeholder={tab === 'cities' ? 'Şehir ara...' : 'İlçe ara...'}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      {/* Liste */}
      <div className="max-h-72 overflow-y-auto">
        {tab === 'cities' ? (
          filteredCities.length === 0 ? (
            <p className="text-center py-6 text-sm text-ink-dim">Şehir bulunamadı</p>
          ) : (
            filteredCities.map((l) => (
              <button
                key={l.city}
                onClick={() => onSelectCity(l.city)}
                className={cn(
                  'w-full text-left px-4 py-2.5 text-sm hover:bg-surface-low flex items-center justify-between transition-colors',
                  selectedCity === l.city && 'bg-primary-50 text-primary font-medium',
                )}
              >
                <span>{l.city}</span>
                <span className="text-xs text-ink-dim">{l.count} işletme</span>
              </button>
            ))
          )
        ) : !selectedCity ? (
          <p className="text-center py-6 text-sm text-ink-dim">Önce şehir seç</p>
        ) : filteredDistricts.length === 0 ? (
          <p className="text-center py-6 text-sm text-ink-dim">İlçe bulunamadı</p>
        ) : (
          <>
            <button
              onClick={() => onSelectDistrict('')}
              className={cn(
                'w-full text-left px-4 py-2.5 text-sm hover:bg-surface-low font-medium transition-colors border-b border-border-soft',
                !selectedDistrict && 'bg-primary-50 text-primary',
              )}
            >
              Tüm ilçeler ({districts.length})
            </button>
            {filteredDistricts.map((d) => (
              <button
                key={d}
                onClick={() => onSelectDistrict(d)}
                className={cn(
                  'w-full text-left px-4 py-2.5 text-sm hover:bg-surface-low transition-colors',
                  selectedDistrict === d && 'bg-primary-50 text-primary font-medium',
                )}
              >
                {d}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
    </>
  );
}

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
          ? 'bg-primary text-white border-primary shadow-lift'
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
