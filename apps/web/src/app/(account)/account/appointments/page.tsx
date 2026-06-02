'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, X } from '@/components/icons';
import { useMyAppointments, useCancelAppointment } from '@/hooks/useAppointments';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatPrice, cn } from '@/lib/utils';

const FILTERS = [
  { v: 'upcoming', label: 'Yaklaşan' },
  { v: 'past', label: 'Geçmiş' },
  { v: 'all', label: 'Tümü' },
] as const;

type StatusVariant = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
const STATUS_LABELS: Record<string, { label: string; v: StatusVariant }> = {
  PENDING: { label: 'Bekliyor', v: 'warning' },
  CONFIRMED: { label: 'Onaylı', v: 'success' },
  COMPLETED: { label: 'Tamamlandı', v: 'neutral' },
  CANCELLED: { label: 'İptal Edildi', v: 'danger' },
  NO_SHOW: { label: 'Gelinmedi', v: 'danger' },
};
const DEFAULT_STATUS = { label: '—', v: 'neutral' as StatusVariant };

export default function AppointmentsPage() {
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const { data, isLoading } = useMyAppointments(filter);
  const cancel = useCancelAppointment();

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Randevularım</h1>

      <div className="flex gap-1 bg-surface-low rounded-lg p-1 mb-6 w-fit">
        {FILTERS.map((f) => (
          <button
            key={f.v}
            onClick={() => setFilter(f.v)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium transition-colors',
              filter === f.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Calendar size={32} className="mx-auto text-ink-dim mb-3" />
          <h3 className="font-semibold mb-1">Henüz randevu yok</h3>
          <p className="text-sm text-ink-dim mb-4">İlk randevunu hemen al.</p>
          <Link href="/search"><Button>İşletme Bul</Button></Link>
        </div>
      ) : (
        <div className="space-y-3">
          {data!.map((a) => {
            const start = new Date(a.startTime);
            const statusKey = String(a.status ?? '').toUpperCase();
            const status = STATUS_LABELS[statusKey] ?? DEFAULT_STATUS;
            const canCancel = statusKey === 'PENDING' || statusKey === 'CONFIRMED';
            return (
              <div key={a.id} className="bg-white rounded-xl border border-border-soft p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <Link href={`/salon/${a.business.slug}`} className="font-semibold hover:text-primary">
                      {a.business.name}
                    </Link>
                    <p className="text-sm text-ink-mid mt-1">
                      {a.services?.map((s) => s.name).join(', ')}
                    </p>
                  </div>
                  <Badge variant={status.v}>{status.label}</Badge>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-ink-mid">
                  <span className="flex items-center gap-1.5">
                    <Calendar size={14} />
                    {start.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock size={14} />
                    {start.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="font-semibold text-ink">
                    {formatPrice(a.totalPrice)}
                  </span>
                </div>

                {canCancel && (
                  <div className="flex justify-end mt-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (confirm('Randevuyu iptal etmek istediğine emin misin?')) {
                          cancel.mutate({ id: a.id });
                        }
                      }}
                    >
                      <X size={14} /> İptal Et
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
