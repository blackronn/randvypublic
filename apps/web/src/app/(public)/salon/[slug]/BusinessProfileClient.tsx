'use client';
import { useMemo, useState } from 'react';
import { MapPin, Phone, Mail, Share2, Heart, Clock, BadgeCheck } from '@/components/icons';
import { useBusiness, useBusinessReviews } from '@/hooks/useBusinesses';
import { resolveImageUrl } from '@/lib/resolve-url';
import { Avatar } from '@/components/ui/Avatar';
import { Rating } from '@/components/ui/Rating';
import { Badge } from '@/components/ui/Badge';
import { ServiceAccordion } from '@/components/business/ServiceAccordion';
import { RatingDistribution } from '@/components/business/RatingDistribution';
import { cn } from '@/lib/utils';
import type { BusinessDetail } from '@/types';

const TABS = [
  { id: 'services', label: 'Hizmetler' },
  { id: 'reviews', label: 'Yorumlar' },
  { id: 'portfolio', label: 'Portfolyo' },
  { id: 'details', label: 'Detaylar' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

export default function BusinessProfileClient({ initial }: { initial: BusinessDetail }) {
  const { data: business = initial } = useBusiness(initial.slug);
  const { data: reviewsData } = useBusinessReviews(business.id);
  const [tab, setTab] = useState<TabId>('services');
  const [serviceSearch, setServiceSearch] = useState('');

  const cover = resolveImageUrl(business.coverImageUrl);
  const logo = resolveImageUrl(business.logoUrl);
  const filteredServices = useMemo(() => {
    if (!serviceSearch) return business.services ?? [];
    const q = serviceSearch.toLowerCase();
    return (business.services ?? []).filter(
      (s) => s.name.toLowerCase().includes(q) || s.description?.toLowerCase().includes(q),
    );
  }, [business.services, serviceSearch]);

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

  return (
    <div>
      {/* Cover */}
      <div className="relative h-64 sm:h-80 bg-surface-dim">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt={business.name} className="w-full h-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
      </div>

      <div className="max-w-container mx-auto px-4 sm:px-6">
        {/* Header */}
        <div className="relative -mt-12 sm:-mt-16 mb-6 bg-white rounded-2xl shadow-card p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-start">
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
                  className="h-10 w-10 rounded-full border border-border-soft hover:bg-surface-low grid place-items-center"
                >
                  <Share2 size={16} />
                </button>
                <button className="h-10 w-10 rounded-full border border-border-soft hover:bg-surface-low grid place-items-center">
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
                <span className="text-ink-mid flex items-center gap-1">
                  <MapPin size={14} />
                  {business.address.district ? `${business.address.district}, ` : ''}
                  {business.address.city}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Tabs (sticky) */}
        <div className="sticky top-16 z-30 bg-surface -mx-4 sm:mx-0 px-4 sm:px-0">
          <div className="flex gap-1 border-b border-border-soft overflow-x-auto no-scrollbar">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'shrink-0 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors',
                  tab === t.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-ink-mid hover:text-ink',
                )}
              >
                {t.label.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content */}
        <div className="py-6 grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            {tab === 'services' && (
              <>
                <input
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Hizmet ara..."
                  className="w-full h-11 px-4 mb-4 rounded-lg border border-border-soft bg-white text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <ServiceAccordion business={business} services={filteredServices} />
              </>
            )}

            {tab === 'reviews' && (
              <div>
                {reviewsData && (
                  <div className="bg-white rounded-xl border border-border-soft p-5 mb-6">
                    <RatingDistribution
                      ratingAvg={reviewsData.ratingAvg ?? business.ratingAvg ?? 0}
                      total={reviewsData.total ?? business.reviewCount ?? 0}
                      counts={reviewsData.ratingCounts}
                    />
                  </div>
                )}
                <div className="space-y-3">
                  {(reviewsData?.items ?? []).map((r) => (
                    <div key={r.id} className="bg-white rounded-xl border border-border-soft p-4">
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
                      {r.comment && <p className="text-sm text-ink-mid">{r.comment}</p>}
                    </div>
                  ))}
                  {(reviewsData?.items?.length ?? 0) === 0 && (
                    <div className="text-center py-12 text-ink-dim">Henüz yorum yok.</div>
                  )}
                </div>
              </div>
            )}

            {tab === 'portfolio' && (
              <div>
                {(business.galleryImages ?? []).length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {business.galleryImages!.map((g) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={g.id}
                        src={resolveImageUrl(g.url)}
                        alt=""
                        className="aspect-square object-cover rounded-lg"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12 text-ink-dim">Henüz portfolyo yok.</div>
                )}
              </div>
            )}

            {tab === 'details' && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-border-soft p-5">
                  <h3 className="font-semibold mb-3">Hakkında</h3>
                  <p className="text-sm text-ink-mid">
                    {business.description ?? 'Açıklama bulunmuyor.'}
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-border-soft p-5">
                  <h3 className="font-semibold mb-3">İletişim</h3>
                  <ul className="space-y-2 text-sm">
                    {business.address && (
                      <li className="flex items-start gap-2">
                        <MapPin size={16} className="text-ink-dim mt-0.5" />
                        <span>
                          {business.address.street && `${business.address.street}, `}
                          {business.address.district && `${business.address.district}, `}
                          {business.address.city}
                        </span>
                      </li>
                    )}
                    {business.phone && (
                      <li className="flex items-center gap-2">
                        <Phone size={16} className="text-ink-dim" />
                        <a href={`tel:${business.phone}`} className="hover:text-primary">{business.phone}</a>
                      </li>
                    )}
                    {business.email && (
                      <li className="flex items-center gap-2">
                        <Mail size={16} className="text-ink-dim" />
                        <a href={`mailto:${business.email}`} className="hover:text-primary">{business.email}</a>
                      </li>
                    )}
                  </ul>
                </div>

                {(business.workingHours ?? []).length > 0 && (
                  <div className="bg-white rounded-xl border border-border-soft p-5">
                    <h3 className="font-semibold mb-3 flex items-center gap-2"><Clock size={16} /> Çalışma Saatleri</h3>
                    <ul className="text-sm space-y-1.5">
                      {business.workingHours!.map((h) => (
                        <li key={h.dayOfWeek} className="flex justify-between">
                          <span className="text-ink-mid">{DAYS[h.dayOfWeek === 0 ? 6 : h.dayOfWeek - 1]}</span>
                          <span>{h.isClosed ? 'Kapalı' : `${h.openTime} - ${h.closeTime}`}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(business.staff ?? []).length > 0 && (
                  <div className="bg-white rounded-xl border border-border-soft p-5">
                    <h3 className="font-semibold mb-3">Personel</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {business.staff!.map((s) => (
                        <div key={s.id} className="flex flex-col items-center text-center p-3 rounded-lg bg-surface-low">
                          <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={56} />
                          <p className="font-medium text-sm mt-2">{s.firstName} {s.lastName}</p>
                          {s.bio && <p className="text-xs text-ink-dim mt-1 line-clamp-2">{s.bio}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Side info (desktop) */}
          <aside className="hidden lg:block">
            <div className="sticky top-32 bg-white rounded-xl border border-border-soft p-5 space-y-3">
              <Badge variant="success">Online Randevu Açık</Badge>
              <p className="text-sm text-ink-mid">
                Hizmet seç, anında randevu al. Onay için beklemek yok.
              </p>
              <div className="text-xs text-ink-dim">
                Soldaki listeden bir hizmet seçin.
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
