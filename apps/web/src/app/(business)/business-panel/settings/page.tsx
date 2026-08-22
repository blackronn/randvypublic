'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { DeletionRequestCard } from '@/components/business/DeletionRequestCard';

interface Hour {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

// API/DB düzeni: JS getDay() → 0=Pazar. Dizi bu numarayla indekslenir.
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// Ekranda hafta Pazartesi'den başlasın (public profil ve admin paneli de böyle).
// Sadece GÖSTERİM sırası — kaydedilen değer her zaman `dayOfWeek`.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function SettingsPage() {
  const { data: business } = useOwnedBusiness();
  const [hours, setHours] = useState<Hour[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [applyPrompt, setApplyPrompt] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['hours', business?.id],
    queryFn: () =>
      api
        .get<{ data: Hour[] }>(`/api/businesses/${business!.id}/hours`)
        .then(unwrap),
    enabled: !!business,
  });

  useEffect(() => {
    if (data) {
      // 7 günü garanti et — eksik/null günleri kapalı + geçerli saatle doldur
      const filled: Hour[] = Array.from({ length: 7 }, (_, day) => {
        const h = data.find((x) => x.dayOfWeek === day);
        return {
          dayOfWeek: day,
          openTime: /^\d{2}:\d{2}$/.test(h?.openTime ?? '') ? (h!.openTime as string) : '09:00',
          closeTime: /^\d{2}:\d{2}$/.test(h?.closeTime ?? '') ? (h!.closeTime as string) : '18:00',
          isClosed: h?.isClosed ?? true,
        };
      });
      setHours(filled);
    }
  }, [data]);

  // Gösterim sırası artık dizi sırasıyla aynı değil (Pazartesi'den başlıyor),
  // bu yüzden indeksle değil `dayOfWeek` ile eşleşiyoruz.
  const update = (dayOfWeek: number, patch: Partial<Hour>) => {
    setHours((cur) => cur.map((h) => (h.dayOfWeek === dayOfWeek ? { ...h, ...patch } : h)));
  };

  // "Tüm günlere uygula" kaynağı: haftanın ilk açık ve geçerli günü.
  const copySource =
    DAY_ORDER.map((day) => hours.find((h) => h.dayOfWeek === day)).find(
      (h): h is Hour => !!h && !h.isClosed && h.openTime < h.closeTime,
    ) ?? null;

  /**
   * Kaynak günün saatini diğer günlere kopyalar.
   * `isClosed` KORUNUR — kapalı gün kapalı kalır, aksi halde kapattığın Pazar
   * sessizce yeniden açılır ve sitede "açık" görünür.
   */
  const applyToAll = (source: Hour) => {
    setHours((cur) =>
      cur.map((h) => ({ ...h, openTime: source.openTime, closeTime: source.closeTime })),
    );
    setApplyPrompt(false);
    setMsg({ ok: true, text: 'Saatler tüm günlere uygulandı — kapalı günler kapalı kaldı.' });
  };

  const save = async () => {
    if (!business) return;

    // Mobil panelde bu kontrol vardı, webde yoktu: 20:00–09:00 gibi ters bir
    // aralık kaydedilebiliyordu ve o gün hiçbir randevu saati üretilmiyordu.
    const invalid = hours.find((h) => !h.isClosed && h.openTime >= h.closeTime);
    if (invalid) {
      setMsg({
        ok: false,
        text: `${DAYS[invalid.dayOfWeek]}: açılış saati kapanış saatinden önce olmalı.`,
      });
      return;
    }

    setSaving(true);
    setMsg(null);
    try {
      // Kapalı günlerde bile geçerli HH:mm gönder (API her gün için zorunlu tutuyor)
      const payload = hours.map((h) => ({
        dayOfWeek: h.dayOfWeek,
        isClosed: h.isClosed,
        openTime: /^\d{2}:\d{2}$/.test(h.openTime) ? h.openTime : '09:00',
        closeTime: /^\d{2}:\d{2}$/.test(h.closeTime) ? h.closeTime : '18:00',
      }));
      await api.put(`/api/businesses/${business.id}/hours`, { hours: payload });
      setMsg({ ok: true, text: 'Çalışma saatleri kaydedildi ✓' });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.message ?? 'Kaydedilemedi, tekrar deneyin.' });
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
          {copySource && (
            <div className="border-b border-border-soft p-4">
              {applyPrompt ? (
                <div className="rounded-lg bg-surface-soft p-3">
                  <p className="text-sm">
                    <span className="font-medium">{DAYS[copySource.dayOfWeek]}</span> saati{' '}
                    <span className="font-medium">{copySource.openTime}–{copySource.closeTime}</span>{' '}
                    tüm günlere uygulansın mı? Kapalı günler kapalı kalır.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => applyToAll(copySource)}>Tümüne Uygula</Button>
                    <Button variant="outline" onClick={() => setApplyPrompt(false)}>
                      Tek Tek Devam Et
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setApplyPrompt(true)}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {DAYS[copySource.dayOfWeek]} saatini ({copySource.openTime}–{copySource.closeTime}) tüm günlere uygula
                </button>
              )}
            </div>
          )}
          {DAY_ORDER.map((day) => {
            const h = hours.find((x) => x.dayOfWeek === day);
            if (!h) return null;
            return (
            <div key={h.dayOfWeek} className="flex items-center gap-4 p-4 border-b border-border-soft last:border-0">
              <div className="w-24 font-medium text-sm">{DAYS[h.dayOfWeek]}</div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!h.isClosed}
                  onChange={(e) => update(h.dayOfWeek, { isClosed: !e.target.checked })}
                  className="rounded"
                />
                Açık
              </label>
              {!h.isClosed && (
                <>
                  <input
                    type="time"
                    value={h.openTime}
                    onChange={(e) => update(h.dayOfWeek, { openTime: e.target.value })}
                    className="h-9 px-2 rounded-md border border-border-soft text-sm"
                  />
                  <span className="text-ink-dim text-sm">—</span>
                  <input
                    type="time"
                    value={h.closeTime}
                    onChange={(e) => update(h.dayOfWeek, { closeTime: e.target.value })}
                    className="h-9 px-2 rounded-md border border-border-soft text-sm"
                  />
                </>
              )}
            </div>
            );
          })}
          <div className="p-4 flex items-center justify-end gap-3">
            {msg && (
              <span className={msg.ok ? 'text-sm font-medium text-success' : 'text-sm font-medium text-danger'}>
                {msg.text}
              </span>
            )}
            <Button onClick={save} loading={saving}>Kaydet</Button>
          </div>
        </div>
      )}

      {/* Isletme silme: dogrudan degil, admin onayli talep. */}
      {business && <DeletionRequestCard businessId={business.id} />}
    </div>
  );
}
