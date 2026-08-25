'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { formatPriceRange, formatDuration } from '@/lib/utils';
import { useBookingStore } from '@/stores/booking.store';
import { cn } from '@/lib/utils';
import {
  groupByCategory,
  groupBySection,
  type CategoryGroup,
} from '@/lib/service-sections';
import type { BusinessService, BusinessDetail } from '@/types';

interface Props {
  business: BusinessDetail;
  services: BusinessService[];
}

/** Bölümsüz hizmetlerin toplandığı sanal bölüm anahtarı. */
const FLAT_KEY = 'flat';

export function ServiceAccordion({ business, services }: Props) {
  const router = useRouter();
  const startBooking = useBookingStore((s) => s.startBooking);

  const sections = useMemo(() => business.sections ?? [], [business.sections]);

  /**
   * Gruplama kuralları randevu akışıyla ORTAK dosyadan gelir
   * (`lib/service-sections`): bölüm ayrımı yoksa `groupBySection` boş döner,
   * gizlenmiş bölüme bağlı hizmet listeden düşmez "Genel"e alınır. Kurallar
   * burada tekrar yazılırsa iki ekran zamanla ayrışır ve salonda görünen bir
   * hizmet randevu ekranında kaybolabilir.
   */
  const sectionGroups = useMemo(
    () => groupBySection(sections, services).map((sec) => ({
      ...sec,
      // Kategori anahtarı bölümle öneklenir: aynı ad iki bölümde birden
      // bulunabildiği için açık/kapalı durumu karışmasın.
      categories: groupByCategory(sec.items).map((c) => ({ ...c, key: `${sec.key}:${c.key}` })),
    })),
    [sections, services],
  );

  /** Bölüm ayrımı yokken (ya da hiç bölüm yokken) doğrudan kategoriler. */
  const flatCategories = useMemo(
    () =>
      sectionGroups.length > 0
        ? []
        : groupByCategory(services).map((c) => ({ ...c, key: `${FLAT_KEY}:${c.key}` })),
    [sectionGroups, services],
  );

  /**
   * KAPALI kategoriler tutulur, açık olanlar değil.
   *
   * NEDEN TERS: kategoriler açık doğmalı. Açık listesi tutulsaydı ilk render'da
   * bir kez doldurulur, arama listeyi daralttıktan sonra listeye giren yeni
   * kategoriler o listede olmadığı için kapalı görünürdü.
   */
  const [closed, setClosed] = useState<string[]>([]);
  const toggle = (id: string) =>
    setClosed((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const handleBook = (service: BusinessService) => {
    startBooking({
      businessId: business.id,
      businessSlug: business.slug,
      businessName: business.name,
      service,
    });
    router.push(`/book/${business.slug}?serviceId=${service.id}`);
  };

  if (services.length === 0) {
    return <div className="text-center py-12 text-ink-dim">Henüz hizmet eklenmemiş.</div>;
  }

  const renderCategory = (group: CategoryGroup<BusinessService>) => {
    const isOpen = !closed.includes(group.key);
    return (
      <div key={group.key} className="rounded-xl border border-border-soft bg-white overflow-hidden">
        <button
          onClick={() => toggle(group.key)}
          className="w-full flex items-center justify-between p-4 hover:bg-surface-low"
        >
          <div className="text-left">
            <h3 className="font-semibold">{group.name}</h3>
            <p className="text-xs text-ink-dim">{group.items.length} hizmet</p>
          </div>
          <ChevronDown
            size={18}
            className={cn('transition-transform', isOpen && 'rotate-180')}
          />
        </button>
        {isOpen && (
          <div className="divide-y divide-border-soft">
            {group.items.map((s) => (
              <div key={s.id} className="p-4 flex items-start justify-between gap-4 hover:bg-surface-low/40">
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium">{s.name}</h4>
                  {s.description && (
                    <p className="text-sm text-ink-dim mt-1 line-clamp-2">{s.description}</p>
                  )}
                  <div className="text-xs text-ink-dim mt-2">
                    {formatDuration(s.durationMinutes)}
                  </div>
                </div>
                <div className="text-right flex flex-col items-end gap-2 shrink-0">
                  {!s.isPriceHidden && s.originalPrice != null && (
                    <span className="text-xs text-ink-dim line-through">
                      {formatPriceRange(s.originalPrice, s.originalMaxPrice)}
                    </span>
                  )}
                  {/* Fiyat gizliyse alan tamamen boş kalır (işletme tercihi). */}
                  {!s.isPriceHidden && (
                    <span className="font-semibold text-primary">{formatPriceRange(s.price, s.maxPrice)}</span>
                  )}
                  {s.campaign && <span className="text-[11px] font-semibold text-rose-600">{s.campaign.name}</span>}
                  <Button size="sm" onClick={() => handleBook(s)}>
                    Randevu Al
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Bölüm ayrımı yoksa katman hiç çizilmez: liste bugünkü haliyle kalır.
  if (sectionGroups.length === 0) {
    return <div className="space-y-3">{flatCategories.map(renderCategory)}</div>;
  }

  return (
    <div className="space-y-6">
      {sectionGroups.map((section) => (
        <div key={section.key}>
          <h3 className="mb-2 px-1 text-sm font-bold uppercase tracking-wide text-ink-mid">
            {section.name}
          </h3>
          <div className="space-y-3">{section.categories.map(renderCategory)}</div>
        </div>
      ))}
    </div>
  );
}
