'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { DeletionRequestCard } from '@/components/business/DeletionRequestCard';
import { cn } from '@/lib/utils';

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

export function SettingsContent({ personal = false }: { personal?: boolean }): React.JSX.Element {
  const { data: business, staffId: myStaffId, isOwner, isStaff } = useOwnedBusiness();
  const qc = useQueryClient();
  const [hours, setHours] = useState<Hour[]>([]);
  const [slotInterval, setSlotInterval] = useState<number | null>(15);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [applyPrompt, setApplyPrompt] = useState(false);

  const isPersonalView = personal || (isStaff && !isOwner);
  const isSelfStaff = isPersonalView && !!myStaffId;

  // Personel ise kendi saatlerini (/staff/:id/hours) çeker, işletme sahibi ise işletme saatlerini (/hours) çeker.
  const hoursUrl = !business ? '' : isSelfStaff
    ? `/api/businesses/${business!.id}/staff/${myStaffId}/hours`
    : `/api/businesses/${business!.id}/hours`;

  const { data: staffList } = useQuery({
    queryKey: ['staff-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: any[] }>(`/api/businesses/${business!.id}/staff/manage`)
        .then(unwrap),
    enabled: !!business && isSelfStaff,
  });

  useEffect(() => {
    if (isSelfStaff && staffList && myStaffId) {
      const me = staffList.find((s: any) => s.id === myStaffId);
      if (me) {
        setSlotInterval(me.slotIntervalMinutes ?? null);
      }
    } else if (business && !isSelfStaff) {
      setSlotInterval((business as any).slotIntervalMinutes ?? 15);
    }
  }, [business, isSelfStaff, staffList, myStaffId]);

  const { data, isLoading } = useQuery({
    queryKey: ['hours', business?.id, isSelfStaff ? myStaffId : 'business'],
    queryFn: () =>
      api
        .get<{ data: Hour[] }>(hoursUrl)
        .then(unwrap),
    enabled: !!business && (!isSelfStaff || !!myStaffId),
  });
  const { data: businessHoursData } = useQuery({
    queryKey: ['hours', business?.id, 'business'],
    queryFn: () => api.get<{ data: Hour[] }>(`/api/businesses/${business!.id}/hours`).then(unwrap),
    enabled: !!business && isSelfStaff,
  });

  useEffect(() => {
    if (data) {
      // 7 günü garanti et — eksik/null günleri kapalı + geçerli saatle doldur
      const filled: Hour[] = Array.from({ length: 7 }, (_, day) => {
        const h = data.find((x) => x.dayOfWeek === day) ?? businessHoursData?.find((x) => x.dayOfWeek === day);
        return {
          dayOfWeek: day,
          openTime: /^\d{2}:\d{2}$/.test(h?.openTime ?? '') ? (h!.openTime as string) : '09:00',
          closeTime: /^\d{2}:\d{2}$/.test(h?.closeTime ?? '') ? (h!.closeTime as string) : '18:00',
          isClosed: h?.isClosed ?? true,
        };
      });
      setHours(filled);
    }
  }, [data, businessHoursData]);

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
    if (slotInterval !== null && (!Number.isInteger(slotInterval) || slotInterval < 5 || slotInterval > (isSelfStaff ? 240 : 120))) {
      setMsg({ ok: false, text: `Randevu aralığı 5–${isSelfStaff ? 240 : 120} dakika arasında olmalı.` });
      return;
    }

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
      if (isSelfStaff) {
        const hoursChanged = payload.some((h) => {
          const inherited = businessHoursData?.find((x) => x.dayOfWeek === h.dayOfWeek);
          return !inherited || inherited.isClosed !== h.isClosed || inherited.openTime !== h.openTime || inherited.closeTime !== h.closeTime;
        });
        const operations = [api.put(`/api/businesses/${business.id}/staff/${myStaffId}`, { slotIntervalMinutes: slotInterval })];
        if ((data?.length ?? 0) > 0 || hoursChanged) {
          operations.push(api.put(`/api/businesses/${business.id}/staff/${myStaffId}/hours`, { hours: payload }));
        }
        await Promise.all(operations);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['staff-manage', business.id] }),
          qc.invalidateQueries({ queryKey: ['hours', business.id, myStaffId] }),
        ]);
        setMsg({ ok: true, text: 'Çalışma saatleriniz ve randevu aralığınız kaydedildi ✓' });
      } else {
        await api.put(`/api/businesses/${business.id}/hours`, {
          hours: payload,
          slotIntervalMinutes: slotInterval ?? 15,
        });
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] }),
          qc.invalidateQueries({ queryKey: ['business-detail', business.slug] }),
          qc.invalidateQueries({ queryKey: ['hours', business.id, 'business'] }),
        ]);
        setMsg({ ok: true, text: 'Çalışma saatleri ve randevu aralığı kaydedildi ✓' });
      }
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.message ?? 'Kaydedilemedi, tekrar deneyin.' });
    } finally {
      setSaving(false);
    }
  };

  const resetHours = async () => {
    if (!business || !myStaffId) return;
    setSaving(true);
    setMsg(null);
    try {
      await api.delete(`/api/businesses/${business.id}/staff/${myStaffId}/hours`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['hours', business.id, myStaffId] }),
        qc.invalidateQueries({ queryKey: ['staff-manage', business.id] }),
      ]);
      setMsg({ ok: true, text: 'İşletme saatleri varsayılanına dönüldü.' });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.response?.data?.message ?? 'Varsayılana dönülemedi.' });
    } finally {
      setSaving(false);
    }
  };

  if (isPersonalView && !myStaffId) {
    return <div className="p-6 sm:p-8">Kişisel personel kaydınız yükleniyor veya bulunamadı.</div>;
  }

  return (
    <div className="p-6 sm:p-8 max-w-3xl space-y-6">
      <PanelHeader
        title={isSelfStaff ? 'Kendi Çalışma Saatlerim' : 'İşletme Çalışma Saatleri'}
        subtitle={
          isSelfStaff
            ? 'Kendi çalışma saatlerinizi, kapalı günlerinizi ve randevu aralığınızı ayarlayın'
            : 'Açılış saatlerini, tatil günlerini ve randevu aralıklarını ayarla'
        }
      />

      {/* Randevu Başlangıç Aralığı (Slot Periyodu) */}
      <div className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
        <div>
          <h3 className="font-semibold text-ink">Randevu Başlangıç Aralığı (Periyot)</h3>
          <p className="text-xs text-ink-dim mt-0.5">
            Müşterilerin randevu alırken göreceği saat aralıklarını belirleyin.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {isSelfStaff && (
            <button type="button" onClick={() => setSlotInterval(null)}
              className={cn('p-3.5 rounded-xl border text-left text-sm font-semibold', slotInterval === null ? 'border-primary bg-primary/5 text-primary' : 'border-border-soft')}>
              İşletme varsayılanı
            </button>
          )}
          {[
            { value: 15, label: '15 Dakika', sub: '09:00, 09:15, 09:30...' },
            { value: 30, label: '30 Dakika', sub: '09:00, 09:30, 10:00...' },
            { value: 45, label: '45 Dakika', sub: '09:00, 09:45, 10:30...' },
            { value: 60, label: '60 Dakika', sub: '09:00, 10:00, 11:00...' },
          ].map((opt) => {
            const isSelected = slotInterval === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSlotInterval(opt.value)}
                className={cn(
                  'flex flex-col items-start p-3.5 rounded-xl border text-left transition-all',
                  isSelected
                    ? 'border-primary bg-primary/5 text-primary shadow-sm ring-1 ring-primary/20'
                    : 'border-border-soft bg-white text-ink-mid hover:border-border hover:bg-surface-low/50',
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className={cn('text-sm font-semibold', isSelected ? 'text-primary' : 'text-ink')}>
                    {opt.label}
                  </span>
                  {opt.value === 15 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-low text-ink-dim font-normal">
                      Varsayılan
                    </span>
                  )}
                </div>
                <span className="text-xs text-ink-dim mt-1 font-mono">
                  {opt.sub}
                </span>
              </button>
            );
          })}
          {isSelfStaff && (
            <button type="button" onClick={() => setSlotInterval(40)}
              className={cn('p-3.5 rounded-xl border text-left text-sm font-semibold', slotInterval !== null && ![15, 30, 45, 60].includes(slotInterval) ? 'border-primary bg-primary/5 text-primary' : 'border-border-soft')}>
              Özel
            </button>
          )}
        </div>
        {isSelfStaff && slotInterval !== null && ![15, 30, 45, 60].includes(slotInterval) && (
          <label className="block text-sm">Özel aralık (dakika, 5–240)
            <input type="number" min={5} max={240} step={1} value={slotInterval}
              onChange={(e) => setSlotInterval(Number(e.target.value))}
              className="mt-1 block h-9 w-40 px-2 rounded-md border border-border-soft" />
          </label>
        )}
        <p className="text-xs text-ink-dim">
          Örnek: 45 dakika seçildiğinde randevu başlangıç saatleri 09:00, 09:45, 10:30, 11:15 şeklinde ilerler.
        </p>
      </div>

      {isLoading || (isSelfStaff && !businessHoursData) ? (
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
            {isSelfStaff && (data?.length ?? 0) > 0 && (
              <Button variant="outline" onClick={resetHours} loading={saving}>İşletme saatlerini kullan</Button>
            )}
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
      {business && !isSelfStaff && <DeletionRequestCard businessId={business.id} />}
    </div>
  );
}

