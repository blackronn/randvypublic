'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/components/providers/UserContext';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';

interface DashboardData {
  metrics: {
    totalBusinesses: number;
    activeBusinesses: number;
    expiredBusinesses: number;
    noSubscriptionBusinesses: number;
    expiringIn7Days: number;
    newBusinessesThisWeek: number;
    revenueThisMonth: number;
    revenueTotal: number;
  };
  charts: {
    businessesByCategory: { name: string; value: number }[];
    revenueByDay: { date: string; total: number }[];
  };
  recentBusinesses: Array<{
    id: string;
    name: string;
    isVerified: boolean;
    isActive: boolean;
    createdAt: string;
    ownerName: string;
    categoryName: string;
    subscriptionStatus: string | null;
    subscriptionEndDate: string | null;
  }>;
}

const COLORS = ['#6C47FF', '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3'];

function subBadge(status: string | null) {
  if (!status) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Abonelik yok</span>;
  const map: Record<string, string> = {
    ACTIVE: 'bg-green-100 text-green-700',
    EXPIRED: 'bg-red-100 text-red-600',
    CANCELLED: 'bg-slate-100 text-slate-500',
  };
  const labels: Record<string, string> = { ACTIVE: 'Aktif', EXPIRED: 'Süresi doldu', CANCELLED: 'İptal' };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[status] ?? ''}`}>{labels[status] ?? status}</span>;
}

export default function DashboardPage() {
  const { user } = useCurrentUser();
  const router = useRouter();

  useEffect(() => {
    if (user && user.role !== 'ADMIN') {
      router.replace('/dashboard/calendar');
    }
  }, [user, router]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const { data: body } = await api.get<ApiSuccess<DashboardData>>('/api/admin/dashboard');
      return body.data;
    },
    enabled: user?.role === 'ADMIN',
  });

  const approve = async (id: string) => {
    await api.patch(`/api/admin/businesses/${id}`, { isVerified: true });
    void refetch();
  };

  const reject = async (id: string, name: string) => {
    if (!confirm(`${name} işletmesi reddedilsin mi? (Devre dışı bırakılır)`)) return;
    await api.patch(`/api/admin/businesses/${id}`, { isVerified: false, isActive: false });
    void refetch();
  };

  if (isLoading) return <p className="text-slate-500">Yükleniyor...</p>;
  if (error || !data) return <p className="text-red-600">Dashboard verisi alınamadı</p>;

  const { metrics, charts, recentBusinesses } = data;

  return (
    <div>
      <Header title="Genel Bakış" subtitle="Platform metrikleri" />

      {/* Metrikler */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Toplam Gelir"
          value={`₺${metrics.revenueTotal.toLocaleString('tr-TR')}`}
          hint={`₺${metrics.revenueThisMonth.toLocaleString('tr-TR')} bu ay`}
          color="purple"
        />
        <MetricCard
          label="Aktif Abonelik"
          value={metrics.activeBusinesses}
          hint={`${metrics.expiringIn7Days} tanesi 7 gün içinde bitiyor`}
          color={metrics.expiringIn7Days > 0 ? 'amber' : 'green'}
        />
        <MetricCard
          label="Süresi Dolan"
          value={metrics.expiredBusinesses}
          hint="Pasife alındı"
          color={metrics.expiredBusinesses > 0 ? 'red' : 'slate'}
        />
        <MetricCard
          label="Yeni İşletme"
          value={metrics.newBusinessesThisWeek}
          hint={`${metrics.noSubscriptionBusinesses} aboneliği yok`}
          color="blue"
        />
      </div>

      {/* Uyarı bandı */}
      {metrics.expiringIn7Days > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
          <strong>{metrics.expiringIn7Days} işletmenin</strong> aboneliği 7 gün içinde sona eriyor — yenileme için saha ekibini bilgilendirin.
        </div>
      )}

      {/* Grafikler */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ChartCard title="Son 30 Gün Gelir (₺)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={charts.revenueByDay}>
              <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'd MMM', { locale: tr })} />
              <YAxis allowDecimals={false} />
              <Tooltip formatter={(v) => `₺${Number(v).toLocaleString('tr-TR')}`} />
              <Bar dataKey="total" fill="#6C47FF" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Kategori Dağılımı">
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={charts.businessesByCategory} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80}>
                {charts.businessesByCategory.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Son işletmeler */}
      <div className="mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Son İşletme Kayıtları</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-5 py-3">İşletme</th>
              <th className="px-5 py-3">Kategori</th>
              <th className="px-5 py-3">Abonelik</th>
              <th className="px-5 py-3">Bitiş</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {recentBusinesses.map((b) => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="px-5 py-3">
                  <div className="font-medium">{b.name}</div>
                  <div className="text-xs text-slate-400">{b.ownerName}</div>
                </td>
                <td className="px-5 py-3 text-slate-500">{b.categoryName}</td>
                <td className="px-5 py-3">{subBadge(b.subscriptionStatus)}</td>
                <td className="px-5 py-3 text-slate-500">
                  {b.subscriptionEndDate
                    ? new Date(b.subscriptionEndDate).toLocaleDateString('tr-TR')
                    : '—'}
                </td>
                <td className="px-5 py-3 text-right space-x-2">
                  {!b.isVerified && (
                    <>
                      <button
                        type="button"
                        onClick={() => approve(b.id)}
                        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Onayla
                      </button>
                      <button
                        type="button"
                        onClick={() => reject(b.id, b.name)}
                        className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Reddet
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
  color = 'slate',
}: {
  label: string;
  value: string | number;
  hint: string;
  color?: 'purple' | 'green' | 'red' | 'amber' | 'blue' | 'slate';
}) {
  const colors = {
    purple: 'text-purple-600',
    green: 'text-green-600',
    red: 'text-red-500',
    amber: 'text-amber-500',
    blue: 'text-blue-500',
    slate: 'text-slate-700',
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-2 text-3xl font-bold ${colors[color]}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="mb-4 font-semibold text-slate-800">{title}</h3>
      {children}
    </div>
  );
}
