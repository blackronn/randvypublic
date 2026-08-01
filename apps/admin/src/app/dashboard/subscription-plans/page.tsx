'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface PlanConfig {
  id: string;
  key: string;
  label: string;
  months: number;
  amountKurus: number;
  isActive: boolean;
  sortOrder: number;
}

export default function SubscriptionPlansPage() {
  const { data: plans, isLoading, refetch } = useQuery({
    queryKey: ['admin-subscription-plans'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<PlanConfig[]>>('/api/admin/subscription-plans');
      return res.data;
    },
  });

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (plans) {
      const d: Record<string, string> = {};
      plans.forEach((p) => {
        d[p.key] = (p.amountKurus / 100).toString();
      });
      setDraft(d);
    }
  }, [plans]);

  const savePrice = async (p: PlanConfig) => {
    const tl = parseFloat(draft[p.key] ?? '');
    if (isNaN(tl) || tl < 0) {
      setMsg('Geçersiz fiyat');
      return;
    }
    setSavingKey(p.key);
    setMsg(null);
    try {
      await api.put(`/api/admin/subscription-plans/${p.key}`, { amountKurus: Math.round(tl * 100) });
      setMsg(`${p.label} planı ${tl}₺ olarak güncellendi ✓`);
      void refetch();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setMsg(err.response?.data?.message ?? 'Kaydedilemedi');
    } finally {
      setSavingKey(null);
    }
  };

  const toggleActive = async (p: PlanConfig) => {
    await api.put(`/api/admin/subscription-plans/${p.key}`, { isActive: !p.isActive });
    void refetch();
  };

  return (
    <div>
      <Header title="Abonelik Planları" />
      <p className="mb-4 text-sm text-slate-500">
        İşletmelerin satın alma ekranında gördüğü abonelik fiyatları. Değiştirdiğinde anında geçerli olur.
      </p>
      {msg && <p className="mb-4 text-sm font-medium text-emerald-600">{msg}</p>}

      {isLoading ? (
        <p className="text-slate-500">Yükleniyor...</p>
      ) : !plans || plans.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
          Veritabanında abonelik planı yok. Seed çalıştırın:{' '}
          <code className="rounded bg-amber-100 px-1">pnpm --filter @appointly/database exec tsx prisma/seed-prod.ts</code>
        </p>
      ) : (
        <div className="space-y-3">
          {plans?.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-xl border bg-white p-4">
              <div className="min-w-[150px]">
                <p className="font-semibold">{p.label}</p>
                <p className="text-xs text-slate-500">
                  {p.key} · {p.key === 'TEST_DAILY' ? 'günlük yenileme' : `${p.months} ay`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={draft[p.key] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [p.key]: e.target.value }))}
                  className="w-32 rounded-lg border px-3 py-2 text-sm"
                />
                <span className="text-sm text-slate-500">₺</span>
              </div>
              <button
                type="button"
                onClick={() => savePrice(p)}
                disabled={savingKey === p.key}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {savingKey === p.key ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
              <button
                type="button"
                onClick={() => toggleActive(p)}
                className={`rounded-lg px-3 py-2 text-sm ${p.isActive ? 'text-red-600' : 'text-emerald-600'}`}
              >
                {p.isActive ? 'Pasifleştir' : 'Aktifleştir'}
              </button>
              {!p.isActive && (
                <span className="text-xs text-amber-600">(Pasif — kullanıcılara gösterilmez)</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
