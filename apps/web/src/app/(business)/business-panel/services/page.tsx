'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus, Pencil } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, formatDuration } from '@/lib/utils';
import type { BusinessService } from '@/types';

export default function ServicesPage() {
  const { data: business } = useOwnedBusiness();
  const { data, isLoading } = useQuery({
    queryKey: ['services', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessService[] }>(`/api/businesses/${business!.id}/services`)
        .then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Hizmetler"
        subtitle="Hizmet ekle, düzenle ve kategorilere ayır"
        right={<Button size="sm"><Plus size={14} /> Hizmet Ekle</Button>}
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {(data ?? []).map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-ink-dim mt-0.5">
                  {formatDuration(s.durationMinutes)} · {s.category?.name ?? 'Kategorisiz'}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-primary">{formatPrice(s.price)}</p>
              </div>
              <button className="p-2 rounded-lg hover:bg-surface-low">
                <Pencil size={14} />
              </button>
            </div>
          ))}
          {(data ?? []).length === 0 && (
            <div className="p-12 text-center text-ink-dim">Henüz hizmet yok. "Hizmet Ekle" ile başla.</div>
          )}
        </div>
      )}
    </div>
  );
}
