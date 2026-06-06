'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface RevenueData {
  range: { from: string; to: string };
  total: number;
  paymentCount: number;
  monthly: { month: string; amount: number }[];
  byPlan: { plan: string; count: number; amount: number }[];
  recent: Array<{
    id: string;
    amount: number;
    currency: string;
    method: string;
    createdAt: string;
    business: { name: string; slug: string } | null;
    plan: string | null;
  }>;
}

const PLAN_LABEL: Record<string, string> = {
  MONTHLY: 'Aylık',
  QUARTERLY: '3 Aylık',
  BIANNUAL: '6 Aylık',
  ANNUAL: 'Yıllık',
  CUSTOM: 'Özel',
};

export default function RevenuePage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const qs = params.toString();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-revenue', from, to],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<RevenueData>>(
        `/api/admin/revenue${qs ? `?${qs}` : ''}`,
      );
      return res.data;
    },
  });

  const maxMonthly = Math.max(...(data?.monthly.map((m) => m.amount) ?? [1]), 1);

  return (
    <div>
      <Header title="Gelir Raporu" subtitle="Aboneliklerden elde edilen gelir" />

      <div className="mb-6 flex flex-wrap gap-3 rounded-xl border bg-white p-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Başlangıç</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Bitiş</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm"
          />
        </div>
        <p className="ml-auto self-end text-xs text-slate-500">
          Varsayılan: son 12 ay
        </p>
      </div>

      {isLoading || !data ? (
        <p className="text-slate-500">Yükleniyor...</p>
      ) : (
        <>
          {/* Özet kartlar */}
          <div className="grid gap-4 sm:grid-cols-3 mb-6">
            <div className="rounded-xl border bg-white p-5">
              <p className="text-xs font-medium text-slate-500 uppercase">Toplam Gelir</p>
              <p className="mt-2 text-3xl font-bold tracking-tight">
                ₺{data.total.toLocaleString('tr-TR')}
              </p>
            </div>
            <div className="rounded-xl border bg-white p-5">
              <p className="text-xs font-medium text-slate-500 uppercase">Ödeme Sayısı</p>
              <p className="mt-2 text-3xl font-bold tracking-tight">{data.paymentCount}</p>
            </div>
            <div className="rounded-xl border bg-white p-5">
              <p className="text-xs font-medium text-slate-500 uppercase">Ortalama Ödeme</p>
              <p className="mt-2 text-3xl font-bold tracking-tight">
                ₺{data.paymentCount > 0
                  ? Math.round(data.total / data.paymentCount).toLocaleString('tr-TR')
                  : 0}
              </p>
            </div>
          </div>

          {/* Aylık bar chart (basit) */}
          <div className="rounded-xl border bg-white p-5 mb-6">
            <h3 className="font-semibold mb-4">Aylık Gelir</h3>
            <div className="space-y-2">
              {data.monthly.length === 0 ? (
                <p className="text-sm text-slate-500">Bu aralıkta ödeme yok.</p>
              ) : (
                data.monthly.map((m) => (
                  <div key={m.month} className="flex items-center gap-3">
                    <span className="w-20 text-xs font-medium text-slate-500">{m.month}</span>
                    <div className="flex-1 h-6 rounded-md bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${(m.amount / maxMonthly) * 100}%` }}
                      />
                    </div>
                    <span className="w-24 text-right text-sm font-medium">
                      ₺{m.amount.toLocaleString('tr-TR')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Plan kırılımı */}
          <div className="rounded-xl border bg-white p-5 mb-6">
            <h3 className="font-semibold mb-4">Plan Kırılımı</h3>
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr className="text-left">
                  <th className="pb-2">Plan</th>
                  <th className="pb-2 text-right">Adet</th>
                  <th className="pb-2 text-right">Toplam</th>
                </tr>
              </thead>
              <tbody>
                {data.byPlan.map((b) => (
                  <tr key={b.plan} className="border-t">
                    <td className="py-2">{PLAN_LABEL[b.plan] ?? b.plan}</td>
                    <td className="py-2 text-right">{b.count}</td>
                    <td className="py-2 text-right font-medium">
                      ₺{b.amount.toLocaleString('tr-TR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Son ödemeler */}
          <div className="rounded-xl border bg-white p-5">
            <h3 className="font-semibold mb-4">Son Ödemeler</h3>
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr className="text-left">
                  <th className="pb-2">Tarih</th>
                  <th className="pb-2">İşletme</th>
                  <th className="pb-2">Plan</th>
                  <th className="pb-2">Yöntem</th>
                  <th className="pb-2 text-right">Tutar</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2 text-slate-600">
                      {new Date(p.createdAt).toLocaleDateString('tr-TR')}
                    </td>
                    <td className="py-2 font-medium">{p.business?.name ?? '—'}</td>
                    <td className="py-2 text-slate-600">{PLAN_LABEL[p.plan ?? ''] ?? p.plan ?? '—'}</td>
                    <td className="py-2 text-slate-600">{p.method}</td>
                    <td className="py-2 text-right font-medium">
                      ₺{p.amount.toLocaleString('tr-TR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
