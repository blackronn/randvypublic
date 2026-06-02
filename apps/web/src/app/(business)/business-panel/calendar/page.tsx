'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, cn } from '@/lib/utils';

interface CalendarAppointment {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
  totalPrice: number;
  customer?: { firstName: string; lastName: string };
  service?: { name: string };
  staff?: { id: string; firstName: string; lastName: string };
}

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 07:00 - 22:00

export default function CalendarPage() {
  const { data: business } = useOwnedBusiness();
  const [date, setDate] = useState(() => new Date());

  const dateStr = useMemo(() => date.toISOString().slice(0, 10), [date]);

  const { data, isLoading } = useQuery({
    queryKey: ['calendar', business?.id, dateStr],
    queryFn: () =>
      api
        .get<{ data: CalendarAppointment[] | { items: CalendarAppointment[] } }>(
          `/api/businesses/${business!.id}/appointments`,
          { params: { date: dateStr } },
        )
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as CalendarAppointment[];
        }),
    enabled: !!business,
  });

  const shift = (days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    setDate(d);
  };

  return (
    <div className="p-6 sm:p-8">
      <PanelHeader
        title="Takvim"
        subtitle={date.toLocaleDateString('tr-TR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
        right={
          <Button size="sm">
            <Plus size={14} /> Manuel Randevu
          </Button>
        }
      />

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <button onClick={() => shift(-1)} className="p-2 rounded-lg hover:bg-surface-low border border-border-soft">
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => setDate(new Date())}
            className="h-9 px-3 rounded-lg border border-border-soft text-sm font-medium hover:bg-surface-low"
          >
            Bugün
          </button>
          <button onClick={() => shift(1)} className="p-2 rounded-lg hover:bg-surface-low border border-border-soft">
            <ChevronRight size={16} />
          </button>
        </div>
        <span className="text-sm text-ink-dim">
          {(data ?? []).length} randevu
        </span>
      </div>

      <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-2">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : (
          <div>
            {HOURS.map((h) => {
              const slots = (data ?? []).filter((a) => {
                const sh = new Date(a.startTime).getHours();
                return sh === h;
              });
              return (
                <div key={h} className="flex border-b border-border-soft last:border-0">
                  <div className="w-16 shrink-0 p-2 text-xs text-ink-dim border-r border-border-soft">
                    {h.toString().padStart(2, '0')}:00
                  </div>
                  <div className="flex-1 p-2 min-h-[60px]">
                    {slots.map((a) => (
                      <div
                        key={a.id}
                        className={cn(
                          'mb-1 p-2 rounded-md text-xs border-l-4',
                          a.status === 'CANCELLED'
                            ? 'border-danger bg-red-50 line-through opacity-60'
                            : a.status === 'CONFIRMED'
                            ? 'border-success bg-emerald-50'
                            : 'border-primary bg-primary-100/40',
                        )}
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-medium">
                            {new Date(a.startTime).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                            {a.customer?.firstName} {a.customer?.lastName}
                          </span>
                          <span className="text-ink-dim">{formatPrice(a.totalPrice)}</span>
                        </div>
                        <div className="text-ink-dim mt-0.5">
                          {a.service?.name} · {a.staff?.firstName}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
