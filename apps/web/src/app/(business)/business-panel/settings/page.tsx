'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
      <PanelHeader title="Çalışma Saatleri" subtitle="Açılış saatlerini ve tatil günlerini ayarla" />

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
