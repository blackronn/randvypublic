'use client';
import { useMemo, useState, useRef, useEffect } from 'react';
import {
  MapPin, Phone, Mail, Share2, Heart, Clock, BadgeCheck, X,
  ChevronLeft, ChevronRight, Globe, Calendar, Star, Search, Image as ImageIcon,
} from '@/components/icons';
import { useRouter } from 'next/navigation';
import { useBusiness, useBusinessReviews } from '@/hooks/useBusinesses';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { resolveImageUrl } from '@/lib/resolve-url';
import { Avatar } from '@/components/ui/Avatar';
import { Rating } from '@/components/ui/Rating';
import { ServiceAccordion } from '@/components/business/ServiceAccordion';
import { RatingDistribution } from '@/components/business/RatingDistribution';
import { BusinessLocationMap } from '@/components/business/BusinessLocationMap';
import { cn } from '@/lib/utils';
import type { BusinessDetail } from '@/types';

type SectionId = 'services' | 'portfolio' | 'staff' | 'reviews';
const ALL_SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'services', label: 'Hizmetler' },
  { id: 'portfolio', label: 'Portfolyo' },
  { id: 'staff', label: 'Personel' },
  { id: 'reviews', label: 'Yorumlar' },
];

const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

const PLATFORM_LABEL: Record<string, string> = {
  INSTAGRAM: 'Instagram', FACEBOOK: 'Facebook', TWITTER: 'X', TIKTOK: 'TikTok', YOUTUBE: 'YouTube', WEBSITE: 'Web Sitesi',
};

export default function BusinessProfileClient({ initial }: { initial: BusinessDetail }) {
  const { data: business = initial } = useBusiness(initial.slug);
  const { data: reviewsData } = useBusinessReviews(business.id);
  const [serviceSearch, setServiceSearch] = useState('');
  const [activeSection, setActiveSection] = useState<SectionId>('services');

  // Favori
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [isFav, setIsFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  useEffect(() => {
    if (!user) { setIsFav(false); return; }
    api
      .get(`/api/favorites/${business.id}/status`)
      .then((r) => setIsFav(!!((r.data?.data ?? r.data) as { isFavorite?: boolean })?.isFavorite))
      .catch(() => {});
  }, [user, business.id]);
  const toggleFav = async () => {
    if (!user) { router.push(`/login?redirect=/salon/${business.slug}`); return; }
    if (favBusy) return;
    setFavBusy(true);
    const next = !isFav;
    setIsFav(next); // optimistic
    try {
      if (next) await api.post(`/api/favorites/${business.id}`);
      else await api.delete(`/api/favorites/${business.id}`);
    } catch {
      setIsFav(!next); // hata → geri al
    } finally {
      setFavBusy(false);
    }
  };

  const cover = resolveImageUrl(business.coverUrl);
  const logo = resolveImageUrl(business.avatarUrl);
  const photos = useMemo(() => {
    const list: string[] = [];
    if (cover) list.push(cover);
    (business.images ?? []).forEach((g) => {
      const u = resolveImageUrl(g.url);
      if (u && !list.includes(u)) list.push(u);
    });
    return list;
  }, [cover, business.images]);
  const portfolioPhotos = useMemo(
    () => (business.portfolioImages ?? []).map((image) => ({
      id: image.id,
      url: resolveImageUrl(image.url),
      caption: image.caption ?? null,
    })).filter((image): image is { id: string; url: string; caption: string | null } => !!image.url),
    [business.portfolioImages],
  );

  const [lightbox, setLightbox] = useState<number | null>(null);
  const [lightboxPhotos, setLightboxPhotos] = useState<string[]>(photos);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [heroIdx, setHeroIdx] = useState(0);

  const hasStaff = (business.staff ?? []).length > 0;
  const hasPortfolio = portfolioPhotos.length > 0;
  const navSections = ALL_SECTIONS.filter((s) => {
    if (s.id === 'staff') return hasStaff;
    if (s.id === 'portfolio') return hasPortfolio;
    return true;
  });

  const filteredServices = useMemo(() => {
    if (!serviceSearch) return business.services ?? [];
    const q = serviceSearch.toLowerCase();
    return (business.services ?? []).filter(
      (s) => s.name.toLowerCase().includes(q) || s.description?.toLowerCase().includes(q),
    );
  }, [business.services, serviceSearch]);

  const sectionRefs = {
    services: useRef<HTMLElement>(null),
    portfolio: useRef<HTMLElement>(null),
    staff: useRef<HTMLElement>(null),
    reviews: useRef<HTMLElement>(null),
  };

  // Sticky nav underline tracking
  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    (['services', 'portfolio', 'staff', 'reviews'] as SectionId[]).forEach((id) => {
      const el = sectionRefs[id].current;
      if (!el) return;
      const obs = new IntersectionObserver(
        ([entry]) => { if (entry.isIntersecting) setActiveSection(id); },
        { rootMargin: '-130px 0px -65% 0px', threshold: 0 },
      );
      obs.observe(el);
      observers.push(obs);
    });
    return () => observers.forEach((o) => o.disconnect());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStaff]);

  // Lightbox: klavye + scroll kilidi
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      else if (e.key === 'ArrowRight') setLightbox((i) => (i === null ? i : (i + 1) % lightboxPhotos.length));
      else if (e.key === 'ArrowLeft') setLightbox((i) => (i === null ? i : (i - 1 + lightboxPhotos.length) % lightboxPhotos.length));
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox, lightboxPhotos.length]);

  useEffect(() => {
    setLightboxPhotos(photos);
  }, [photos]);

  const scrollTo = (id: SectionId) => {
    const el = sectionRefs[id].current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  const share = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: business.name, text: `${business.name} ile online randevu al`, url: window.location.href });
      } catch {/* iptal */}
    } else if (typeof navigator !== 'undefined') {
      await navigator.clipboard.writeText(window.location.href);
      alert('Bağlantı kopyalandı');
    }
  };

  const fullAddress = [
    business.address?.street,
    business.address?.district,
    business.address?.city,
    business.address?.postalCode,
  ].filter(Boolean).join(', ');

  const todayHours = (business.workingHours ?? []).find((h) => h.dayOfWeek === new Date().getDay());

  const ratingValue = business.avgRating ?? business.ratingAvg ?? 0;
  const RatingPill = ({ size = 'md' }: { size?: 'sm' | 'md' }) =>
    ratingValue > 0 ? (
      <span className={cn(
        'inline-flex items-center gap-1 rounded-full bg-primary-50 font-bold text-primary-700',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm',
      )}>
        <Star size={size === 'sm' ? 12 : 14} className="fill-star text-star" />
        {ratingValue.toFixed(1)}
        <span className="font-medium text-primary-700/60">({business.reviewCount ?? 0})</span>
      </span>
    ) : (
      <span className="text-xs text-ink-dim">Henüz puan yok</span>
    );

  return (
    <div className="pb-24 lg:pb-0">
      <div className="max-w-container mx-auto px-4 sm:px-6 pt-4 sm:pt-6">

        {/* ── FOTO GALERİ (hero) ── */}
        {photos.length > 0 ? (
          <div className="mb-5 space-y-2">
            <div className="relative w-full h-60 sm:h-80 md:h-[26rem] rounded-2xl overflow-hidden bg-surface-dim group">
              <button type="button" onClick={() => { setLightboxPhotos(photos); setLightbox(heroIdx); }} className="block w-full h-full" aria-label="Fotoğrafı büyüt">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[heroIdx]} alt={business.name} className="w-full h-full object-cover transition-opacity duration-300" />
              </button>
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setHeroIdx((i) => (i - 1 + photos.length) % photos.length); }}
                    aria-label="Önceki fotoğraf"
                    className="absolute top-1/2 -translate-y-1/2 left-3 sm:left-4 h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/95 hover:bg-white text-ink shadow-lift grid place-items-center transition-colors z-10 active:scale-95"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setHeroIdx((i) => (i + 1) % photos.length); }}
                    aria-label="Sonraki fotoğraf"
                    className="absolute top-1/2 -translate-y-1/2 right-3 sm:right-4 h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/95 hover:bg-white text-ink shadow-lift grid place-items-center transition-colors z-10 active:scale-95"
                  >
                    <ChevronRight size={22} />
                  </button>
                  <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 bg-black/55 backdrop-blur text-white rounded-full px-3 py-1 text-xs font-semibold">
                    {heroIdx + 1} / {photos.length}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setLightboxPhotos(photos); setLightbox(heroIdx); }}
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-white/95 backdrop-blur rounded-full px-3 py-1.5 text-sm font-semibold text-ink shadow hover:bg-white"
                  >
                    <ImageIcon size={15} /> {photos.length} fotoğraf
                  </button>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {photos.slice(0, 6).map((p, i) => {
                  const showMore = i === 5 && photos.length > 6;
                  const active = i === heroIdx;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => (showMore ? (setLightboxPhotos(photos), setLightbox(heroIdx)) : setHeroIdx(i))}
                      className={cn(
                        'relative h-16 sm:h-20 rounded-xl overflow-hidden bg-surface-dim group transition-all',
                        active ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : 'opacity-80 hover:opacity-100',
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p} alt="" className="w-full h-full object-cover" />
                      {showMore && (
                        <span className="absolute inset-0 bg-black/55 grid place-items-center text-white text-sm font-semibold">
                          +{photos.length - 6}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="mb-5 h-44 sm:h-56 rounded-2xl bg-gradient-to-br from-primary-100 via-surface-low to-surface-dim grid place-items-center text-ink-dim text-sm">
            Henüz fotoğraf eklenmemiş
          </div>
        )}

        {/* ── KİMLİK KARTI ── */}
        <div className="relative mb-6 bg-white rounded-2xl shadow-card p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
            {/* Logo yalnızca gerçek görsel varsa — boş "B" placeholder'ı gösterme */}
            {logo && (
              <Avatar src={logo} name={business.name} size={88} className="ring-4 ring-white shadow-card shrink-0" />
            )}
            <div className="flex-1 min-w-0 w-full">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight flex items-center gap-2">
                    <span className="truncate">{business.name}</span>
                    {business.isVerified && <BadgeCheck size={22} className="text-primary shrink-0" />}
                  </h1>
                  {business.category?.name && (
                    <p className="text-sm text-ink-dim mt-1">{business.category.name}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={share} aria-label="Paylaş" className="h-10 w-10 rounded-full border border-border-soft hover:bg-surface-low grid place-items-center transition-colors active:scale-95">
                    <Share2 size={16} />
                  </button>
                  <button
                    aria-label={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    onClick={toggleFav}
                    disabled={favBusy}
                    className={cn(
                      'h-10 w-10 rounded-full border grid place-items-center transition-colors active:scale-95',
                      isFav ? 'border-primary bg-primary-50 text-primary' : 'border-border-soft hover:bg-surface-low',
                    )}
                  >
                    <Heart size={16} className={isFav ? 'fill-current' : ''} />
                  </button>
                  {/* Desktop/tablet birincil CTA (mobilde alt bar var) */}
                  <button
                    onClick={() => scrollTo('services')}
                    className="hidden sm:inline-flex items-center gap-2 h-10 px-5 rounded-full bg-primary text-white text-sm font-semibold hover:bg-primary-700 transition-colors active:scale-[0.98]"
                  >
                    <Calendar size={16} /> Randevu Al
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 mt-3">
                <RatingPill />
                {business.address?.city && (
                  <span className="inline-flex items-center gap-1 text-sm text-ink-mid">
                    <MapPin size={14} className="text-ink-dim" />
                    {business.address.district ? `${business.address.district}, ` : ''}{business.address.city}
                  </span>
                )}
                {todayHours && (
                  <span className="inline-flex items-center gap-1 text-sm">
                    <Clock size={14} className="text-ink-dim" />
                    {todayHours.isClosed ? (
                      <span className="text-danger font-medium">Bugün kapalı</span>
                    ) : (
                      <span className="text-success font-medium">
                        Bugün açık · {todayHours.openTime}-{todayHours.closeTime}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── 2-KOLON ── */}
        <div className="lg:grid lg:grid-cols-3 lg:gap-8 pb-12">
          {/* ANA KOLON */}
          <div className="lg:col-span-2">
            {/* Sticky bölüm nav */}
            <div className="sticky top-16 z-30 bg-surface/95 backdrop-blur -mx-4 sm:mx-0 px-4 sm:px-0 mb-6">
              <div className="flex gap-1 border-b border-border-soft overflow-x-auto no-scrollbar">
                {navSections.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => scrollTo(s.id)}
                    className={cn(
                      'shrink-0 px-4 py-3 text-sm font-semibold border-b-2 -mb-px transition-colors',
                      activeSection === s.id ? 'border-primary text-primary' : 'border-transparent text-ink-mid hover:text-ink',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-10">
              {/* HİZMETLER */}
              <Reveal>
                <section ref={sectionRefs.services} id="services" className="scroll-mt-32">
                  <SectionHeading title="Hizmetler" subtitle="Bir hizmet seç, uygun saati seç, anında onayla." />
                  <div className="relative mb-4">
                    <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none" />
                    <input
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Hizmet ara..."
                      className="w-full h-11 pl-10 pr-4 rounded-xl border border-border-soft bg-white text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                  <ServiceAccordion business={business} services={filteredServices} />
                </section>
              </Reveal>

              {/* PORTFOLYO */}
              {hasPortfolio && (
                <Reveal>
                  <section ref={sectionRefs.portfolio} id="portfolio" className="scroll-mt-32">
                    <SectionHeading title="Portfolyo" subtitle="İşletmenin tamamladığı işlerden örnekler." />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {portfolioPhotos.map((photo, index) => (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => {
                            setLightboxPhotos(portfolioPhotos.map((item) => item.url));
                            setLightbox(index);
                          }}
                          className="group relative aspect-square overflow-hidden rounded-2xl bg-surface-dim text-left"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photo.url} alt={photo.caption ?? 'Portfolyo fotoğrafı'} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                          {photo.caption && (
                            <span className="absolute inset-x-0 bottom-0 bg-black/45 px-3 py-2 text-xs font-medium text-white line-clamp-2">
                              {photo.caption}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                </Reveal>
              )}

              {/* PERSONEL */}
              {hasStaff && (
                <Reveal>
                  <section ref={sectionRefs.staff} id="staff" className="scroll-mt-32">
                    <SectionHeading title="Ekip" subtitle="Sana hizmet verecek uzmanlar." />
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {business.staff!.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-col items-center text-center p-4 rounded-2xl bg-white border border-border-soft transition-all motion-safe:hover:-translate-y-0.5 hover:shadow-card hover:border-primary/30"
                        >
                          <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={64} className="ring-2 ring-surface-dim" />
                          <p className="font-semibold text-sm mt-2.5 truncate w-full">{s.firstName}</p>
                          {s.bio && <p className="text-xs text-ink-dim mt-1 line-clamp-2">{s.bio}</p>}
                        </div>
                      ))}
                    </div>
                  </section>
                </Reveal>
              )}

              {/* YORUMLAR */}
              <Reveal>
                <section ref={sectionRefs.reviews} id="reviews" className="scroll-mt-32">
                  <SectionHeading
                    title="Değerlendirmeler"
                    subtitle={reviewsData?.total ? `${reviewsData.total} doğrulanmış yorum` : 'Henüz yorum yok'}
                  />
                  {reviewsData && reviewsData.total > 0 && (
                    <div className="bg-white rounded-2xl border border-border-soft p-5 mb-4">
                      <RatingDistribution
                        ratingAvg={reviewsData.ratingAvg ?? business.ratingAvg ?? 0}
                        total={reviewsData.total ?? business.reviewCount ?? 0}
                        counts={reviewsData.ratingCounts}
                      />
                    </div>
                  )}
                  <div className="space-y-3">
                    {(reviewsData?.items ?? []).map((r) => (
                      <div key={r.id} className="bg-white rounded-2xl border border-border-soft p-4 sm:p-5">
                        <div className="flex items-center gap-3 mb-2.5">
                          <Avatar src={r.customer.avatarUrl} name={`${r.customer.firstName} ${r.customer.lastName}`} size={40} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {r.customer?.firstName ?? 'Misafir'}{' '}
                              {r.customer?.lastName ? `${r.customer.lastName[0]}.` : ''}
                            </p>
                            <p className="text-xs text-ink-dim">{new Date(r.createdAt).toLocaleDateString('tr-TR')}</p>
                          </div>
                          <Rating value={r.rating} showValue={false} />
                        </div>
                        {r.comment && <p className="text-sm text-ink-mid leading-relaxed">{r.comment}</p>}
                      </div>
                    ))}
                    {(reviewsData?.items?.length ?? 0) === 0 && (
                      <div className="bg-white rounded-2xl border border-border-soft text-center py-12 text-ink-dim">
                        İlk yorumu sen bırak.
                      </div>
                    )}
                  </div>
                </section>
              </Reveal>
            </div>
          </div>

          {/* SAĞ SIDEBAR */}
          <aside className="lg:col-span-1 mt-8 lg:mt-0">
            <div className="lg:sticky lg:top-24 space-y-4">

              {/* Booking anchor (rail) - masaustunde sticky CTA */}
              <div className="bg-white rounded-2xl border border-border-soft p-5 shadow-soft">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">Hemen randevu al</p>
                    <p className="text-xs text-ink-dim mt-0.5">Anında onay, kuyrukta bekleme yok.</p>
                  </div>
                  <RatingPill size="sm" />
                </div>
                <button
                  onClick={() => scrollTo('services')}
                  className="w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl bg-primary text-white font-semibold hover:bg-primary-700 transition-colors active:scale-[0.99]"
                >
                  <Calendar size={18} /> Randevu Al
                </button>
              </div>

              {/* Harita */}
              <div className="bg-white rounded-2xl border border-border-soft overflow-hidden">
                <BusinessLocationMap
                  name={business.name}
                  fullAddress={fullAddress || 'Adres bilgisi mevcut değil'}
                  phone={business.phone}
                  lat={business.address?.latitude}
                  lng={business.address?.longitude}
                />
              </div>

              {/* Hakkında */}
              {business.description && (
                <SidebarCard title="Hakkında">
                  <p className={cn('text-sm text-ink-mid leading-relaxed whitespace-pre-line', !aboutOpen && 'line-clamp-5')}>
                    {business.description}
                  </p>
                  {business.description.length > 200 && (
                    <button onClick={() => setAboutOpen((v) => !v)} className="mt-2 text-xs font-semibold text-primary hover:text-primary-700">
                      {aboutOpen ? 'Daha az göster' : 'Devamını oku'}
                    </button>
                  )}
                </SidebarCard>
              )}

              {/* Çalışma saatleri */}
              {(business.workingHours ?? []).length > 0 && (
                <SidebarCard title="Çalışma Saatleri">
                  {todayHours && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-ink">Bugün</span>
                      <span className={cn(todayHours.isClosed ? 'text-ink-dim' : 'text-ink')}>
                        {todayHours.isClosed ? 'Kapalı' : `${todayHours.openTime} - ${todayHours.closeTime}`}
                      </span>
                    </div>
                  )}
                  <button onClick={() => setHoursOpen((v) => !v)} className="mt-3 text-xs font-semibold text-primary hover:text-primary-700">
                    {hoursOpen ? 'Gizle' : 'Tüm haftayı göster'}
                  </button>
                  {hoursOpen && (
                    <ul className="text-sm space-y-1.5 mt-3 pt-3 border-t border-border-soft">
                      {/* Pazartesi-once: panel ayar ekraniyla ayni sira. */}
                      {[...business.workingHours!]
                        .sort((a, b) => ((a.dayOfWeek + 6) % 7) - ((b.dayOfWeek + 6) % 7))
                        .map((h) => (
                        <li key={h.dayOfWeek} className="flex justify-between">
                          <span className="text-ink-mid">{DAYS[h.dayOfWeek === 0 ? 6 : h.dayOfWeek - 1]}</span>
                          <span className={cn(h.isClosed && 'text-ink-dim')}>
                            {h.isClosed ? 'Kapalı' : `${h.openTime} - ${h.closeTime}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SidebarCard>
              )}

              {/* İletişim */}
              {(business.phone || business.email) && (
                <SidebarCard title="İletişim">
                  <ul className="space-y-2.5 text-sm">
                    {business.phone && (
                      <li>
                        <a href={`tel:${business.phone}`} className="flex items-center gap-2.5 text-ink hover:text-primary transition-colors">
                          <Phone size={16} className="text-ink-dim shrink-0" /><span>{business.phone}</span>
                        </a>
                      </li>
                    )}
                    {business.email && (
                      <li>
                        <a href={`mailto:${business.email}`} className="flex items-center gap-2.5 text-ink hover:text-primary transition-colors break-all">
                          <Mail size={16} className="text-ink-dim shrink-0" /><span>{business.email}</span>
                        </a>
                      </li>
                    )}
                  </ul>
                </SidebarCard>
              )}

              {/* Sosyal medya */}
              {(business.socialLinks ?? []).length > 0 && (
                <SidebarCard title="Sosyal Medya">
                  <div className="flex flex-wrap gap-2">
                    {business.socialLinks!.map((sl) => (
                      <a
                        key={sl.platform}
                        href={sl.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-border-soft text-xs font-medium text-ink-mid hover:border-primary/40 hover:text-primary transition-colors"
                      >
                        <Globe size={13} />{PLATFORM_LABEL[sl.platform] ?? sl.platform}
                      </a>
                    ))}
                  </div>
                </SidebarCard>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* ── MOBİL STICKY BOOKING BAR ── */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-border-soft px-4 py-3 flex items-center gap-3"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold truncate leading-tight">{business.name}</p>
          <div className="mt-0.5"><RatingPill size="sm" /></div>
        </div>
        <button
          onClick={() => scrollTo('services')}
          className="shrink-0 inline-flex items-center gap-2 h-12 px-6 rounded-full bg-primary text-white font-semibold hover:bg-primary-700 transition-colors active:scale-[0.98]"
        >
          <Calendar size={18} /> Randevu Al
        </button>
      </div>

      {/* ── LIGHTBOX ── */}
      {lightbox !== null && lightboxPhotos[lightbox] && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex items-center justify-center"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <button type="button" onClick={() => setLightbox(null)} aria-label="Kapat" className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center z-10">
            <X size={22} />
          </button>
          <span className="absolute top-5 left-1/2 -translate-x-1/2 text-white/80 text-sm font-medium">{lightbox + 1} / {lightboxPhotos.length}</span>
          {lightboxPhotos.length > 1 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setLightbox((i) => (i === null ? i : (i - 1 + lightboxPhotos.length) % lightboxPhotos.length)); }} aria-label="Önceki" className="absolute left-3 sm:left-6 h-12 w-12 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center">
              <ChevronLeft size={26} />
            </button>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightboxPhotos[lightbox]} alt="" onClick={(e) => e.stopPropagation()} className="max-h-[85vh] max-w-[92vw] object-contain rounded-lg" />
          {lightboxPhotos.length > 1 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setLightbox((i) => (i === null ? i : (i + 1) % lightboxPhotos.length)); }} aria-label="Sonraki" className="absolute right-3 sm:right-6 h-12 w-12 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center">
              <ChevronRight size={26} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">{title}</h2>
      {subtitle && <p className="text-sm text-ink-dim mt-1">{subtitle}</p>}
    </div>
  );
}

function SidebarCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-border-soft p-5">
      <h3 className="text-sm font-semibold text-ink mb-3">{title}</h3>
      {children}
    </div>
  );
}

// Scroll-reveal: bölüm görünüme girince yumuşak fade-up. prefers-reduced-motion'a saygılı.
function Reveal({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setShown(true); obs.disconnect(); } },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} className={cn('transition-all duration-700 ease-out', shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3')}>
      {children}
    </div>
  );
}
