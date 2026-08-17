'use client';
import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, cn } from '@/lib/utils';
import { formatIstanbulDate, formatIstanbulTime } from '@/lib/local-date';
import { appointmentDurationMinutes, appointmentServiceNames } from '@/lib/appointment-display';

type StatusVariant = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';

const STATUS_LABEL: Record<string, { label: string; v: StatusVariant }> = {
  PENDING:                { label: 'Bekliyor',         v: 'warning' },
  CONFIRMED:              { label: 'Onaylı',           v: 'success' },
  COMPLETED:              { label: 'Tamamlandı',       v: 'neutral' },
  NO_SHOW:                { label: 'Gelinmedi',        v: 'danger'  },
  CANCELLED:              { label: 'İptal',            v: 'danger'  },
  CANCELLED_BY_CUSTOMER:  { label: 'İptal (Müşteri)',  v: 'danger'  },
  CANCELLED_BY_BUSINESS:  { label: 'İptal (İşletme)',  v: 'danger'  },
};

type Filter = 'ALL' | 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

const FILTERS: { v: Filter; label: string }[] = [
  { v: 'ALL', label: 'Tümü' },
  { v: 'PENDING', label: 'Bekleyen' },
  { v: 'CONFIRMED', label: 'Onaylı' },
  { v: 'COMPLETED', label: 'Tamamlanan' },
  { v: 'CANCELLED', label: 'İptal' },
];

interface Appointment {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
  totalPrice: number;
  isManual?: boolean;
  walkInName?: string | null;
  customer?: { firstName: string; lastName: string } | null;
  service?: { name: string; durationMinutes?: number };
  services?: Array<{ name: string; durationMinutes?: number }>;
  totalDurationMinutes?: number;
  staff?: { id: string; firstName: string; lastName: string };
}

function customerName(a: Appointment): string {
  if (a.customer) return `${a.customer.firstName} ${a.customer.lastName}`.trim();
  if (a.walkInName) return a.walkInName;
  return 'Kapıdan Müşteri';
}

export default function AllAppointmentsPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();
  // Randevu gormek ile durumunu degistirmek ayri anahtarlar.
  const canManage = can(PERMISSIONS.APPOINTMENTS_MANAGE_OWN);
  const [filter, setFilter] = useState<Filter>('ALL');

  // mine=true → owner/staff sadece kendi randevularını liste olarak görür.
  const { data, isLoading } = useQuery({
    queryKey: ['business-appointments-list', business?.id, filter, 'mine'],
    queryFn: () =>
      api
        .get<{ data: { items: Appointment[] } | Appointment[] }>(
          `/api/businesses/${business!.id}/appointments`,
          {
            params: {
              limit: 100,
              mine: 'true',
              ...(filter === 'CANCELLED' ? {} : filter !== 'ALL' ? { status: filter } : {}),
            },
          },
        )
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as Appointment[];
        }),
    enabled: !!business,
  });

  const items = useMemo(() => {
    const list = data ?? [];
    if (filter === 'CANCELLED') {
      return list.filter((a) => String(a.status).startsWith('CANCELLED'));
    }
    return list;
  }, [data, filter]);

  // Tarihe göre grupla
  const grouped = useMemo(() => {
    const buckets = new Map<string, Appointment[]>();
    [...items]
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
      .forEach((a) => {
        const key = formatIstanbulDate(a.startTime, {
          weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
        });
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(a);
      });
    return [...buckets.entries()];
  }, [items]);

  const act = async (id: string, action: 'confirm' | 'complete' | 'cancel') => {
    if (!business) return;
    if (action === 'cancel' && !window.confirm('Bu randevuyu iptal etmek istediğinize emin misiniz?')) return;
    try {
      if (action === 'cancel') {
        await api.put(`/api/appointments/${id}/cancel`, { cancellationReason: 'İşletme iptali' });
      } else {
        await api.put(`/api/appointments/${id}/${action}`);
      }
      await qc.invalidateQueries({ queryKey: ['business-appointments-list', business.id] });
    } catch {
      // sessiz
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader title="Tüm Randevular" subtitle={`${items.length} kayıt`} />

      <div className="flex flex-wrap gap-1 bg-surface-low rounded-lg p-1 mb-6 w-fit">
        {FILTERS.map((f) => (
          <button
            key={f.v}
            onClick={() => setFilter(f.v)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium transition-colors',
              filter === f.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : grouped.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          Randevu yok.
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([dateLabel, list]) => (
            <div key={dateLabel}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2 px-1">
                {dateLabel}
              </h3>
              <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
                {list.map((a) => {
                  const st = STATUS_LABEL[String(a.status).toUpperCase()] ?? { label: a.status, v: 'neutral' as StatusVariant };
                  const time = formatIstanbulTime(a.startTime);
                  const endTime = formatIstanbulTime(a.endTime);
                  return (
                    <div key={a.id} className="p-4 flex items-start gap-4">
                      <div className="w-16 shrink-0">
                        <p className="font-semibold text-sm">{time}</p>
                        <p className="text-xs text-ink-dim">{endTime}</p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium">{customerName(a)}</p>
                          <Badge variant={st.v}>{st.label}</Badge>
                          {a.isManual && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-warning bg-amber-50 px-1.5 py-0.5 rounded">
                              Manuel
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-ink-dim mt-1">
                          {appointmentServiceNames(a, ' + ')} · {appointmentDurationMinutes(a)} dk
                          {a.staff && ` · ${a.staff.firstName} ${a.staff.lastName}`}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold">{formatPrice(a.totalPrice)}</p>
                        <div className="flex gap-1 mt-2 justify-end">
                          {canManage && a.status === 'PENDING' && (
                            <>
                              <Button size="sm" onClick={() => act(a.id, 'confirm')}>Onayla</Button>
                              <Button size="sm" variant="outline" onClick={() => act(a.id, 'cancel')}>İptal</Button>
                            </>
                          )}
                          {canManage && a.status === 'CONFIRMED' && (
                            <>
                              <Button size="sm" onClick={() => act(a.id, 'complete')}>Tamamla</Button>
                              <Button size="sm" variant="outline" onClick={() => act(a.id, 'cancel')}>İptal</Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
