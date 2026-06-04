'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface Hour {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

export default function SettingsPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const [hours, setHours] = useState<Hour[]>([]);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['hours', business?.id],
    queryFn: () =>
      api
        .get<{ data: Hour[] }>(`/api/businesses/${business!.id}/hours`)
        .then(unwrap),
    enabled: !!business,
  });

  // ── Sadakat puanı ────────────────────────────────────────────────────────
  const { data: loyalty } = useQuery({
    queryKey: ['loyalty', business?.id],
    queryFn: () =>
      api
        .get<{ data: { enabled: boolean; earnRate: number } }>(
          `/api/businesses/${business!.id}/loyalty/settings`,
        )
        .then(unwrap),
    enabled: !!business,
  });
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(false);
  const [loyaltyRate, setLoyaltyRate] = useState('10');
  const [savingLoyalty, setSavingLoyalty] = useState(false);

  useEffect(() => {
    if (loyalty) {
      setLoyaltyEnabled(loyalty.enabled);
      setLoyaltyRate(String(loyalty.earnRate));
    }
  }, [loyalty]);

  const toggleLoyalty = async (next: boolean) => {
    if (!business) return;
    setLoyaltyEnabled(next);
    setSavingLoyalty(true);
    try {
      await api.patch(`/api/businesses/${business.id}/loyalty/settings`, { enabled: next });
      void qc.invalidateQueries({ queryKey: ['loyalty'] });
    } catch {
      setLoyaltyEnabled(!next);
    } finally {
      setSavingLoyalty(false);
    }
  };

  const saveLoyaltyRate = async () => {
    if (!business) return;
    const rate = parseInt(loyaltyRate, 10);
    if (Number.isNaN(rate) || rate < 0 || rate > 100) return;
    setSavingLoyalty(true);
    try {
      await api.patch(`/api/businesses/${business.id}/loyalty/settings`, { earnRate: rate });
      void qc.invalidateQueries({ queryKey: ['loyalty'] });
    } finally {
      setSavingLoyalty(false);
    }
  };

  useEffect(() => {
    if (data) setHours(data);
  }, [data]);

  const update = (idx: number, patch: Partial<Hour>) => {
    setHours((cur) => cur.map((h, i) => (i === idx ? { ...h, ...patch } : h)));
  };

  const save = async () => {
    if (!business) return;
    setSaving(true);
    try {
      await api.put(`/api/businesses/${business.id}/hours`, { hours });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-3xl space-y-6">
      <PanelHeader title="Ayarlar" subtitle="Çalışma saatleri, otomatik onay, sadakat puanı" />

      {/* ── Sadakat Puanı Kartı ─────────────────────────────────────────── */}
      <div className={`bg-white rounded-2xl border-2 p-5 transition-colors ${loyaltyEnabled ? 'border-amber-300 bg-amber-50/30' : 'border-border-soft'}`}>
        <div className="flex items-start gap-4">
          <div className={`h-11 w-11 rounded-full grid place-items-center text-white shrink-0 ${loyaltyEnabled ? 'bg-amber-500' : 'bg-primary'}`}>
            🏆
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">Sadakat Puanı Sistemi</h3>
                <p className="text-sm text-ink-dim mt-0.5">
                  {loyaltyEnabled
                    ? `Her 100₺ harcamada ${loyaltyRate} puan kazandırır`
                    : 'Müşteriler puan toplamıyor'}
                </p>
              </div>
              <label className="inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={loyaltyEnabled}
                  onChange={(e) => toggleLoyalty(e.target.checked)}
                  disabled={savingLoyalty}
                  className="sr-only peer"
                />
                <div className="relative w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-amber-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border after:border-slate-300 after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {loyaltyEnabled && (
              <div className="mt-4 flex items-center gap-2 flex-wrap">
                <span className="text-sm text-ink-mid">100₺ =</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={loyaltyRate}
                  onChange={(e) => setLoyaltyRate(e.target.value)}
                  className="w-20 h-9 px-3 rounded-lg border border-border-soft text-sm text-center focus:outline-none focus:border-amber-500"
                />
                <span className="text-sm text-ink-mid">puan</span>
                <Button size="sm" onClick={saveLoyaltyRate} disabled={savingLoyalty}>
                  Kaydet
                </Button>
              </div>
            )}

            <div className="mt-3 pt-3 border-t border-border-soft/60 text-xs text-ink-dim leading-relaxed flex items-start gap-1.5">
              <span>ℹ️</span>
              <span>
                Açıkken: randevu <strong>COMPLETED</strong> olduğunda otomatik puan eklenir.
                Müşteri kartlarında ve müşteri profilinde puan gözükür.
              </span>
            </div>
          </div>
        </div>
      </div>

      <h2 className="text-lg font-semibold pt-2">Çalışma Saatleri</h2>

      {isLoading ? (
        <div className="space-y-2">{[...Array(7)].map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft">
          {hours.map((h, idx) => (
            <div key={h.dayOfWeek} className="flex items-center gap-4 p-4 border-b border-border-soft last:border-0">
              <div className="w-24 font-medium text-sm">{DAYS[h.dayOfWeek]}</div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!h.isClosed}
                  onChange={(e) => update(idx, { isClosed: !e.target.checked })}
                  className="rounded"
                />
                Açık
              </label>
              {!h.isClosed && (
                <>
                  <input
                    type="time"
                    value={h.openTime}
                    onChange={(e) => update(idx, { openTime: e.target.value })}
                    className="h-9 px-2 rounded-md border border-border-soft text-sm"
                  />
                  <span className="text-ink-dim text-sm">—</span>
                  <input
                    type="time"
                    value={h.closeTime}
                    onChange={(e) => update(idx, { closeTime: e.target.value })}
                    className="h-9 px-2 rounded-md border border-border-soft text-sm"
                  />
                </>
              )}
            </div>
          ))}
          <div className="p-4 flex justify-end">
            <Button onClick={save} loading={saving}>Kaydet</Button>
          </div>
        </div>
      )}
    </div>
  );
}
