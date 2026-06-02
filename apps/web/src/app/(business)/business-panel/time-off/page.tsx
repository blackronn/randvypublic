'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus, Umbrella } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface TimeOff {
  id: string;
  startDate: string;
  endDate: string;
  reason?: string;
  staffId?: string;
}

export default function TimeOffPage() {
  const { data: business } = useOwnedBusiness();
  const { data, isLoading } = useQuery({
    queryKey: ['time-off', business?.id],
    queryFn: () =>
      api.get<{ data: TimeOff[] }>(`/api/businesses/${business!.id}/time-off`).then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-3xl">
      <PanelHeader
        title="İzinler & Tatiller"
        subtitle="Tatil günlerini işaretle, randevu alınmasını engelle"
        right={<Button size="sm"><Plus size={14} /> İzin Ekle</Button>}
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Umbrella size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">Aktif izin yok.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {data!.map((t) => (
            <div key={t.id} className="p-4">
              <p className="font-medium text-sm">
                {new Date(t.startDate).toLocaleDateString('tr-TR')} — {new Date(t.endDate).toLocaleDateString('tr-TR')}
              </p>
              {t.reason && <p className="text-xs text-ink-dim mt-1">{t.reason}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
