'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, cn } from '@/lib/utils';

type Period = 'today' | 'week' | 'month';

interface Summary {
  totalRevenue: number;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  avgRevenuePerAppointment: number;
  newCustomers: number;
}

interface ReportData {
  summary: Summary;
  dailyRevenue: { date: string; revenue: number; count: number }[];
  byService: { serviceId: string; name: string; revenue: number; count: number; pct: number }[];
  byStaff: { staffId: string; name: string; revenue: number; count: number; color: string | null }[];
  from: string;
  to: string;
}

const PERIOD_LABEL: Record<Period, string> = {
  today: 'Bugün',
  week: 'Bu Hafta',
  month: 'Bu Ay',
};

function dateRange(p: Period): { from: string; to: string } {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (p === 'today') return { from: iso(now), to: iso(now) };
  if (p === 'week') {
    const day = (now.getDay() + 6) % 7;
    const monday = new Date(now); monday.setDate(now.getDate() - day);
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
    return { from: iso(monday), to: iso(sunday) };
  }
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: iso(first), to: iso(last) };
}

export default function ReportsPage() {
  const { data: business } = useOwnedBusiness();
  const [period, setPeriod] = useState<Period>('month');
  const range = useMemo(() => dateRange(period), [period]);

  const { data, isLoading } = useQuery({
    queryKey: ['business-report', business?.id, range.from, range.to],
    queryFn: () =>
      api
        .get<{ data: ReportData }>(`/api/businesses/${business!.id}/reports`, {
          params: { from: range.from, to: range.to },
        })
        .then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-6xl">
      <PanelHeader title="Gelir Raporu" subtitle="Performans ve gelir analizi" />

      <div className="flex gap-1 bg-surface-low rounded-lg p-1 mb-6 w-fit">
        {(['today', 'week', 'month'] as Period[]).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium',
              period === p ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
            )}
          >
            {PERIOD_LABEL[p]}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : !data ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          Veri yok.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Özet kartlar */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Stat label="Toplam Gelir" value={formatPrice(data.summary.totalRevenue)} accent />
            <Stat label="Randevu" value={String(data.summary.totalAppointments)} sub={`${data.summary.completedAppointments} tamamlandı`} />
            <Stat label="Ortalama Gelir" value={formatPrice(data.summary.avgRevenuePerAppointment)} />
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <Stat label="Yeni Müşteri" value={String(data.summary.newCustomers)} />
            <Stat label="İptal Edilen" value={String(data.summary.cancelledAppointments)} />
            <div />
          </div>

          {/* Günlük gelir grafiği */}
          {data.dailyRevenue.length > 0 && (
            <Section title="Günlük Gelir">
              <DailyChart data={data.dailyRevenue} />
            </Section>
          )}

          {/* Hizmete göre */}
          {data.byService.length > 0 && (
            <Section title="Hizmete Göre">
              <div className="space-y-3">
                {data.byService.map((s) => (
                  <BarRow
                    key={s.serviceId}
                    label={s.name}
                    value={formatPrice(s.revenue)}
                    pct={Math.max(s.pct, 2)}
                    sub={`%${s.pct} · ${s.count} randevu`}
                  />
                ))}
              </div>
            </Section>
          )}

          {/* Personele göre */}
          {data.byStaff.length > 0 && (
            <Section title="Personele Göre">
              <div className="space-y-3">
                {data.byStaff.map((s) => {
                  const max = Math.max(...data.byStaff.map((x) => x.revenue), 1);
                  const pct = Math.max(Math.round((s.revenue / max) * 100), 2);
                  return (
                    <BarRow
                      key={s.staffId}
                      label={s.name}
                      value={formatPrice(s.revenue)}
                      pct={pct}
                      sub={`${s.count} randevu`}
                      color={s.color ?? undefined}
                    />
                  );
                })}
              </div>
            </Section>
          )}

          {data.byService.length === 0 && data.byStaff.length === 0 && (
            <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
              Bu dönemde tamamlanan randevu yok.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="bg-white rounded-xl border border-border-soft p-5">
      <p className="text-xs text-ink-dim">{label}</p>
      <p className={cn('text-2xl font-bold mt-1', accent && 'text-primary')}>{value}</p>
      {sub && <p className="text-xs text-ink-dim mt-1">{sub}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-border-soft p-6">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-4">{title}</h3>
      {children}
    </div>
  );
}

function BarRow({ label, value, pct, sub, color }: { label: string; value: string; pct: number; sub?: string; color?: string }) {
  const bg = color ?? 'rgb(20 184 166)'; // teal
  return (
    <div>
      <div className="flex items-baseline gap-2 mb-1.5">
        {color && <span className="w-2 h-2 rounded-full inline-block" style={{ background: color }} />}
        <span className="text-sm font-medium flex-1 truncate">{label}</span>
        <span className="text-sm font-semibold">{value}</span>
      </div>
      <div className="h-1.5 bg-surface-low rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 100)}%`, background: bg }} />
      </div>
      {sub && <p className="text-xs text-ink-dim mt-1">{sub}</p>}
    </div>
  );
}

function DailyChart({ data }: { data: { date: string; revenue: number; count: number }[] }) {
  const max = Math.max(...data.map((d) => d.revenue), 1);
  return (
    <div className="flex items-end gap-1 h-32">
      {data.map((d) => {
        const h = Math.max((d.revenue / max) * 100, d.revenue > 0 ? 4 : 2);
        const dayLabel = new Date(`${d.date}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short' });
        return (
          <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
            <div
              className={cn(
                'w-full rounded-t transition-colors',
                d.revenue > 0 ? 'bg-primary group-hover:bg-primary-700' : 'bg-border-soft',
              )}
              style={{ height: `${h}%` }}
              title={`${dayLabel}: ${formatPrice(d.revenue)}`}
            />
            <span className="text-[10px] text-ink-dim">{dayLabel.charAt(0).toUpperCase()}</span>
          </div>
        );
      })}
    </div>
  );
}
