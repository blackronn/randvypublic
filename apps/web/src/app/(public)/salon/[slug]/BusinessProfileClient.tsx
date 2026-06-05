'use client';
import { useMemo, useState, useRef, useEffect } from 'react';
import { MapPin, Phone, Mail, Share2, Heart, Clock, BadgeCheck, X, ChevronLeft, ChevronRight, Globe, Image as ImageIcon } from '@/components/icons';
import { useBusiness, useBusinessReviews } from '@/hooks/useBusinesses';
import { resolveImageUrl } from '@/lib/resolve-url';
import { Avatar } from '@/components/ui/Avatar';
import { Rating } from '@/components/ui/Rating';
import { Badge } from '@/components/ui/Badge';
import { ServiceAccordion } from '@/components/business/ServiceAccordion';
import { RatingDistribution } from '@/components/business/RatingDistribution';
import { BusinessLocationMap } from '@/components/business/BusinessLocationMap';
import { cn } from '@/lib/utils';
import type { BusinessDetail } from '@/types';

const SECTIONS = [
  { id: 'services',  label: 'Hizmetler' },
  { id: 'details',   label: 'Detaylar' },
  { id: 'reviews',   label: 'Yorumlar' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

const PLATFORM_LABEL: Record<string, string> = {
  INSTAGRAM: 'Instagram', FACEBOOK: 'Facebook', TWITTER: 'X', TIKTOK: 'TikTok', YOUTUBE: 'YouTube', WEBSITE: 'Web Sitesi',
};

export default function BusinessProfileClient({ initial }: { initial: BusinessDetail }) {
  const { data: business = initial } = useBusiness(initial.slug);
  const { data: reviewsData } = useBusinessReviews(business.id);
  const [serviceSearch, setServiceSearch] = useState('');
  const [activeSection, setActiveSection] = useState<SectionId>('services');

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
  const [lightbox, setLightbox] = useState<number | null>(null);
  const filteredServices = useMemo(() => {
    if (!serviceSearch) return business.services ?? [];
    const q = serviceSearch.toLowerCase();
    return (business.services ?? []).filter(
      (s) => s.name.toLowerCase().includes(q) || s.description?.toLowerCase().includes(q),
    );
  }, [business.services, serviceSearch]);

  const sectionRefs = {
    services:  useRef<HTMLDivElement>(null),
    details:   useRef<HTMLDivElement>(null),
    reviews:   useRef<HTMLDivElement>(null),
  };

  // Sticky nav + section underline tracking
  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    SECTIONS.forEach(({ id }) => {
      const el = sectionRefs[id].current;
      if (!el) return;
      const obs = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setActiveSection(id);
        },
        // header(64) + sticky nav(~52) = ~120px üstte → -120px üst offset
        { rootMargin: '-130px 0px -65% 0px', threshold: 0 },
      );
      obs.observe(el);
      observers.push(obs);
    });
    return () => observers.forEach((o) => o.disconnect());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lightbox: klavye navigasyonu + arka plan scroll kilidi
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      else if (e.key === 'ArrowRight') setLightbox((i) => (i === null ? i : (i + 1) % photos.length));
      else if (e.key === 'ArrowLeft') setLightbox((i) => (i === null ? i : (i - 1 + photos.length) % photos.length));
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox, photos.length]);

  const scrollTo = (id: SectionId) => {
    const el = sectionRefs[id].current;
    if (!el) return;
    const headerOffset = 128; // top nav + sticky section nav
    const top = el.getBoundingClientRect().top + window.scrollY - headerOffset;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  const share = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: business.name,
          text: `${business.name} ile online randevu al`,
          url: window.location.href,
        });
      } catch {/* user cancelled */}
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
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div>
      <div className="max-w-container mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
        {/* FOTO GALERİ (hero) — Booksy tarzı, üstte öne çıkan */}
        {photos.length > 0 ? (
          <div className="mb-5 space-y-2">
            <button
              type="button"
              onClick={() => setLightbox(0)}
              className="relative block w-full h-60 sm:h-80 md:h-[26rem] rounded-2xl overflow-hidden bg-surface-dim group"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photos[0]}
                alt={business.name}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
              {photos.length > 1 && (
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-white/90 backdrop-blur rounded-lg px-3 py-1.5 text-sm font-semibold text-ink shadow">
                  <ImageIcon size={15} /> {photos.length} fotoğraf
                </span>
              )}
            </button>
            {photos.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {photos.slice(1, 7).map((p, i) => {
                  const idx = i + 1;
                  const showMore = i === 5 && photos.length > 7;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightbox(idx)}
                      className="relative h-16 sm:h-20 rounded-lg overflow-hidden bg-surface-dim group"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p} alt="" className="w-full h-full object-cover transition-opacity group-hover:opacity-90" />
                      {showMore && (
                        <span className="absolute inset-0 bg-black/55 grid place-items-center text-white text-sm font-semibold">
                          +{photos.length - 7}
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

        {/* Header card */}
        <div className="relative mb-6 bg-white rounded-2xl shadow-card p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-start">
          <Avatar src={logo} name={business.name} size={88} className="border-4 border-white shadow-md" />
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                  {business.name}
                  {business.isVerified && <BadgeCheck size={20} className="text-primary" />}
                </h1>
                {business.category?.name && (
                  <p className="text-sm text-ink-dim mt-1">{business.category.name}</p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={share}
                  aria-label="Paylaş"
                  className="h-10 w-10 rounded-full border border-border-soft hover:bg-surface-low grid place-items-center"
                >
                  <Share2 size={16} />
                </button>
                <button
                  aria-label="Favorilere ekle"
                  className="h-10 w-10 rounded-full border border-border-soft hover:bg-surface-low grid place-items-center"
                >
                  <Heart size={16} />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 mt-3 text-sm">
              {business.ratingAvg ? (
                <Rating value={business.ratingAvg} reviewCount={business.reviewCount ?? 0} />
              ) : (
                <span className="text-ink-dim">Henüz değerlendirme yok</span>
              )}
              {business.address?.city && (
                <button
                  onClick={() => scrollTo('details')}
                  className="text-ink-mid flex items-center gap-1 hover:text-primary transition-colors"
                >
                  <MapPin size={14} />
                  {business.address.district ? `${business.address.district}, ` : ''}
                  {business.address.city}
                </button>
              )}
              <Badge variant="success">Online Randevu Açık</Badge>
            </div>

            {(business.socialLinks ?? []).length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {business.socialLinks!.map((sl) => (
                  <a
                    key={sl.platform}
                    href={sl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-border-soft text-xs font-medium text-ink-mid hover:border-primary/40 hover:text-primary transition-colors"
                  >
                    <Globe size={13} />
                    {PLATFORM_LABEL[sl.platform] ?? sl.platform}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky section nav */}
        <div className="sticky top-16 z-30 bg-surface -mx-4 sm:mx-0 px-4 sm:px-0 mb-6">
          <div className="flex gap-1 border-b border-border-soft overflow-x-auto no-scrollbar">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                onClick={() => scrollTo(s.id)}
                className={cn(
                  'shrink-0 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors',
                  activeSection === s.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-ink-mid hover:text-ink',
                )}
              >
                {s.label.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* SECTIONS — stacked, single column */}
        <div className="space-y-10 pb-12">
          {/* HİZMETLER */}
          <section ref={sectionRefs.services} id="services" className="scroll-mt-32">
            <SectionHeading title="Hizmetler" subtitle="Bir hizmet seç, anında randevu al" />
            <input
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder="Hizmet ara..."
              className="w-full h-11 px-4 mb-4 rounded-lg border border-border-soft bg-white text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <ServiceAccordion business={business} services={filteredServices} />
          </section>

          {/* DETAYLAR */}
          <section ref={sectionRefs.details} id="details" className="scroll-mt-32">
            <SectionHeading title="Detaylar" subtitle="İşletme bilgileri, çalışma saatleri ve konum" />

            <div className="grid lg:grid-cols-2 gap-5">
              {/* Sol kolon: Hakkında + Çalışma Saatleri */}
              <div className="space-y-5">
                <div className="bg-white rounded-2xl border border-border-soft p-5">
                  <h3 className="font-semibold mb-3">Hakkında</h3>
                  <p className="text-sm text-ink-mid leading-relaxed">
                    {business.description ?? 'Açıklama bulunmuyor.'}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-border-soft p-5">
                  <h3 className="font-semibold mb-3">İletişim</h3>
                  <ul className="space-y-2 text-sm">
                    {business.phone && (
                      <li className="flex items-center gap-2">
                        <Phone size={16} className="text-ink-dim" />
                        <a href={`tel:${business.phone}`} className="hover:text-primary">{business.phone}</a>
                      </li>
                    )}
                    {business.email && (
                      <li className="flex items-center gap-2">
                        <Mail size={16} className="text-ink-dim" />
                        <a href={`mailto:${business.email}`} className="hover:text-primary break-all">{business.email}</a>
                      </li>
                    )}
                    {!business.phone && !business.email && (
                      <li className="text-ink-dim">İletişim bilgisi bulunmuyor.</li>
                    )}
                  </ul>
                </div>

                {(business.workingHours ?? []).length > 0 && (
                  <div className="bg-white rounded-2xl border border-border-soft p-5">
                    <h3 className="font-semibold mb-3 flex items-center gap-2">
                      <Clock size={16} /> Çalışma Saatleri
                    </h3>
                    <ul className="text-sm space-y-1.5">
                      {business.workingHours!.map((h) => (
                        <li key={h.dayOfWeek} className="flex justify-between">
                          <span className="text-ink-mid">{DAYS[h.dayOfWeek === 0 ? 6 : h.dayOfWeek - 1]}</span>
                          <span className={cn(h.isClosed && 'text-ink-dim')}>
                            {h.isClosed ? 'Kapalı' : `${h.openTime} - ${h.closeTime}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(business.staff ?? []).length > 0 && (
                  <div className="bg-white rounded-2xl border border-border-soft p-5">
                    <h3 className="font-semibold mb-3">Personel</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {business.staff!.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-col items-center text-center p-3 rounded-lg bg-surface-low"
                        >
                          <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={56} />
                          <p className="font-medium text-sm mt-2">{s.firstName} {s.lastName}</p>
                          {s.bio && <p className="text-xs text-ink-dim mt-1 line-clamp-2">{s.bio}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sağ kolon: Konum (sticky on desktop) */}
              <div className="lg:sticky lg:top-32 lg:self-start">
                <BusinessLocationMap
                  name={business.name}
                  fullAddress={fullAddress || 'Adres bilgisi mevcut değil'}
                  phone={business.phone}
                  lat={business.address?.latitude}
                  lng={business.address?.longitude}
                />
              </div>
            </div>
          </section>

          {/* Portfolyo kaldırıldı — fotoğraflar artık sayfanın en üstünde galeri hero olarak gösteriliyor */}

          {/* YORUMLAR */}
          <section ref={sectionRefs.reviews} id="reviews" className="scroll-mt-32">
            <SectionHeading
              title="Yorumlar"
              subtitle={
                reviewsData?.total
                  ? `${reviewsData.total} değerlendirme`
                  : 'Henüz yorum yok'
              }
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
                <div key={r.id} className="bg-white rounded-2xl border border-border-soft p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <Avatar
                      src={r.customer.avatarUrl}
                      name={`${r.customer.firstName} ${r.customer.lastName}`}
                      size={36}
                    />
                    <div className="flex-1">
                      <p className="text-sm font-medium">
                        {r.customer?.firstName ?? 'Misafir'}{' '}
                        {r.customer?.lastName ? `${r.customer.lastName[0]}.` : ''}
                      </p>
                      <p className="text-xs text-ink-dim">
                        {new Date(r.createdAt).toLocaleDateString('tr-TR')}
                      </p>
                    </div>
                    <Rating value={r.rating} showValue={false} />
                  </div>
                  {r.comment && <p className="text-sm text-ink-mid leading-relaxed">{r.comment}</p>}
                </div>
              ))}
              {(reviewsData?.items?.length ?? 0) === 0 && (
                <div className="bg-white rounded-2xl border border-border-soft text-center py-12 text-ink-dim">
                  Henüz yorum yok.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* LIGHTBOX — tüm fotoğrafları büyük göster */}
      {lightbox !== null && photos[lightbox] && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex items-center justify-center"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Kapat"
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center z-10"
          >
            <X size={22} />
          </button>
          <span className="absolute top-5 left-1/2 -translate-x-1/2 text-white/80 text-sm font-medium">
            {lightbox + 1} / {photos.length}
          </span>
          {photos.length > 1 && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setLightbox((i) => (i === null ? i : (i - 1 + photos.length) % photos.length)); }}
              aria-label="Önceki"
              className="absolute left-3 sm:left-6 h-12 w-12 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center"
            >
              <ChevronLeft size={26} />
            </button>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photos[lightbox]}
            alt=""
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] object-contain rounded-lg"
          />
          {photos.length > 1 && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setLightbox((i) => (i === null ? i : (i + 1) % photos.length)); }}
              aria-label="Sonraki"
              className="absolute right-3 sm:right-6 h-12 w-12 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center"
            >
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
      <h2 className="text-xl sm:text-2xl font-bold">{title}</h2>
      {subtitle && <p className="text-sm text-ink-dim mt-0.5">{subtitle}</p>}
    </div>
  );
}
