'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format, addDays, startOfWeek, isSameDay } from 'date-fns';
import { tr } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Plus, X, Wifi, WifiOff } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { useCurrentUser } from '@/components/providers/UserContext';

// ─── Constants ────────────────────────────────────────────────────────────────
const DAY_START_HOUR = 8;
const DAY_END_HOUR = 21;
const TOTAL_MINUTES = (DAY_END_HOUR - DAY_START_HOUR) * 60;
const PX_PER_MIN = 1.4;
const SLOT_HEIGHT = 30 * PX_PER_MIN;

const STATUS_COLORS: Record<string, string> = {
  PENDING: '#f59e0b',
  CONFIRMED: '#10b981',
  COMPLETED: '#6366f1',
  CANCELLED_BY_CUSTOMER: '#ef4444',
  CANCELLED_BY_BUSINESS: '#ef4444',
  NO_SHOW: '#9ca3af',
};

const STAFF_COLORS = [
  '#6C47FF', '#10b981', '#f59e0b', '#ef4444', '#3b82f6',
  '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#84cc16',
];

// ─── Types ────────────────────────────────────────────────────────────────────
interface WorkHour {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  color: string | null;
  isAvailable: boolean;
  workHours: WorkHour[];
  services: { id: string; name: string; durationMinutes: number; price: number }[];
}

interface Appointment {
  id: string;
  staffId: string;
  serviceId: string;
  startTime: string;
  endTime: string;
  status: string;
  isManual: boolean;
  walkInName: string | null;
  notes: string | null;
  totalPrice: number;
  customer?: { firstName: string; lastName: string } | null;
  service: { name: string; durationMinutes: number };
  staff: { firstName: string; lastName: string };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function timeToMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() - DAY_START_HOUR * 60;
}

function minutesToTop(minutes: number): number {
  return Math.max(0, minutes * PX_PER_MIN);
}

// Is a given minute offset within staff working hours for the selected day?
function isInWorkHours(absMin: number, workHours: WorkHour[], dayOfWeek: number): boolean {
  const wh = workHours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!wh || wh.isClosed) return false;
  const [oh, om] = wh.openTime.split(':').map(Number);
  const [ch, cm] = wh.closeTime.split(':').map(Number);
  return absMin >= oh * 60 + om && absMin < ch * 60 + cm;
}

// ─── Availability Toggle ──────────────────────────────────────────────────────
function AvailabilityBadge({
  staffId,
  businessId,
  isAvailable,
}: {
  staffId: string;
  businessId: string;
  isAvailable: boolean;
}) {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/availability`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-staff-all'] }),
  });

  return (
    <button
      type="button"
      title={isAvailable ? 'Müsait — tıkla kapatmak için' : 'Müsait değil — tıkla açmak için'}
      onClick={(e) => { e.stopPropagation(); mutation.mutate(); }}
      className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-medium transition ${
        isAvailable ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-400'
      }`}
    >
      {isAvailable ? <Wifi size={9} /> : <WifiOff size={9} />}
      {isAvailable ? 'Müsait' : 'Kapalı'}
    </button>
  );
}

// ─── Manual Appointment Modal ─────────────────────────────────────────────────
function ManualModal({
  businessId,
  staff,
  initialStaffId,
  initialDate,
  initialTime,
  onClose,
  onCreated,
}: {
  businessId: string;
  staff: StaffMember[];
  initialStaffId?: string;
  initialDate?: string;
  initialTime?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const qc = useQueryClient();
  const [staffId, setStaffId] = useState(initialStaffId ?? staff[0]?.id ?? '');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(initialDate ?? format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState(initialTime ?? '09:00');
  const [walkInName, setWalkInName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedStaff = staff.find((s) => s.id === staffId);

  const mutation = useMutation({
    mutationFn: async () => {
      await api.post(`/api/businesses/${businessId}/appointments/manual`, {
        staffId,
        serviceId,
        startTime: `${date}T${time}:00`,
        walkInName: walkInName || undefined,
        notes: notes || undefined,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['business-calendar'] });
      onCreated();
    },
    onError: (err: unknown) => {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Hata');
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">Manuel Randevu Ekle</h2>
          <button type="button" onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Personel</label>
            <select value={staffId} onChange={(e) => { setStaffId(e.target.value); setServiceId(''); }}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none">
              {staff.filter(s => s.isAvailable).map((s) => (
                <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Hizmet</label>
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none">
              <option value="">Hizmet seçin</option>
              {selectedStaff?.services.map((svc) => (
                <option key={svc.id} value={svc.id}>{svc.name} ({svc.durationMinutes} dk)</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tarih</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Saat</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} step="900"
                className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Müşteri adı <span className="text-slate-400 font-normal">(walk-in)</span>
            </label>
            <input type="text" value={walkInName} onChange={(e) => setWalkInName(e.target.value)}
              placeholder="Adı Soyadı"
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Not</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none resize-none" />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 rounded-lg border py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              İptal
            </button>
            <button type="button"
              disabled={!staffId || !serviceId || !date || !time || mutation.isPending}
              onClick={() => mutation.mutate()}
              className="flex-1 rounded-lg py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: '#6C47FF' }}>
              {mutation.isPending ? 'Ekleniyor...' : 'Randevu Ekle'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Appointment Detail Panel ─────────────────────────────────────────────────
function AppointmentDetailPanel({
  appt,
  staffColor,
  businessId,
  onClose,
  onUpdated,
}: {
  appt: Appointment;
  staffColor: string;
  businessId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const qc = useQueryClient();
  const start = new Date(appt.startTime);
  const end = new Date(appt.endTime);

  const customerName = appt.walkInName
    ? appt.walkInName
    : appt.customer
    ? `${appt.customer.firstName} ${appt.customer.lastName}`
    : '—';

  const statusMutation = useMutation({
    mutationFn: async (newStatus: string) => {
      await api.patch(`/api/businesses/${businessId}/appointments/${appt.id}/status`, { status: newStatus });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['business-calendar'] });
      onUpdated();
    },
  });

  const statusBadgeStyle: Record<string, string> = {
    PENDING: 'bg-amber-100 text-amber-700',
    CONFIRMED: 'bg-emerald-100 text-emerald-700',
    COMPLETED: 'bg-indigo-100 text-indigo-700',
    NO_SHOW: 'bg-slate-100 text-slate-500',
    CANCELLED_BY_CUSTOMER: 'bg-red-100 text-red-600',
    CANCELLED_BY_BUSINESS: 'bg-red-100 text-red-600',
  };

  const statusLabel: Record<string, string> = {
    PENDING: 'Bekliyor',
    CONFIRMED: 'Onaylı',
    COMPLETED: 'Tamamlandı',
    NO_SHOW: 'Gelmedi',
    CANCELLED_BY_CUSTOMER: 'İptal (Müşteri)',
    CANCELLED_BY_BUSINESS: 'İptal (İşletme)',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Color bar */}
        <div className="h-1.5 w-full" style={{ backgroundColor: staffColor }} />

        <div className="p-5">
          {/* Header */}
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-800">{customerName}</h3>
              <p className="text-sm text-slate-500 mt-0.5">{appt.service.name}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${statusBadgeStyle[appt.status] ?? 'bg-slate-100 text-slate-500'}`}>
                {statusLabel[appt.status] ?? appt.status}
              </span>
              <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 transition">
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Info rows */}
          <div className="space-y-2 mb-5">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span className="text-slate-400">🕐</span>
              <span>{format(start, 'HH:mm')} – {format(end, 'HH:mm')}</span>
              <span className="text-slate-400">·</span>
              <span>{appt.service.durationMinutes} dk</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span className="text-slate-400">👤</span>
              <span>{appt.staff.firstName} {appt.staff.lastName}</span>
              {appt.isManual && (
                <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full font-medium">Manuel</span>
              )}
            </div>
            {appt.notes && (
              <div className="flex items-start gap-2 text-sm text-slate-600">
                <span className="text-slate-400 mt-0.5">📝</span>
                <span className="text-slate-500 italic">{appt.notes}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span className="text-slate-400">💰</span>
              <span>₺{appt.totalPrice}</span>
            </div>
          </div>

          {/* Action buttons */}
          {!['COMPLETED', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS'].includes(appt.status) && (
            <div className="flex gap-2">
              {appt.status === 'PENDING' && (
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() => statusMutation.mutate('CONFIRMED')}
                  className="flex-1 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 transition"
                >
                  {statusMutation.isPending ? '...' : '✓ Onayla'}
                </button>
              )}
              {appt.status === 'CONFIRMED' && (
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() => statusMutation.mutate('COMPLETED')}
                  className="flex-1 py-2 rounded-lg text-sm font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:opacity-60 transition"
                >
                  {statusMutation.isPending ? '...' : '✓ Tamamlandı'}
                </button>
              )}
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate('CANCELLED_BY_BUSINESS')}
                className="flex-1 py-2 rounded-lg text-sm font-semibold text-red-600 border border-red-200 hover:bg-red-50 disabled:opacity-60 transition"
              >
                İptal Et
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Appointment Card ─────────────────────────────────────────────────────────
function AppointmentCard({ appt, staffColor, onSelect }: { appt: Appointment; staffColor: string; onSelect?: (appt: Appointment) => void }) {
  const start = new Date(appt.startTime);
  const end = new Date(appt.endTime);
  const topMin = timeToMinutes(start);
  const durMin = (end.getTime() - start.getTime()) / 60000;
  const top = minutesToTop(topMin);
  const height = Math.max(durMin * PX_PER_MIN, 28);

  const customerName = appt.walkInName
    ? appt.walkInName
    : appt.customer
    ? `${appt.customer.firstName} ${appt.customer.lastName}`
    : '—';

  return (
    <div
      title={`${customerName}\n${appt.service.name}\n${format(start, 'HH:mm')} – ${format(end, 'HH:mm')}`}
      className="absolute left-0.5 right-0.5 rounded-md overflow-hidden cursor-pointer hover:brightness-110 transition select-none"
      style={{
        top,
        height,
        backgroundColor: staffColor + 'dd',
        borderLeft: `3px solid ${STATUS_COLORS[appt.status] ?? staffColor}`,
      }}
      onClick={(e) => { e.stopPropagation(); onSelect?.(appt); }}
    >
      <div className="px-1.5 py-0.5">
        <p className="text-[10px] font-semibold text-white leading-tight truncate">{customerName}</p>
        {height > 36 && <p className="text-[9px] text-white/80 leading-tight truncate">{appt.service.name}</p>}
        {height > 50 && <p className="text-[9px] text-white/70">{format(start, 'HH:mm')}–{format(end, 'HH:mm')}</p>}
        {appt.isManual && height > 60 && <p className="text-[8px] text-white/60">✏ Manuel</p>}
      </div>
    </div>
  );
}

// ─── Staff Column ─────────────────────────────────────────────────────────────
function StaffColumn({
  date,
  staffMember,
  appointments,
  color,
  onSlotClick,
  onApptSelect,
}: {
  date: Date;
  staffMember: StaffMember;
  appointments: Appointment[];
  color: string;
  onSlotClick: (staffId: string, date: string, time: string) => void;
  onApptSelect?: (appt: Appointment) => void;
}) {
  const dayOfWeek = date.getDay(); // 0=Sun
  const totalPx = TOTAL_MINUTES * PX_PER_MIN;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!staffMember.isAvailable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const clickMin = Math.floor(relY / PX_PER_MIN / 30) * 30;
    const absMin = DAY_START_HOUR * 60 + clickMin;
    const h = Math.floor(absMin / 60);
    const m = absMin % 60;
    onSlotClick(staffMember.id, format(date, 'yyyy-MM-dd'), `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  };

  return (
    <div
      className={`relative flex-1 border-l border-slate-100 min-w-[110px] ${staffMember.isAvailable ? 'cursor-pointer' : 'cursor-default'}`}
      style={{ height: totalPx }}
      onClick={handleClick}
    >
      {/* 30-min slot lines + unavailable hatching */}
      {Array.from({ length: TOTAL_MINUTES / 30 }, (_, i) => {
        const absMin = DAY_START_HOUR * 60 + i * 30;
        const available = staffMember.workHours.length > 0
          ? isInWorkHours(absMin, staffMember.workHours, dayOfWeek)
          : staffMember.isAvailable; // fallback if no hours set
        return (
          <div
            key={i}
            className={`absolute left-0 right-0 border-t border-slate-100 ${!available ? 'bg-slate-50' : ''}`}
            style={{
              top: minutesToTop(i * 30),
              height: SLOT_HEIGHT,
              backgroundImage: !available
                ? 'repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(0,0,0,0.03) 4px, rgba(0,0,0,0.03) 8px)'
                : undefined,
            }}
          />
        );
      })}

      {/* Appointments */}
      {appointments.map((a) => (
        <AppointmentCard key={a.id} appt={a} staffColor={color} onSelect={onApptSelect} />
      ))}
    </div>
  );
}

// ─── Main Calendar Page ───────────────────────────────────────────────────────
export default function CalendarPage() {
  const { businessId, isLoading: userLoading } = useCurrentUser();
  const today = useMemo(() => new Date(), []);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today, { weekStartsOn: 1 }));
  const [selectedDay, setSelectedDay] = useState<Date>(today);
  const [showManual, setShowManual] = useState(false);
  const [modalState, setModalState] = useState<{ staffId?: string; date?: string; time?: string }>({});
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);

  // ── Current time indicator ──────────────────────────────────────────────────
  const [nowMinutes, setNowMinutes] = useState<number>(-1);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const calcNow = () => {
      const now = new Date();
      setNowMinutes(timeToMinutes(now));
    };
    calcNow();
    const id = setInterval(calcNow, 60_000);
    return () => clearInterval(id);
  }, []);

  // ── Auto-scroll to current time ─────────────────────────────────────────────
  const scrollToNow = useCallback(() => {
    if (!gridRef.current) return;
    const now = new Date();
    const mins = timeToMinutes(now);
    if (mins < 0 || mins > TOTAL_MINUTES) return;
    gridRef.current.scrollTop = Math.max(0, minutesToTop(mins) - 160);
  }, []);

  useEffect(() => {
    if (!isSameDay(selectedDay, today)) return;
    const t = setTimeout(scrollToNow, 100);
    return () => clearTimeout(t);
  }, [selectedDay, today, scrollToNow]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const dateFrom = format(weekStart, 'yyyy-MM-dd');
  const dateTo = format(addDays(weekStart, 6), 'yyyy-MM-dd');

  const { data: staffData } = useQuery({
    queryKey: ['business-staff-all', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<StaffMember[]>>(
        `/api/businesses/${businessId}/staff/manage`,
      );
      return res.data;
    },
    enabled: !!businessId,
  });

  const { data: calData, isLoading: calLoading } = useQuery({
    queryKey: ['business-calendar', businessId, dateFrom, dateTo],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{ items: Appointment[] }>>(
        `/api/businesses/${businessId}/appointments?dateFrom=${dateFrom}&dateTo=${dateTo}&limit=500`,
      );
      return res.data;
    },
    enabled: !!businessId,
  });

  // STAFF sees only themselves (backend already enforces this too)
  const staffList: StaffMember[] = useMemo(() => {
    const all = staffData ?? [];
    return all; // Backend already filters for STAFF role
  }, [staffData]);

  const appointments: Appointment[] = calData?.items ?? [];

  const staffColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    staffList.forEach((s, i) => {
      map[s.id] = s.color ?? STAFF_COLORS[i % STAFF_COLORS.length];
    });
    return map;
  }, [staffList]);

  function getAppts(day: Date, staffId: string): Appointment[] {
    return appointments.filter(
      (a) => isSameDay(new Date(a.startTime), day) && a.staffId === staffId,
    );
  }

  const totalPx = TOTAL_MINUTES * PX_PER_MIN;

  if (userLoading) {
    return <div className="flex items-center justify-center h-full"><p className="text-slate-400">Yükleniyor...</p></div>;
  }
  if (!businessId) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-2">
        <p className="text-slate-500">İşletme bilgisi bulunamadı.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-32px)] overflow-hidden -m-4 md:-m-8">
      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b bg-white shrink-0 gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setWeekStart((d) => addDays(d, -7))}
            className="rounded-lg p-1.5 hover:bg-slate-100 text-slate-500">
            <ChevronLeft size={17} />
          </button>
          <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">
            {format(weekStart, 'd MMM', { locale: tr })} – {format(addDays(weekStart, 6), 'd MMM yyyy', { locale: tr })}
          </span>
          <button type="button" onClick={() => setWeekStart((d) => addDays(d, 7))}
            className="rounded-lg p-1.5 hover:bg-slate-100 text-slate-500">
            <ChevronRight size={17} />
          </button>
          <button type="button"
            onClick={() => {
              setWeekStart(startOfWeek(today, { weekStartsOn: 1 }));
              setSelectedDay(today);
              setTimeout(scrollToNow, 150);
            }}
            className="rounded-lg border px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
            Bugün
          </button>
          <button type="button"
            onClick={() => {
              setWeekStart(startOfWeek(today, { weekStartsOn: 1 }));
              setSelectedDay(today);
              setTimeout(scrollToNow, 150);
            }}
            className="flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-500 hover:bg-red-50 transition">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse inline-block" />
            Şimdi
          </button>
        </div>
        <button type="button"
          onClick={() => { setModalState({}); setShowManual(true); }}
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white shrink-0"
          style={{ backgroundColor: '#6C47FF' }}>
          <Plus size={15} />
          Randevu Ekle
        </button>
      </div>

      {/* ── Day tabs ── */}
      <div className="flex shrink-0 border-b bg-white">
        <div className="w-14 shrink-0" />
        {days.map((day) => {
          const isToday = isSameDay(day, today);
          const isSelected = isSameDay(day, selectedDay);
          return (
            <button key={day.toISOString()} type="button" onClick={() => setSelectedDay(day)}
              className={`flex-1 py-1.5 text-center border-b-2 transition min-w-0 ${isSelected ? 'border-primary' : 'border-transparent'}`}>
              <p className={`text-[10px] uppercase tracking-wide ${isToday ? 'font-bold text-primary' : 'text-slate-400'}`}>
                {format(day, 'EEE', { locale: tr })}
              </p>
              <p className={`text-sm font-bold leading-tight ${isToday ? 'text-white bg-primary rounded-full w-6 h-6 flex items-center justify-center mx-auto' : isSelected ? 'text-slate-800' : 'text-slate-500'}`}>
                {format(day, 'd')}
              </p>
            </button>
          );
        })}
      </div>

      {/* ── Staff header ── */}
      <div className="flex shrink-0 border-b bg-white overflow-x-auto">
        <div className="w-14 shrink-0" />
        {staffList.map((s, i) => (
          <div key={s.id} className="flex-1 min-w-[110px] flex flex-col items-center gap-1 px-2 py-2 border-l border-slate-100">
            <div className="flex items-center gap-1.5">
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0"
                style={{ backgroundColor: staffColorMap[s.id] ?? STAFF_COLORS[i % STAFF_COLORS.length] }}>
                {s.firstName[0]}{s.lastName[0]}
              </div>
              <span className="text-[11px] font-medium text-slate-700 truncate">{s.firstName} {s.lastName}</span>
            </div>
            {businessId && (
              <AvailabilityBadge staffId={s.id} businessId={businessId} isAvailable={s.isAvailable} />
            )}
          </div>
        ))}
        {staffList.length === 0 && (
          <div className="flex-1 px-3 py-2 text-xs text-slate-400">Personel yok</div>
        )}
      </div>

      {/* ── Grid ── */}
      <div className="flex-1 overflow-auto" ref={gridRef}>
        {calLoading ? (
          <div className="flex items-center justify-center h-40">
            <p className="text-slate-400 text-sm">Yükleniyor...</p>
          </div>
        ) : (
          <div className="flex relative" style={{ height: totalPx, minHeight: totalPx }}>
            {/* Time gutter */}
            <div className="w-14 shrink-0 relative border-r border-slate-100 bg-white z-10">
              {Array.from({ length: (DAY_END_HOUR - DAY_START_HOUR) * 2 }, (_, i) => {
                const absMin = i * 30;
                const h = Math.floor((DAY_START_HOUR * 60 + absMin) / 60);
                const m = (DAY_START_HOUR * 60 + absMin) % 60;
                const isHour = m === 0;
                return (
                  <div key={i} className="absolute right-2 text-[10px] leading-none select-none"
                    style={{ top: minutesToTop(absMin) - 6, color: isHour ? '#64748b' : '#cbd5e1', fontWeight: isHour ? 600 : 400 }}>
                    {isHour ? `${String(h).padStart(2, '0')}:00` : '·'}
                  </div>
                );
              })}
            </div>

            {/* Staff columns */}
            {staffList.map((s, i) => (
              <StaffColumn
                key={s.id}
                date={selectedDay}
                staffMember={s}
                appointments={getAppts(selectedDay, s.id)}
                color={staffColorMap[s.id] ?? STAFF_COLORS[i % STAFF_COLORS.length]}
                onSlotClick={(staffId, date, time) => {
                  setModalState({ staffId, date, time });
                  setShowManual(true);
                }}
                onApptSelect={(appt) => setSelectedAppt(appt)}
              />
            ))}

            {/* ── Now indicator (red line) ── */}
            {isSameDay(selectedDay, today) && nowMinutes >= 0 && nowMinutes <= TOTAL_MINUTES && (
              <div
                className="absolute left-0 right-0 z-20 pointer-events-none"
                style={{ top: minutesToTop(nowMinutes) }}
              >
                <div className="flex items-center">
                  {/* Time label in gutter */}
                  <div className="w-14 shrink-0 flex justify-end pr-1.5">
                    <span className="text-[9px] font-bold text-red-500 leading-none bg-white px-0.5 rounded">
                      {format(new Date(), 'HH:mm')}
                    </span>
                  </div>
                  {/* Red dot */}
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0 -ml-1.5 shadow-sm" />
                  {/* Red line */}
                  <div className="flex-1 h-[1.5px] bg-red-500 opacity-75" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Status legend ── */}
      <div className="shrink-0 flex items-center gap-3 px-4 py-1.5 border-t bg-white text-[10px] text-slate-400 overflow-x-auto">
        {Object.entries(STATUS_COLORS).filter(([s]) => !s.startsWith('CANCELLED_BY_BUSINESS')).map(([status, color]) => (
          <span key={status} className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: color }} />
            {status === 'PENDING' ? 'Bekliyor' : status === 'CONFIRMED' ? 'Onaylı' : status === 'COMPLETED' ? 'Tamamlandı' : status === 'NO_SHOW' ? 'Gelmedi' : 'İptal'}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1"><span className="w-3 h-2 inline-block" style={{backgroundImage:'repeating-linear-gradient(45deg,transparent,transparent 2px,rgba(0,0,0,0.08) 2px,rgba(0,0,0,0.08) 4px)'}} /> Kapalı saat</span>
      </div>

      {showManual && businessId ? (
        <ManualModal
          businessId={businessId}
          staff={staffList}
          initialStaffId={modalState.staffId}
          initialDate={modalState.date}
          initialTime={modalState.time}
          onClose={() => setShowManual(false)}
          onCreated={() => setShowManual(false)}
        />
      ) : null}

      {selectedAppt && businessId ? (
        <AppointmentDetailPanel
          appt={selectedAppt}
          staffColor={staffColorMap[selectedAppt.staffId] ?? '#6C47FF'}
          businessId={businessId}
          onClose={() => setSelectedAppt(null)}
          onUpdated={() => setSelectedAppt(null)}
        />
      ) : null}
    </div>
  );
}
