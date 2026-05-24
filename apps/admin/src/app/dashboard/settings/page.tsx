'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { useCurrentUser } from '@/components/providers/UserContext';
import { Header } from '@/components/layout/Header';
import { Save } from 'lucide-react';

interface BusinessHour {
  id?: string;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

const DAY_LABELS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
// DB stores Sunday=0, but we display Mon–Sun (1–7, 0=Sun)
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon–Sun

const DEFAULT_HOURS: BusinessHour[] = Array.from({ length: 7 }, (_, i) => ({
  dayOfWeek: DAY_ORDER[i],
  openTime: '09:00',
  closeTime: '19:00',
  isClosed: i >= 6, // Sunday closed by default
}));

function TimeInput({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <input
      type="time"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className="rounded-lg border px-2 py-1.5 text-sm focus:border-primary focus:outline-none disabled:opacity-40 disabled:bg-slate-50"
    />
  );
}

export default function SettingsPage() {
  const { businessId, user } = useCurrentUser();
  const isStaff = user?.role === 'STAFF';
  const qc = useQueryClient();
  const [hours, setHours] = useState<BusinessHour[]>(DEFAULT_HOURS);
  const [saved, setSaved] = useState(false);

  // Staff: fetch own staff profile to get staffId
  const { data: staffData } = useQuery({
    queryKey: ['business-staff-all', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{ id: string; workHours: BusinessHour[] }[]>>(
        `/api/businesses/${businessId}/staff/manage`,
      );
      return res.data;
    },
    enabled: !!businessId && isStaff,
  });
  const myStaffId = isStaff ? staffData?.[0]?.id : undefined;

  const { data: hoursData, isLoading } = useQuery({
    queryKey: isStaff ? ['staff-hours', myStaffId] : ['business-hours', businessId],
    queryFn: async () => {
      const url = isStaff
        ? `/api/businesses/${businessId}/staff/${myStaffId}/hours`
        : `/api/businesses/${businessId}/hours`;
      const { data: res } = await api.get<ApiSuccess<BusinessHour[]>>(url);
      return res.data;
    },
    enabled: isStaff ? !!myStaffId : !!businessId,
  });

  useEffect(() => {
    if (hoursData && hoursData.length > 0) {
      const mapped = DAY_ORDER.map((day) => {
        const existing = hoursData.find((h) => h.dayOfWeek === day);
        return existing ?? { dayOfWeek: day, openTime: '09:00', closeTime: '19:00', isClosed: false };
      });
      setHours(mapped);
    }
  }, [hoursData]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isStaff && myStaffId) {
        await api.put(`/api/businesses/${businessId}/staff/${myStaffId}/hours`, { hours });
      } else {
        await api.put(`/api/businesses/${businessId}/hours`, { hours });
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['business-hours'] });
      void qc.invalidateQueries({ queryKey: ['staff-hours'] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
  });

  const updateHour = (idx: number, field: keyof BusinessHour, value: string | boolean) => {
    setHours((prev) => prev.map((h, i) => i === idx ? { ...h, [field]: value } : h));
  };

  // Quick-fill: Mon-Fri same hours
  const applyWeekdays = (openTime: string, closeTime: string) => {
    setHours((prev) =>
      prev.map((h, i) =>
        i < 5 ? { ...h, openTime, closeTime, isClosed: false } : h,
      ),
    );
  };

  return (
    <div className="max-w-2xl">
      <Header
        title="Ayarlar"
        subtitle={isStaff ? 'Kendi çalışma saatlerinizi ayarlayın' : 'İşletme çalışma saatlerini düzenleyin'}
      />

      <section className="mt-6 rounded-xl border bg-white overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-slate-800">Çalışma Saatleri</h2>
            <p className="text-xs text-slate-400 mt-0.5">Randevuların alınabileceği saatleri belirleyin</p>
          </div>
          <button
            type="button"
            onClick={() => applyWeekdays('09:00', '19:00')}
            className="text-xs text-primary hover:underline"
          >
            Hafta içi 09–19 uygula
          </button>
        </div>

        {isLoading ? (
          <p className="px-5 py-6 text-slate-400 text-sm">Yükleniyor...</p>
        ) : (
          <div className="divide-y">
            {hours.map((h, i) => (
              <div key={h.dayOfWeek} className="flex items-center gap-4 px-5 py-3">
                <div className="w-24 shrink-0">
                  <p className="text-sm font-medium text-slate-700">{DAY_LABELS[i]}</p>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <div
                    className={`w-10 h-5 rounded-full transition-colors ${h.isClosed ? 'bg-slate-200' : 'bg-primary'}`}
                    onClick={() => updateHour(i, 'isClosed', !h.isClosed)}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow m-0.5 transition-transform ${h.isClosed ? '' : 'translate-x-5'}`}
                    />
                  </div>
                  <span className="text-xs text-slate-500 w-12">{h.isClosed ? 'Kapalı' : 'Açık'}</span>
                </label>

                {!h.isClosed ? (
                  <div className="flex items-center gap-2">
                    <TimeInput value={h.openTime} onChange={(v) => updateHour(i, 'openTime', v)} />
                    <span className="text-slate-400 text-sm">–</span>
                    <TimeInput value={h.closeTime} onChange={(v) => updateHour(i, 'closeTime', v)} />
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">Bu gün kapalı</span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="px-5 py-4 border-t bg-slate-50 flex items-center justify-between">
          {saved ? (
            <span className="text-sm text-green-600 font-medium">✓ Kaydedildi</span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: '#6C47FF' }}
          >
            <Save size={15} />
            {mutation.isPending ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>
      </section>
    </div>
  );
}
