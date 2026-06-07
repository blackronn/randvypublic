'use client';
import { useQuery } from '@tanstack/react-query';
import { Calendar, DollarSign, Users, TrendingUp } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice } from '@/lib/utils';

interface Stats {
  todayAppointments: number;
  todayRevenue: number;
  monthRevenue: number;
  totalCustomers: number;
}

export default function TodayPage() {
  const { data: business, summary } = useOwnedBusiness();

  // mine=true → owner/staff sadece kendi randevu istatistiklerini görür.
  const { data: stats, isLoading } = useQuery({
    queryKey: ['business-stats', business?.id, 'mine'],
    queryFn: () => api.get<{ data: Stats }>(`/api/businesses/${business!.id}/stats?mine=true`).then(unwrap),
    enabled: !!business,
  });

  const today = new Date().toLocaleDateString('tr-TR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="p-6 sm:p-8 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Bugün</h1>
          <p className="text-sm text-ink-dim mt-1">{today}</p>
        </div>
      </div>

      {summary?.isApproved === false && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
          <span className="mt-1.5 h-2 w-2 rounded-full bg-amber-500 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-amber-900">İşletmen onay bekliyor</p>
            <p className="text-sm text-amber-800 mt-0.5 leading-relaxed">
              Hesabını şimdiden kurabilirsin (hizmet, personel, çalışma saatleri). Ekibimiz onayladıktan sonra işletmen aramada görünür ve müşteriler randevu alabilir.
            </p>
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          icon={<Calendar size={18} />}
          label="Bugünkü Randevu"
          value={isLoading ? '—' : String(stats?.todayAppointments ?? 0)}
          color="primary"
        />
        <StatCard
          icon={<DollarSign size={18} />}
          label="Bugünkü Gelir"
          value={isLoading ? '—' : formatPrice(stats?.todayRevenue ?? 0)}
          color="success"
        />
        <StatCard
          icon={<TrendingUp size={18} />}
          label="Aylık Gelir"
          value={isLoading ? '—' : formatPrice(stats?.monthRevenue ?? 0)}
          color="warning"
        />
        <StatCard
          icon={<Users size={18} />}
          label="Toplam Müşteri"
          value={isLoading ? '—' : String(stats?.totalCustomers ?? 0)}
          color="info"
        />
      </div>

      <div className="bg-white rounded-xl border border-border-soft p-6">
        <h2 className="font-semibold mb-4">Yaklaşan Randevular</h2>
        <UpcomingAppointments businessId={business?.id} />
      </div>
    </div>
  );
}

function StatCard({
  icon, label, value, color,
}: { icon: React.ReactNode; label: string; value: string; color: 'primary' | 'success' | 'warning' | 'info' }) {
  const colorClasses = {
    primary: 'bg-primary-100 text-primary',
    success: 'bg-emerald-100 text-emerald-700',
    warning: 'bg-amber-100 text-amber-700',
    info: 'bg-blue-100 text-blue-700',
  }[color];
  return (
    <div className="bg-white rounded-xl border border-border-soft p-5">
      <div className={`w-9 h-9 rounded-lg grid place-items-center mb-3 ${colorClasses}`}>
        {icon}
      </div>
      <p className="text-xs text-ink-dim">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}

function UpcomingAppointments({ businessId }: { businessId?: string }) {
  const today = new Date().toISOString().slice(0, 10);
  // mine=true → "Yaklaşan Randevular" kişisel queue, başka staff'in randevuları gözükmesin.
  const { data, isLoading } = useQuery({
    queryKey: ['business-calendar', businessId, today, 'mine'],
    queryFn: () =>
      api
        .get<{ data: any }>(`/api/businesses/${businessId}/appointments`, {
          params: { date: today, mine: 'true' },
        })
        .then(unwrap)
        .catch(() => []),
    enabled: !!businessId,
  });

  if (isLoading) return <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>;
  const items = Array.isArray(data) ? data : data?.items ?? [];

  const now = new Date();
  const upcoming = items
    .filter((a: any) => {
      const status = String(a.status ?? '').toUpperCase();
      return (
        new Date(a.startTime) > now &&
        (status === 'PENDING' || status === 'CONFIRMED')
      );
    })
    .sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  if (upcoming.length === 0) return <p className="text-sm text-ink-dim">Bugün için bekleyen randevu yok.</p>;

  return (
    <div className="divide-y divide-border-soft">
      {upcoming.slice(0, 6).map((a: any) => {
        const start = new Date(a.startTime);
        return (
          <div key={a.id} className="py-3 flex items-center gap-4">
            <div className="text-center w-14 shrink-0">
              <div className="text-lg font-semibold text-primary">
                {start.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm">
                {a.customer?.firstName} {a.customer?.lastName}
              </p>
              <p className="text-xs text-ink-dim">
                {a.service?.name} · {a.staff?.firstName} {a.staff?.lastName}
              </p>
            </div>
            <span className="text-sm font-semibold">{formatPrice(a.totalPrice)}</span>
          </div>
        );
      })}
    </div>
  );
}
