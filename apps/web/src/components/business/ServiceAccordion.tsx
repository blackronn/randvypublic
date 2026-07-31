'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { formatPriceRange, formatDuration } from '@/lib/utils';
import { useBookingStore } from '@/stores/booking.store';
import { cn } from '@/lib/utils';
import type { BusinessService, BusinessDetail } from '@/types';

interface Props {
  business: BusinessDetail;
  services: BusinessService[];
}

export function ServiceAccordion({ business, services }: Props) {
  const router = useRouter();
  const startBooking = useBookingStore((s) => s.startBooking);

  const groups = useMemo(() => {
    const map = new Map<string, { name: string; services: BusinessService[] }>();
    services.forEach((s) => {
      const cid = s.categoryId ?? 'uncategorized';
      const cname = s.category?.name ?? 'Diğer';
      if (!map.has(cid)) map.set(cid, { name: cname, services: [] });
      map.get(cid)!.services.push(s);
    });
    return Array.from(map.entries());
  }, [services]);

  const [open, setOpen] = useState<string[]>(() => groups.map(([id]) => id));
  const toggle = (id: string) =>
    setOpen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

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

  return (
    <div className="space-y-3">
      {groups.map(([id, group]) => {
        const isOpen = open.includes(id);
        return (
          <div key={id} className="rounded-xl border border-border-soft bg-white overflow-hidden">
            <button
              onClick={() => toggle(id)}
              className="w-full flex items-center justify-between p-4 hover:bg-surface-low"
            >
              <div className="text-left">
                <h3 className="font-semibold">{group.name}</h3>
                <p className="text-xs text-ink-dim">{group.services.length} hizmet</p>
              </div>
              <ChevronDown
                size={18}
                className={cn('transition-transform', isOpen && 'rotate-180')}
              />
            </button>
            {isOpen && (
              <div className="divide-y divide-border-soft">
                {group.services.map((s) => (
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
                      {s.originalPrice != null && (
                        <span className="text-xs text-ink-dim line-through">
                          {formatPriceRange(s.originalPrice, s.originalMaxPrice)}
                        </span>
                      )}
                      <span className="font-semibold text-primary">{formatPriceRange(s.price, s.maxPrice)}</span>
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
      })}
    </div>
  );
}
