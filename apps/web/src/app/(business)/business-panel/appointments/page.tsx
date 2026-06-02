'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, cn } from '@/lib/utils';

type StatusVariant = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
const STATUS: Record<string, { label: string; v: StatusVariant }> = {
  PENDING: { label: 'Bekliyor', v: 'warning' },
  CONFIRMED: { label: 'Onaylı', v: 'success' },
  COMPLETED: { label: 'Tamamlandı', v: 'neutral' },
  CANCELLED: { label: 'İptal', v: 'danger' },
  NO_SHOW: { label: 'Gelinmedi', v: 'danger' },
};
const FALLBACK_STATUS = { label: '—', v: 'neutral' as StatusVariant };

export default function AllAppointmentsPage() {
  const { data: business } = useOwnedBusiness();
  const [filter, setFilter] = useState<'all' | 'today' | 'upcoming' | 'past'>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['business-appointments', business?.id, filter],
    queryFn: () =>
      api
        .get<{ data: any }>(`/api/businesses/${business!.id}/appointments`, {
          params: { filter },
        })
        .then((r) => {
          const d = unwrap(r) as any;
          return Array.isArray(d) ? d : d?.items ?? [];
        }),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader title="Tüm Randevular" />

      <div className="flex gap-1 bg-surface-low rounded-lg p-1 mb-4 w-fit">
        {[
          { v: 'all', label: 'Tümü' },
          { v: 'today', label: 'Bugün' },
          { v: 'upcoming', label: 'Yaklaşan' },
          { v: 'past', label: 'Geçmiş' },
        ].map((f) => (
          <button
            key={f.v}
            onClick={() => setFilter(f.v as any)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium',
              filter === f.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-ink-dim bg-surface-low">
              <tr>
                <th className="text-left p-3">Tarih</th>
                <th className="text-left p-3">Müşteri</th>
                <th className="text-left p-3">Hizmet</th>
                <th className="text-left p-3">Personel</th>
                <th className="text-left p-3">Durum</th>
                <th className="text-right p-3">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {(data ?? []).map((a: any) => {
                const s = new Date(a.startTime);
                const key = String(a.status ?? '').toUpperCase();
                const st = STATUS[key] ?? { label: a.status ?? '—', v: FALLBACK_STATUS.v };
                return (
                  <tr key={a.id} className="hover:bg-surface-low/40">
                    <td className="p-3">{s.toLocaleDateString('tr-TR')} {s.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="p-3">{a.customer?.firstName} {a.customer?.lastName}</td>
                    <td className="p-3">{a.service?.name}</td>
                    <td className="p-3">{a.staff?.firstName}</td>
                    <td className="p-3"><Badge variant={st.v}>{st.label}</Badge></td>
                    <td className="p-3 text-right font-medium">{formatPrice(a.totalPrice)}</td>
                  </tr>
                );
              })}
              {(data ?? []).length === 0 && (
                <tr><td colSpan={6} className="p-12 text-center text-ink-dim">Randevu yok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
