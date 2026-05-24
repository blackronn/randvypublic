'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/components/providers/UserContext';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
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
    totalUsers: number;
    newUsersThisWeek: number;
    totalBusinesses: number;
    pendingBusinesses: number;
    appointmentsThisMonth: number;
    appointmentsMonthChangePercent: number;
    platformRevenue: number;
  };
  charts: {
    userRegistrations: { date: string; count: number }[];
    businessesByCategory: { name: string; value: number }[];
    appointmentsLast7Days: { date: string; count: number }[];
  };
  recentBusinesses: Array<{
    id: string;
    name: string;
    isVerified: boolean;
    createdAt: string;
    ownerName: string;
    categoryName: string;
  }>;
}

const COLORS = ['#6C47FF', '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3'];

export default function DashboardPage() {
  const { user } = useCurrentUser();
  const router = useRouter();

  // Business owner and staff go straight to calendar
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

  if (isLoading) {
    return <p className="text-slate-500">Yükleniyor...</p>;
  }

  if (error || !data) {
    return <p className="text-red-600">Dashboard verisi alınamadı</p>;
  }

  const { metrics, charts, recentBusinesses } = data;

  return (
    <div>
      <Header title="Genel Bakış" subtitle="Platform metrikleri" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Toplam Kullanıcı" value={metrics.totalUsers} hint={`+${metrics.newUsersThisWeek} bu hafta`} />
        <MetricCard label="İşletmeler" value={metrics.totalBusinesses} hint={`${metrics.pendingBusinesses} onay bekliyor`} />
        <MetricCard
          label="Bu Ay Randevu"
          value={metrics.appointmentsThisMonth}
          hint={`%${metrics.appointmentsMonthChangePercent} geçen aya göre`}
        />
        <MetricCard label="Platform Geliri" value={`₺${metrics.platformRevenue}`} hint="placeholder" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <ChartCard title="Son 30 Gün Kayıt">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={charts.userRegistrations}>
              <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'd MMM', { locale: tr })} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke="#6C47FF" strokeWidth={2} />
            </LineChart>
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

        <ChartCard title="Son 7 Gün Randevu" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={charts.appointmentsLast7Days}>
              <XAxis dataKey="date" tickFormatter={(d) => format(new Date(d), 'EEE', { locale: tr })} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#6C47FF" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="mt-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Son İşletme Kayıtları</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-5 py-3">İşletme</th>
              <th className="px-5 py-3">Sahip</th>
              <th className="px-5 py-3">Kategori</th>
              <th className="px-5 py-3">Durum</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {recentBusinesses.map((b) => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="px-5 py-3 font-medium">{b.name}</td>
                <td className="px-5 py-3">{b.ownerName}</td>
                <td className="px-5 py-3">{b.categoryName}</td>
                <td className="px-5 py-3">
                  {b.isVerified ? (
                    <span className="text-green-600">Onaylı</span>
                  ) : (
                    <span className="text-amber-600">Bekliyor</span>
                  )}
                </td>
                <td className="px-5 py-3 text-right">
                  {!b.isVerified && (
                    <button
                      type="button"
                      onClick={() => approve(b.id)}
                      className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Onayla
                    </button>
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

function MetricCard({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>
    </div>
  );
}

function ChartCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-5 ${className ?? ''}`}>
      <h3 className="mb-4 font-semibold text-slate-800">{title}</h3>
      {children}
    </div>
  );
}
