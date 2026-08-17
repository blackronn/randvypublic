'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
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
  byStaff: {
    staffId: string;
    name: string;
    revenue: number;
    count: number;
    color: string | null;
    uniqueCustomers?: number;
    repeatCustomers?: number;
    repeatRate?: number;
    avgTicket?: number;
    avgRating?: number | null;
    reviewCount?: number;
  }[];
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
  const { can } = useMyPermissions();
  // Raporu gormek ile disa aktarmak ayri anahtarlar.
  const canExport = can(PERMISSIONS.REPORTS_EXPORT);
  const [period, setPeriod] = useState<Period>('month');
  const [downloading, setDownloading] = useState(false);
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

  /**
   * Raporu Excel'de açılabilen CSV olarak indirir.
   *
   * Doğrudan <a href> kullanılmıyor: uç kimlik doğrulaması istiyor ve dosya adı
   * sunucudan Content-Disposition ile geliyor. Yanıtı blob olarak alıp geçici
   * bir bağlantıyla indiriyoruz.
   */
  const downloadCsv = async () => {
    if (!business || downloading) return;
    setDownloading(true);
    try {
      const res = await api.get(`/api/businesses/${business.id}/reports/export`, {
        params: { from: range.from, to: range.to },
        responseType: 'blob',
      });
      const disposition = String(res.headers['content-disposition'] ?? '');
      const match = disposition.match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = match?.[1] ?? 'gelir-raporu.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-6xl">
      <PanelHeader title="Gelir Raporu" subtitle="Performans ve gelir analizi" />

      <div className="flex flex-wrap items-center gap-3 mb-6">
      <div className="flex gap-1 bg-surface-low rounded-lg p-1 w-fit">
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

        {canExport && (
          <button
            onClick={() => void downloadCsv()}
            disabled={!business || downloading}
            className="h-9 px-4 rounded-md border border-border-soft text-sm font-medium text-ink-mid hover:text-ink disabled:opacity-50"
          >
            {downloading ? 'Hazırlanıyor…' : 'Excel olarak indir'}
          </button>
        )}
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

          {/* Personele göre — bar grafik + karşılaştırma tablosu */}
          {data.byStaff.length > 0 && (
            <Section title="Personel Performans Karşılaştırma">
              {/* Bar chart */}
              <div className="space-y-3 mb-5">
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

              {/* Sıralama tablosu */}
              <div className="overflow-x-auto -mx-5 sm:mx-0 px-5 sm:px-0">
                <table className="w-full text-sm border-collapse min-w-[640px]">
                  <thead>
                    <tr className="text-xs text-ink-dim border-b border-border-soft">
                      <th className="text-left py-2 pr-3 font-medium">#</th>
                      <th className="text-left py-2 pr-3 font-medium">Personel</th>
                      <th className="text-right py-2 px-3 font-medium">Ciro</th>
                      <th className="text-right py-2 px-3 font-medium">Randevu</th>
                      <th className="text-right py-2 px-3 font-medium">Müşteri</th>
                      <th className="text-right py-2 px-3 font-medium">Tekrar %</th>
                      <th className="text-right py-2 px-3 font-medium">Ort. Sepet</th>
                      <th className="text-right py-2 pl-3 font-medium">Puan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byStaff.map((s, i) => (
                      <tr key={s.staffId} className="border-b border-border-soft last:border-0 hover:bg-surface-low/40">
                        <td className="py-3 pr-3 text-ink-dim font-medium">{i + 1}</td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-7 w-7 rounded-full grid place-items-center text-white text-[11px] font-semibold shrink-0"
                              style={{ backgroundColor: s.color ?? '#6b7280' }}
                            >
                              {s.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                            </span>
                            <span className="font-medium">{s.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold">{formatPrice(s.revenue)}</td>
                        <td className="py-3 px-3 text-right">{s.count}</td>
                        <td className="py-3 px-3 text-right">{s.uniqueCustomers ?? 0}</td>
                        <td className="py-3 px-3 text-right">
                          <span className={(s.repeatRate ?? 0) >= 30 ? 'text-success font-medium' : 'text-ink-mid'}>
                            %{s.repeatRate ?? 0}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right text-ink-mid">{formatPrice(s.avgTicket ?? 0)}</td>
                        <td className="py-3 pl-3 text-right">
                          {s.avgRating ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="text-amber-500">★</span>
                              <span className="font-medium">{s.avgRating}</span>
                              <span className="text-xs text-ink-dim">({s.reviewCount})</span>
                            </span>
                          ) : (
                            <span className="text-ink-dim text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-ink-dim mt-3">
                <span className="font-medium">Tekrar %</span> = bu dönemde 2+ randevu alan müşterilerin oranı.
                <span className="font-medium ml-2">Ort. Sepet</span> = randevu başına ciro.
              </p>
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
