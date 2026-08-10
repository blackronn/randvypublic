'use client';
import { useRef, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Search, MapPin, Calendar, Star, Heart,
  ChevronLeft, ChevronRight, Users, BarChart3, Smartphone,
} from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { BusinessCard } from '@/components/business/BusinessCard';
import { HeroParticles } from '@/components/HeroParticles';
import { RotatingCategory } from '@/components/RotatingCategory';
import { PlatformStats } from '@/components/home/PlatformStats';
import { useBusinesses, useServiceCategories } from '@/hooks/useBusinesses';
import { categoryImage } from '@/lib/category-images';

export default function HomePage() {
  const { data: bizData, isLoading: bizLoading } = useBusinesses({ limit: 8 });
  const popular = [...(bizData?.items ?? [])]
    .sort((a, b) => (b.avgRating ?? b.ratingAvg ?? 0) - (a.avgRating ?? a.ratingAvg ?? 0))
    .slice(0, 4);

  // Kategoriler API'den — admin sırasına (sortOrder) uyar, yeni kategoriler otomatik gelir.
  const { data: catData } = useServiceCategories();
  // useMemo ŞART: yoksa her render'da yeni dizi → useEffect([categories]) → setCatNav
  // → yeni render → sonsuz döngü (sayfa donar/tıklanmaz).
  const categories = useMemo(
    () =>
      catData && catData.length
        ? catData
            .map((c) => ({ slug: c.slug ?? '', label: categoryLabel(c.slug, c.name), iconUrl: c.iconUrl ?? null }))
            .filter((c) => c.slug)
        : CATEGORIES,
    [catData],
  );

  // Masaüstü kaydırma okları — uçlarda butonları sön/aç.
  const catRowRef = useRef<HTMLDivElement>(null);
  const [catNav, setCatNav] = useState({ left: false, right: true });
  const syncCatNav = () => {
    const el = catRowRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    // Değer değişmediyse aynı objeyi döndür → gereksiz re-render olmaz (döngü emniyeti).
    setCatNav((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };
  useEffect(() => {
    syncCatNav();
    const onResize = () => syncCatNav();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories]);
  const scrollCats = (dir: -1 | 1) => {
    const el = catRowRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <>
      {/* Hero */}
      <section className="relative bg-gradient-to-br from-primary-700 via-primary to-primary-500 text-white overflow-hidden">
        {/* Aurora derinlik — süzülen ışık lekeleri */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 -left-16 h-72 w-72 rounded-full bg-primary-300/30 blur-3xl motion-safe:animate-blob-drift" />
          <div className="absolute top-8 right-0 h-80 w-80 rounded-full bg-white/10 blur-3xl motion-safe:animate-blob-drift [animation-delay:-5s]" />
          <div className="absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-primary-400/25 blur-3xl motion-safe:animate-blob-drift [animation-delay:-9s]" />
        </div>
        {/* Takımyıldız parçacık alanı — canvas, kütüphanesiz, motion-safe + perf güvenli */}
        <HeroParticles />
        {/* Sol içerik tarafında okunabilirlik için yumuşak scrim */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary-800/30 via-transparent to-transparent" />
        <div className="relative max-w-container mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
          <div className="lg:grid lg:grid-cols-2 lg:gap-16 lg:items-center">
            {/* Left */}
            <div>
              <span className="inline-flex items-center px-3 py-1 mb-6 text-xs font-semibold tracking-wide bg-white/15 rounded-full border border-white/20">
                Türkiye'nin yeni nesil randevu platformu
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold leading-[1.1] tracking-tight mb-5 min-h-[140px] sm:min-h-0">
                Saniyeler içinde<br />
                <RotatingCategory /><br />
                randevusu al.
              </h1>
              <p className="text-base sm:text-lg text-white/80 mb-8 leading-relaxed max-w-lg">
                Kuaför, güzellik salonu, masaj, sağlık ve daha fazlasında binlerce işletme arasından seçim yap.
              </p>
              <form
                action="/search"
                method="get"
                className="bg-white rounded-2xl p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 shadow-lift max-w-2xl"
              >
                <div className="flex min-w-0 items-center gap-2 px-4 h-12 text-ink">
                  <Search size={16} className="text-ink-dim shrink-0" />
                  <input
                    name="search"
                    placeholder="Hizmet veya işletme ara"
                    className="min-w-0 flex-1 bg-transparent outline-none text-sm placeholder:text-ink-dim"
                  />
                </div>
                <div className="flex min-w-0 items-center gap-2 px-4 h-12 border-t sm:border-t-0 sm:border-l border-border-soft text-ink">
                  <MapPin size={16} className="text-ink-dim shrink-0" />
                  <input
                    name="city"
                    placeholder="Şehir"
                    className="min-w-0 flex-1 bg-transparent outline-none text-sm placeholder:text-ink-dim"
                  />
                </div>
                <Button type="submit" size="md" className="h-12 px-6 sm:col-span-2 lg:col-span-1">
                  Ara
                </Button>
              </form>
            </div>

            {/* Right — appointment card preview (real component, not a fake screenshot) */}
            <div className="hidden lg:flex justify-end">
              <div className="bg-white rounded-3xl shadow-[0_24px_64px_rgba(0,0,0,0.20)] p-5 w-[272px] text-ink">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-primary text-white grid place-items-center font-bold text-sm shrink-0">
                    L
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">Lara Beauty Studio</p>
                    <p className="text-xs text-ink-dim">Kadıköy, İstanbul</p>
                  </div>
                  <div className="ml-auto flex items-center gap-1 shrink-0">
                    <Star size={11} className="fill-star text-star" />
                    <span className="text-xs font-semibold text-ink">4.9</span>
                  </div>
                </div>

                <div className="bg-surface-low rounded-xl p-3 mb-3">
                  <p className="text-[10px] text-ink-dim uppercase tracking-widest mb-1">Seçilen hizmet</p>
                  <p className="font-semibold text-sm">Saç Boyama + Fön</p>
                  <p className="text-xs text-ink-dim mt-0.5">60 dk · ₺850</p>
                </div>

                <div className="flex items-center gap-3 bg-primary-50 rounded-xl p-3 mb-4">
                  <Calendar size={15} className="text-primary shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-ink">Sal, 3 Haz 2026</p>
                    <p className="text-xs text-ink-dim">14:30 · Ayşe K.</p>
                  </div>
                </div>

                <div className="flex gap-2 mb-3">
                  <div className="flex-1 h-10 bg-primary rounded-xl grid place-items-center text-white text-xs font-semibold">
                    Randevuyu Onayla
                  </div>
                  <div className="h-10 w-10 border border-border-soft rounded-xl grid place-items-center">
                    <Heart size={14} className="text-ink-dim" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-success block shrink-0" />
                  <p className="text-[11px] text-ink-dim">Anında onay aktif</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-16">
        <div className="flex items-baseline justify-between mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold">Kategoriye göre keşfet</h2>
            <p className="text-ink-dim mt-1 text-sm">İhtiyacın olan her şey tek bir yerde.</p>
          </div>
          <Link
            href="/search"
            className="hidden sm:flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-700 transition-colors"
          >
            Tümünü gör <ChevronRight size={14} />
          </Link>
        </div>
        {/* Yatay kaydırmalı şerit — web + mobil; masaüstünde sol/sağ ok butonları */}
        <div className="relative">
          <button
            type="button"
            onClick={() => scrollCats(-1)}
            aria-label="Geri kaydır"
            className={`hidden lg:flex absolute left-0 top-1/2 z-10 h-10 w-10 -translate-y-1/2 -translate-x-1/2 items-center justify-center rounded-full border border-border-soft bg-white text-ink shadow-lift transition hover:bg-surface-low ${!catNav.left ? 'pointer-events-none opacity-0' : ''}`}
          >
            <ChevronLeft size={18} />
          </button>
          <div
            ref={catRowRef}
            onScroll={syncCatNav}
            className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 pb-1"
          >
          {categories.map((cat) => {
            const img = categoryImage(cat.slug, cat.iconUrl);
            return (
              <Link
                key={cat.slug}
                href={`/search?category=${cat.slug}`}
                className="group relative shrink-0 w-36 sm:w-44 lg:w-52 aspect-[4/5] rounded-2xl overflow-hidden border border-border-soft hover:shadow-lift transition-all snap-start"
              >
                {img ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={img}
                    alt={cat.label}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-primary-100 to-secondary-container" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                <span className="absolute bottom-3 inset-x-3 text-white font-bold text-sm sm:text-base leading-tight drop-shadow-sm">
                  {cat.label}
                </span>
              </Link>
            );
          })}
          </div>
          <button
            type="button"
            onClick={() => scrollCats(1)}
            aria-label="İleri kaydır"
            className={`hidden lg:flex absolute right-0 top-1/2 z-10 h-10 w-10 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full border border-border-soft bg-white text-ink shadow-lift transition hover:bg-surface-low ${!catNav.right ? 'pointer-events-none opacity-0' : ''}`}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </section>

      {/* Popüler işletmeler - tüketici odaklı, gerçek mekanlar */}
      {(bizLoading || popular.length > 0) && (
        <section className="max-w-container mx-auto px-4 sm:px-6 pb-16">
          <div className="flex items-baseline justify-between mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold">Popüler işletmeler</h2>
              <p className="text-ink-dim mt-1 text-sm">En yüksek puanlı, en çok tercih edilen mekanlar.</p>
            </div>
            <Link
              href="/search"
              className="hidden sm:flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-700 transition-colors"
            >
              Tümünü gör <ChevronRight size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {bizLoading
              ? [...Array(4)].map((_, i) => (
                  <div key={i} className="rounded-xl overflow-hidden border border-border-soft bg-white">
                    <div className="aspect-[16/10] bg-surface-dim animate-pulse" />
                    <div className="p-4 space-y-2">
                      <div className="h-4 w-3/4 bg-surface-dim rounded animate-pulse" />
                      <div className="h-3 w-1/2 bg-surface-dim rounded animate-pulse" />
                    </div>
                  </div>
                ))
              : popular.map((b) => <BusinessCard key={b.id} business={b} />)}
          </div>
          <PlatformStats />
          <Link
            href="/search"
            className="sm:hidden mt-6 flex items-center justify-center gap-1 text-sm font-semibold text-primary"
          >
            Tüm işletmeleri gör <ChevronRight size={14} />
          </Link>
        </section>
      )}

      {/* How it works */}
      <section className="bg-surface-low py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-extrabold mb-14">Nasıl çalışır?</h2>
          <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-soft">
            {STEPS.map((s, i) => (
              <div
                key={s.title}
                className="py-8 sm:py-0 sm:px-10 first:sm:pl-0 last:sm:pr-0"
              >
                <span className="block text-[5rem] font-black text-primary/10 leading-none select-none -mb-2">
                  0{i + 1}
                </span>
                <h3 className="text-xl font-bold mt-3 mb-2">{s.title}</h3>
                <p className="text-sm text-ink-dim leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* For Business CTA */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-16">
        <div className="bg-primary rounded-3xl overflow-hidden">
          <div className="px-8 sm:px-12 py-10 sm:py-12 lg:grid lg:grid-cols-2 lg:gap-16 lg:items-center">
            {/* Left */}
            <div className="text-white">
              <h2 className="text-2xl sm:text-3xl font-extrabold mb-3">
                İşletmen mi var? Büyüt.
              </h2>
              <p className="text-white/75 mb-8 leading-relaxed max-w-md">
                Online randevu, müşteri yönetimi, rapor ve ödeme tek panelde. Uygun yeni aboneliklerde App Store veya Google Play üzerinden 1 ay ücretsiz dene.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/register-business">
                  <Button size="lg" className="bg-white text-primary hover:bg-primary-100 font-semibold">
                    İşletme Kaydı Aç
                  </Button>
                </Link>
                <Link href="/for-business">
                  <Button
                    size="lg"
                    variant="outline"
                    className="text-white border-white/30 hover:bg-white/10 hover:border-white/50"
                  >
                    Detaylar
                  </Button>
                </Link>
              </div>
            </div>

            {/* Right — feature grid */}
            <div className="hidden lg:grid grid-cols-2 gap-3 mt-8 lg:mt-0">
              {CTA_FEATURES.map((f) => (
                <div key={f.label} className="bg-white/10 rounded-2xl p-4 flex items-center gap-3">
                  <div className="w-9 h-9 bg-white/15 rounded-xl grid place-items-center shrink-0">
                    <f.icon size={16} className="text-white" />
                  </div>
                  <span className="text-sm font-medium text-white/90">{f.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

const CATEGORIES = [
  { label: 'Kuaför', slug: 'kuafor', iconUrl: null },
  { label: 'Güzellik Merkezi', slug: 'guzellik-merkezi', iconUrl: null },
  { label: 'Masaj & Spa', slug: 'masaj-spa', iconUrl: null },
  { label: 'Tırnak Salonu', slug: 'tirnak-bakimi', iconUrl: null },
  { label: 'Berber', slug: 'erkek-berberi', iconUrl: null },
  { label: 'Dişçi', slug: 'disci', iconUrl: null },
  { label: 'Kişisel Antrenör', slug: 'kisiselantrenor', iconUrl: null },
];

function categoryLabel(slug?: string | null, name?: string | null) {
  if (slug === 'tirnak-bakimi') return 'Tırnak Salonu';
  return name ?? '';
}

const STEPS = [
  {
    title: 'Keşfet',
    desc: 'Yakınındaki en iyi işletmeleri bul. Filtrele, karşılaştır, değerlendirmeleri oku.',
  },
  {
    title: 'Seç',
    desc: 'Beğendiğin hizmeti, personeli ve uygun saati seç. Tümü birkaç tıkta.',
  },
  {
    title: 'Al',
    desc: 'Anında onay. Hatırlatma bildirimleri ile hiç randevuyu kaçırma.',
  },
];

const CTA_FEATURES = [
  { icon: Calendar, label: 'Online Randevu' },
  { icon: Users, label: 'Müşteri Takibi' },
  { icon: BarChart3, label: 'Anlık Raporlar' },
  { icon: Smartphone, label: 'Mobil Uygulama' },
];
