'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp, DollarSign, Calendar, Users } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, cn } from '@/lib/utils';

export default function ReportsPage() {
  const { data: business } = useOwnedBusiness();
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'year'>('month');

  const { data, isLoading } = useQuery({
    queryKey: ['reports', business?.id, range],
    queryFn: () =>
      api
        .get<{ data: any }>(`/api/businesses/${business!.id}/reports`, { params: { range } })
        .then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-6xl">
      <PanelHeader title="Gelir Raporu" subtitle="Günlük, haftalık ve aylık gelir takibi" />

      <div className="flex gap-1 bg-surface-low rounded-lg p-1 mb-6 w-fit">
        {[
          { v: 'today', label: 'Bugün' },
          { v: 'week', label: 'Bu Hafta' },
          { v: 'month', label: 'Bu Ay' },
          { v: 'year', label: 'Bu Yıl' },
        ].map((r) => (
          <button
            key={r.v}
            onClick={() => setRange(r.v as any)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium',
              range === r.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
            )}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-4 gap-4">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Stat icon={<DollarSign size={18} />} label="Toplam Gelir" value={formatPrice(data?.totalRevenue ?? 0)} />
            <Stat icon={<Calendar size={18} />} label="Toplam Randevu" value={String(data?.totalAppointments ?? 0)} />
            <Stat icon={<TrendingUp size={18} />} label="Ortalama Sepet" value={formatPrice(data?.avgBasket ?? 0)} />
            <Stat icon={<Users size={18} />} label="Yeni Müşteri" value={String(data?.newCustomers ?? 0)} />
          </div>

          {data?.topServices && (
            <div className="bg-white rounded-xl border border-border-soft p-6">
              <h3 className="font-semibold mb-4">En Çok Tercih Edilen Hizmetler</h3>
              <div className="space-y-2">
                {data.topServices.map((s: any) => (
                  <div key={s.id} className="flex justify-between py-2 border-b border-border-soft last:border-0 text-sm">
                    <span>{s.name}</span>
                    <span className="text-ink-dim">{s.count} randevu</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="bg-white rounded-xl border border-border-soft p-5">
      <div className="w-9 h-9 rounded-lg bg-primary-100 text-primary grid place-items-center mb-3">{icon}</div>
      <p className="text-xs text-ink-dim">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}
