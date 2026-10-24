'use client';
import { useMemo, useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Umbrella,
  X,
} from '@/components/icons';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  endOfWeek,
  subMonths,
} from 'date-fns';
import { tr } from 'date-fns/locale';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { DateField } from '@/components/ui/DateField';
import { apiMessage, formatPrice, cn } from '@/lib/utils';
import {
  combineIstanbulDateTime,
  formatIstanbulDate,
  formatIstanbulTime,
  formatLocalDate,
  getIstanbulHour,
  getIstanbulMinutes,
} from '@/lib/local-date';
import { WeekView, MonthView } from './CalendarViews';
import { appointmentDurationMinutes, appointmentServiceNames, appointmentServices } from '@/lib/appointment-display';

interface CalendarAppointment {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
  totalPrice: number;
  isManual?: boolean;
  walkInName?: string | null;
  customer?: { id?: string; firstName: string; lastName: string } | null;
  service?: { id?: string; name: string; durationMinutes?: number };
  services?: Array<{ id?: string; name: string; durationMinutes?: number; price?: number }>;
  totalDurationMinutes?: number;
  staff?: { id: string; firstName: string; lastName: string };
}

type StatusKey = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED_BY_CUSTOMER' | 'CANCELLED_BY_BUSINESS';

const STATUS_LABEL: Record<StatusKey, {
  label: string;
  v: 'primary' | 'success' | 'danger' | 'warning' | 'neutral'
}> = {
  PENDING:                { label: 'Bekliyor',         v: 'warning' },
  CONFIRMED:              { label: 'Onaylı',           v: 'success' },
  COMPLETED:              { label: 'Tamamlandı',       v: 'neutral' },
  NO_SHOW:                { label: 'Gelinmedi',        v: 'danger'  },
  CANCELLED_BY_CUSTOMER:  { label: 'İptal (Müşteri)',  v: 'danger'  },
  CANCELLED_BY_BUSINESS:  { label: 'İptal (İşletme)',  v: 'danger'  },
};

function apptCustomerName(a: CalendarAppointment): string {
  if (a.customer) return `${a.customer.firstName} ${a.customer.lastName}`.trim();
  if (a.walkInName) return a.walkInName;
  return 'Kapıdan Müşteri';
}

const CANCELLED_STATUSES = ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS', 'CANCELLED'];

interface ManualForm {
  // Mobildeki tek akıllı arama modeli:
  walkInName: string;     // yazılan isim (kapıdan) VEYA seçilen hesapsız müşterinin adı
  customerId: string;     // seçilen müşterinin BAĞLI User id'si (uygulama hesabı varsa), yoksa ''
  manualCustomerId: string;
  customerLabel: string;  // seçilen müşterinin görünen adı ('' = seçim yok → arama kutusu göster)
  serviceId: string;
  serviceIds: string[];
  staffId: string;
  date: string;
  time: string;
  notes: string;
  durationMinutes: string;
}

const EMPTY_FORM: ManualForm = {
  walkInName: '',
  customerId: '',
  manualCustomerId: '',
  customerLabel: '',
  serviceId: '',
  serviceIds: [],
  staffId: '',
  date: '',
  time: '09:00',
  notes: '',
  durationMinutes: '30',
};

interface RescheduleForm {
  date: string;
  time: string;
  staffId: string;
}

const EMPTY_RESCHEDULE: RescheduleForm = { date: '', time: '09:00', staffId: '' };

// Saat aralığı 07:00 - 22:00 (16 saat)
const HOURS = Array.from({ length: 16 }, (_, i) => i + 7);

// ──────────────────────────────────────────────────────────────────────────────
// FILTER STATE
// ──────────────────────────────────────────────────────────────────────────────
type PaymentFilter = 'PAID' | 'UNPAID';
type StatusFilter = 'CONFIRMED' | 'PENDING' | 'NO_SHOW' | 'COMPLETED' | 'CANCELLED';

interface FilterState {
  payments: Set<PaymentFilter>;
  statuses: Set<StatusFilter>;
  staffIds: Set<string>;
}

const EMPTY_FILTER: FilterState = {
  payments: new Set(),
  statuses: new Set(),
  staffIds: new Set(),
};

function cloneFilter(f: FilterState): FilterState {
  return {
    payments: new Set(f.payments),
    statuses: new Set(f.statuses),
    staffIds: new Set(f.staffIds),
  };
}

function isFilterEmpty(f: FilterState): boolean {
  return f.payments.size === 0 && f.statuses.size === 0 && f.staffIds.size === 0;
}

/** Bir randevu mevcut filtreyle eşleşiyor mu? Boşsa hepsi eşleşir. */
function matchesFilter(a: CalendarAppointment, f: FilterState): boolean {
  if (isFilterEmpty(f)) return true;

  // Status filter — birden çok seçilebilir
  if (f.statuses.size > 0) {
    const s = a.status as string;
    const cancelled = CANCELLED_STATUSES.includes(s);
    const matchStatus =
      (f.statuses.has('CONFIRMED') && s === 'CONFIRMED') ||
      (f.statuses.has('PENDING') && s === 'PENDING') ||
      (f.statuses.has('NO_SHOW') && s === 'NO_SHOW') ||
      (f.statuses.has('COMPLETED') && s === 'COMPLETED') ||
      (f.statuses.has('CANCELLED') && cancelled);
    if (!matchStatus) return false;
  }

  // Staff filter
  if (f.staffIds.size > 0) {
    if (!a.staff?.id || !f.staffIds.has(a.staff.id)) return false;
  }

  // TODO: payment status — backend tarafı bağlanınca aktifleştirilecek
  // Şimdilik kullanılan: COMPLETED + isManual = PAID (kabaca)
  if (f.payments.size > 0) {
    const isPaid = a.status === 'COMPLETED';
    if (f.payments.has('PAID') && !isPaid) return false;
    if (f.payments.has('UNPAID') && isPaid) return false;
  }

  return true;
}

// ──────────────────────────────────────────────────────────────────────────────

export default function CalendarPage() {
  const router = useRouter();
  const { data: business, staffId: myStaffId, isOwner } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();

  // Kapsam ayrimi: dar anahtar sorulur, genis anahtar takvimi/aksiyonlari acar.
  const canViewAll = isOwner || can(PERMISSIONS.APPOINTMENTS_VIEW_ALL);
  const canCreate = can(PERMISSIONS.APPOINTMENTS_CREATE_OWN);
  const canCreateForOthers = can(PERMISSIONS.APPOINTMENTS_CREATE_ALL);
  const canManage = can(PERMISSIONS.APPOINTMENTS_MANAGE_OWN);
  const canTransfer = can(PERMISSIONS.APPOINTMENTS_TRANSFER);
  const canCheckout = can(PERMISSIONS.CHECKOUTS_CREATE);

  const [date, setDate] = useState(() => new Date());
  const [calView, setCalView] = useState<'day' | 'week' | 'month'>('day');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ManualForm>(EMPTY_FORM);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Detay modal
  const [detailAppt, setDetailAppt] = useState<CalendarAppointment | null>(null);
  const [acting, setActing] = useState(false);

  // Erteleme modal
  const [rescheduleAppt, setRescheduleAppt] = useState<CalendarAppointment | null>(null);
  const [rescheduleForm, setRescheduleForm] = useState<RescheduleForm>(EMPTY_RESCHEDULE);
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduleConflict, setRescheduleConflict] = useState('');
  const [rescheduling, setRescheduling] = useState(false);

  // Yan panel filtre + mini takvim state
  const [monthCursor, setMonthCursor] = useState<Date>(() => startOfMonth(new Date()));
  const [filterState, setFilterState] = useState<FilterState>(EMPTY_FILTER);
  const [appliedFilter, setAppliedFilter] = useState<FilterState>(EMPTY_FILTER);
  const [highlightOpen, setHighlightOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'personel' | 'liste'>('personel');
  // Mobildeki gibi tek personel odağı: 'ALL' = herkes, aksi halde sadece seçilen personel görünür.
  // canViewAll yetkisi yoksa personel daima kendi kaydına kilitlidir.
  const [staffView, setStaffView] = useState<string | 'ALL'>('ALL');
  const effectiveStaffView = canViewAll ? staffView : (myStaffId ?? 'ALL');

  useEffect(() => {
    if (!canViewAll && myStaffId) {
      setStaffView(myStaffId);
    }
  }, [canViewAll, myStaffId]);

  const dateStr = useMemo(() => formatLocalDate(date), [date]);
  const weekStart = useMemo(() => startOfWeek(date, { weekStartsOn: 1 }), [date]);
  const rangeFrom = useMemo(() => {
    if (calView === 'week') return startOfWeek(date, { weekStartsOn: 1 });
    if (calView === 'month') return new Date(date.getFullYear(), date.getMonth(), 1);
    return date;
  }, [calView, date]);
  const rangeTo = useMemo(() => {
    if (calView === 'week') { const e = startOfWeek(date, { weekStartsOn: 1 }); e.setDate(e.getDate() + 6); return e; }
    if (calView === 'month') return new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return date;
  }, [calView, date]);

  // ── Ana veri ───────────────────────────────────────────────────────────────
  const { data, isLoading } = useQuery({
    queryKey: ['calendar', business?.id, dateStr],
    queryFn: () =>
      api
        .get<{ data: CalendarAppointment[] | { items: CalendarAppointment[] } }>(
          `/api/businesses/${business!.id}/appointments`,
          { params: { date: dateStr } },
        )
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as CalendarAppointment[];
        }),
    enabled: !!business,
  });

  // Hafta/Ay görünümü için tarih aralığı sorgusu
  const { data: rangeData } = useQuery({
    queryKey: [
      'calendar-range',
      business?.id,
      calView,
      formatLocalDate(rangeFrom),
      formatLocalDate(rangeTo),
    ],
    queryFn: () =>
      api
        .get(`/api/businesses/${business!.id}/appointments`, {
          params: {
            dateFrom: formatLocalDate(rangeFrom),
            dateTo: formatLocalDate(rangeTo),
          },
        })
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as CalendarAppointment[];
        }),
    enabled: !!business && calView !== 'day',
  });

  // Manual modal verileri
  const { data: services } = useQuery({
    queryKey: ['business-services-list', business?.id],
    queryFn: () =>
      api.get(`/api/businesses/${business!.id}/services`).then((r) => {
        const d = unwrap(r) as any;
        return (Array.isArray(d) ? d : d?.items ?? []) as any[];
      }),
    enabled: !!business && modalOpen,
  });

  // Personel listesi — hem manual modal hem filtre için her zaman çek
  const { data: staffList } = useQuery({
    queryKey: ['business-staff-panel', business?.id],
    queryFn: () =>
      api.get(`/api/businesses/${business!.id}/staff`).then((r) => {
        const d = unwrap(r) as any;
        return (Array.isArray(d) ? d : d?.items ?? []) as any[];
      }),
    enabled: !!business,
  });

  // Günün izinleri (uç owner/admin'e açık; staff'ta 403 -> sessizce boş) — gün başlığı şeridi
  const { data: timeOff } = useQuery({
    queryKey: ['business-timeoff', business?.id, dateStr],
    queryFn: () =>
      api
        .get(`/api/businesses/${business!.id}/time-off`, { params: { from: dateStr, to: dateStr } })
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as Array<{
            staffId: string | null;
            startDate: string;
            endDate: string;
            staff?: { firstName: string; lastName: string } | null;
          }>;
        }),
    enabled: !!business,
    retry: false,
  });

  // Bu güne denk gelen izinler → izinli personel seti (staffId null = işletme kapalı)
  const { offStaff, businessClosed } = useMemo(() => {
    const set = new Set<string>();
    let closed = false;
    for (const t of timeOff ?? []) {
      const s = (t.startDate ?? '').slice(0, 10);
      const e = (t.endDate ?? '').slice(0, 10);
      if (s && e && s <= dateStr && dateStr <= e) {
        if (t.staffId) set.add(t.staffId);
        else closed = true;
      }
    }
    return { offStaff: set, businessClosed: closed };
  }, [timeOff, dateStr]);

  // Müşteri araması — mobildeki gibi SUNUCU TARAFLI (isim/telefon). Arama boşsa ilk 30.
  // NOT: API `{ total, customers: [...] }` döndürür; eski kod yanlışlıkla `.items` okuyordu
  // (bu yüzden liste hep boş görünüyordu) → `.customers` olarak düzeltildi.
  const { data: customers } = useQuery({
    queryKey: ['biz-customers-search', business?.id, customerSearch],
    queryFn: () =>
      api
        .get(
          `/api/businesses/${business!.id}/customers${
            customerSearch.trim() ? `?search=${encodeURIComponent(customerSearch.trim())}` : '?limit=30'
          }`,
        )
        .then((r) => {
          const d = unwrap(r) as any;
          return (d?.customers ?? (Array.isArray(d) ? d : [])) as any[];
        }),
    enabled: !!business && modalOpen && showCustomerDropdown,
  });

  // canViewAll yetkisi yoksa dükkandaki diğer personeller takvime ASLA çizilmez
  const allowedStaffList = useMemo(() => {
    const list = staffList ?? [];
    if (canViewAll) return list;
    if (!myStaffId) return [];
    return list.filter((s: any) => s.id === myStaffId);
  }, [staffList, canViewAll, myStaffId]);

  // ── Personel odağı (mobil mantığı): seçilen personel dışındakileri GİZLE ──────
  const staffScopedData = useMemo(
    () => (effectiveStaffView === 'ALL' ? (data ?? []) : (data ?? []).filter((a: any) => a.staff?.id === effectiveStaffView)),
    [data, effectiveStaffView],
  );
  const staffScopedRange = useMemo(
    () => (effectiveStaffView === 'ALL' ? (rangeData ?? []) : (rangeData ?? []).filter((a: any) => a.staff?.id === effectiveStaffView)),
    [rangeData, effectiveStaffView],
  );
  const visibleStaffCols = useMemo(
    () => (effectiveStaffView === 'ALL' ? allowedStaffList : allowedStaffList.filter((s: any) => s.id === effectiveStaffView)),
    [allowedStaffList, effectiveStaffView],
  );

  // ── Müşteri seçimi (mobil mantığı) ───────────────────────────────────────────
  // Bağlı hesabı varsa customerId (User) geçer; yoksa isimle (walk-in) randevu.
  const selectCustomer = (c: any) => {
    const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
    setForm((prev) => ({
      ...prev,
      customerId: c.linkedUser?.id ?? '',
      manualCustomerId: c.id,
      walkInName: c.linkedUser?.id ? '' : name,
      customerLabel: name,
    }));
    setShowCustomerDropdown(false);
    setCustomerSearch('');
  };
  const clearCustomer = () => {
    setForm((prev) => ({ ...prev, customerId: '', manualCustomerId: '', walkInName: '', customerLabel: '' }));
    setCustomerSearch('');
    setShowCustomerDropdown(false);
  };

  const openModal = useCallback((prefillTime?: string) => {
    setForm({ ...EMPTY_FORM, date: formatLocalDate(date), time: prefillTime ?? '09:00' });
    setCustomerSearch('');
    setShowCustomerDropdown(false);
    setFormError('');
    setModalOpen(true);
  }, [date]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setFormError('');
  }, []);

  // Personel ızgarasında boş slota tıklama → personel + saat ön-dolu manuel ekleme.
  // Randevu ekleme yetkisi yoksa boş slot tıklaması hiçbir şey açmaz.
  const openSlot = useCallback((staffId: string, time: string) => {
    if (!canCreate) return;
    setForm({ ...EMPTY_FORM, staffId, date: formatLocalDate(date), time });
    setCustomerSearch('');
    setShowCustomerDropdown(false);
    setFormError('');
    setModalOpen(true);
  }, [date, canCreate]);

  const set = (key: keyof ManualForm, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const openReschedule = useCallback((appointment: CalendarAppointment) => {
    setRescheduleForm({
      date: formatLocalDate(new Date(appointment.startTime)),
      time: formatIstanbulTime(appointment.startTime),
      staffId: appointment.staff?.id ?? '',
    });
    setRescheduleError('');
    setRescheduleConflict('');
    setRescheduleAppt(appointment);
    setDetailAppt(null);
  }, []);

  const closeReschedule = useCallback(() => {
    setRescheduleAppt(null);
    setRescheduleError('');
    setRescheduleConflict('');
  }, []);

  // Saat/personel değişince önceki çakışma uyarısı geçersizdir; "Yine de ertele"
  // butonu artık geçerli olmayan bir slot için açık kalmamalı.
  const setReschedule = (key: keyof RescheduleForm, value: string) => {
    setRescheduleForm((prev) => ({ ...prev, [key]: value }));
    setRescheduleConflict('');
    setRescheduleError('');
  };

  const submitReschedule = async (allowOverlap: boolean) => {
    if (!business || !rescheduleAppt) return;
    if (!rescheduleForm.date || !rescheduleForm.time) {
      setRescheduleError('Tarih ve saat zorunludur.');
      return;
    }
    setRescheduleError('');
    setRescheduling(true);
    try {
      await api.put(`/api/appointments/${rescheduleAppt.id}/reschedule`, {
        startTime: combineIstanbulDateTime(rescheduleForm.date, rescheduleForm.time),
        staffId: rescheduleForm.staffId || undefined,
        ...(allowOverlap ? { allowOverlap: true } : {}),
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['calendar', business.id] }),
        qc.invalidateQueries({ queryKey: ['calendar-range', business.id] }),
      ]);
      closeReschedule();
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } }).response?.status;
      if (status === 409) {
        setRescheduleConflict(apiMessage(error, 'Seçilen saatte çakışma var.'));
      } else {
        setRescheduleConflict('');
        setRescheduleError(apiMessage(error, 'Randevu ertelenemedi.'));
      }
    } finally {
      setRescheduling(false);
    }
  };

  // Çoklu hizmet: süreyi (toplam) otomatik doldur, birincil hizmeti ilk seçilen yap.
  const toggleService = (id: string) =>
    setForm((prev) => {
      const has = prev.serviceIds.includes(id);
      const next = has ? prev.serviceIds.filter((x) => x !== id) : [...prev.serviceIds, id];
      const sumDur = next.reduce((sum, sid) => {
        const s = (services ?? []).find((x: any) => x.id === sid);
        return sum + (s?.durationMinutes ?? 0);
      }, 0);
      return {
        ...prev,
        serviceIds: next,
        serviceId: next[0] ?? '',
        durationMinutes: sumDur ? String(sumDur) : prev.durationMinutes,
      };
    });

  const handleSubmit = async () => {
    if (!business) return;
    setFormError('');

    if (!form.serviceIds.length || !form.staffId) {
      setFormError('Hizmet ve personel seçimi zorunludur.');
      return;
    }
    // Müşteri: ya listeden seçilmiş ya da bir isim yazılmış olmalı.
    if (!form.customerId && !form.customerLabel && !form.walkInName.trim()) {
      setFormError('Müşteri seçin veya bir isim yazın.');
      return;
    }

    const startTime = combineIstanbulDateTime(form.date, form.time);

    try {
      setSubmitting(true);
      await api.post(`/api/businesses/${business.id}/appointments/manual`, {
        staffId: form.staffId,
        serviceId: form.serviceId,
        serviceIds: form.serviceIds,
        startTime,
        // Bağlı uygulama hesabı varsa customerId gönderilir (müşterinin uygulamasında da görünür);
        // yoksa yazılan/seçilen isimle (kapıdan) randevu açılır.
        customerId: form.customerId || undefined,
        manualCustomerId: form.manualCustomerId || undefined,
        walkInName: form.customerId ? undefined : (form.walkInName.trim() || undefined),
        notes: form.notes.trim() || undefined,
        durationMinutes: Number(form.durationMinutes) || undefined,
        allowOverlap: true,
      });
      await qc.invalidateQueries({ queryKey: ['calendar', business.id] });
      closeModal();
    } catch (e: any) {
      setFormError(e?.response?.data?.message ?? 'Randevu oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  // Görünüme göre ileri/geri: gün=1, hafta=7, ay=1 ay
  const navShift = (dir: number) => {
    if (calView === 'week') setDate((d) => addDays(d, dir * 7));
    else if (calView === 'month')
      setDate((d) => {
        const n = new Date(d);
        n.setMonth(n.getMonth() + dir);
        return n;
      });
    else setDate((d) => addDays(d, dir));
  };

  // Mini takvim günleri
  const calendarGrid = useMemo(() => {
    const start = startOfWeek(startOfMonth(monthCursor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(monthCursor), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [monthCursor]);

  // Çalışma saatleri (varsa) — diagonal stripes için
  const todayWorking = useMemo(() => {
    const wh = (business as any)?.workingHours as
      | { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean }[]
      | undefined;
    if (!wh) return null;
    const dow = date.getDay(); // 0=Pazar, 6=Cumartesi (Prisma da aynı format)
    const today = wh.find((h) => h.dayOfWeek === dow);
    if (!today || today.isClosed) return null;
    const open = parseInt(today.openTime.split(':')[0], 10);
    const close = parseInt(today.closeTime.split(':')[0], 10);
    return { open, close };
  }, [business, date]);

  const isHourInWorkingTime = (h: number): boolean => {
    if (!todayWorking) return true;
    return h >= todayWorking.open && h < todayWorking.close;
  };

  // Filtre işlemleri
  const toggleStatus = (s: StatusFilter) =>
    setFilterState((f) => {
      const next = cloneFilter(f);
      if (next.statuses.has(s)) next.statuses.delete(s);
      else next.statuses.add(s);
      return next;
    });

  const togglePayment = (p: PaymentFilter) =>
    setFilterState((f) => {
      const next = cloneFilter(f);
      if (next.payments.has(p)) next.payments.delete(p);
      else next.payments.add(p);
      return next;
    });

  const toggleStaff = (id: string) =>
    setFilterState((f) => {
      const next = cloneFilter(f);
      if (next.staffIds.has(id)) next.staffIds.delete(id);
      else next.staffIds.add(id);
      return next;
    });

  const clearFilter = () => {
    setFilterState(EMPTY_FILTER);
    setAppliedFilter(EMPTY_FILTER);
  };

  const applyFilter = () => {
    setAppliedFilter(cloneFilter(filterState));
    setMobileSidebarOpen(false);
  };

  const activeFilterCount =
    appliedFilter.payments.size + appliedFilter.statuses.size + appliedFilter.staffIds.size;

  // ── Render Sidebar ─────────────────────────────────────────────────────────
  const renderSidebar = () => (
    <aside className="w-[280px] shrink-0 bg-white border border-border-soft rounded-2xl p-4 space-y-5 self-start">
      {/* Mini Calendar */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold capitalize">
            {format(monthCursor, 'LLLL yyyy', { locale: tr })}
          </h3>
          <div className="flex gap-1">
            <button
              onClick={() => setMonthCursor(subMonths(monthCursor, 1))}
              className="h-7 w-7 rounded grid place-items-center hover:bg-surface-low"
              aria-label="Önceki ay"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              onClick={() => setMonthCursor(addMonths(monthCursor, 1))}
              className="h-7 w-7 rounded grid place-items-center hover:bg-surface-low"
              aria-label="Sonraki ay"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-[10px] text-ink-dim mb-1">
          {['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'].map((d) => (
            <div key={d} className="text-center py-1 uppercase tracking-wider">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {calendarGrid.map((d) => {
            const isSel = isSameDay(d, date);
            const inMonth = isSameMonth(d, monthCursor);
            const today = isToday(d);
            return (
              <button
                key={d.toISOString()}
                onClick={() => setDate(d)}
                className={cn(
                  'h-8 w-full text-xs rounded grid place-items-center transition-colors',
                  !inMonth && 'text-ink-dim/40',
                  inMonth && !isSel && !today && 'hover:bg-surface-low',
                  today && !isSel && 'text-primary font-semibold',
                  isSel && 'bg-primary text-white font-semibold',
                )}
              >
                {format(d, 'd')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Jump By Week */}
      <div>
        <h4 className="text-xs font-semibold text-ink-mid mb-2">Jump By Week</h4>
        <div className="grid grid-cols-6 gap-1">
          {[-6, -5, -4, -3, -2, -1].map((w) => (
            <button
              key={`back-${w}`}
              onClick={() => setDate((d) => addDays(d, w * 7))}
              className="h-8 text-xs rounded border border-border-soft hover:bg-surface-low text-ink-mid"
              title={`${Math.abs(w)} hafta geri`}
            >
              {w}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-6 gap-1 mt-1">
          {[1, 2, 3, 4, 5, 6].map((w) => (
            <button
              key={`fwd-${w}`}
              onClick={() => setDate((d) => addDays(d, w * 7))}
              className="h-8 text-xs rounded border border-border-soft hover:bg-surface-low text-ink-mid"
              title={`${w} hafta ileri`}
            >
              +{w}
            </button>
          ))}
        </div>
      </div>

      {/* Highlight Filtreleri */}
      <div className="border-t border-border-soft pt-4">
        <button
          onClick={() => setHighlightOpen((o) => !o)}
          className="w-full flex items-center justify-between text-sm font-semibold mb-3"
        >
          <span>Highlight</span>
          <ChevronRight
            size={14}
            className={cn('transition-transform', highlightOpen && 'rotate-90')}
          />
        </button>

        {highlightOpen && (
          <div className="space-y-4">
            {/* Payments */}
            <FilterGroup label="Ödeme">
              <FilterCheck
                color="#10b981"
                icon="₺"
                label="Ödendi"
                checked={filterState.payments.has('PAID')}
                onChange={() => togglePayment('PAID')}
              />
              <FilterCheck
                color="#6b7280"
                icon="₺"
                label="Ödenmedi"
                checked={filterState.payments.has('UNPAID')}
                onChange={() => togglePayment('UNPAID')}
              />
            </FilterGroup>

            {/* Statuses */}
            <FilterGroup label="Randevu Durumu">
              <FilterCheck
                color="#10b981"
                icon="✓"
                label="Onaylı"
                checked={filterState.statuses.has('CONFIRMED')}
                onChange={() => toggleStatus('CONFIRMED')}
              />
              <FilterCheck
                color="#f59e0b"
                icon="?"
                label="Onay Bekliyor"
                checked={filterState.statuses.has('PENDING')}
                onChange={() => toggleStatus('PENDING')}
              />
              <FilterCheck
                color="#3b82f6"
                icon="★"
                label="Tamamlandı"
                checked={filterState.statuses.has('COMPLETED')}
                onChange={() => toggleStatus('COMPLETED')}
              />
              <FilterCheck
                color="#ef4444"
                icon="✗"
                label="Gelmedi"
                checked={filterState.statuses.has('NO_SHOW')}
                onChange={() => toggleStatus('NO_SHOW')}
              />
              <FilterCheck
                color="#6b7280"
                icon="✕"
                label="İptal"
                checked={filterState.statuses.has('CANCELLED')}
                onChange={() => toggleStatus('CANCELLED')}
              />
            </FilterGroup>

            {/* Staff */}
            {canViewAll && allowedStaffList && allowedStaffList.length > 1 && (
              <FilterGroup label="Personel">
                {allowedStaffList.map((s: any) => (
                  <FilterCheck
                    key={s.id}
                    color={s.color ?? '#6b7280'}
                    label={`${s.firstName} ${s.lastName}`}
                    initials={`${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`}
                    checked={filterState.staffIds.has(s.id)}
                    onChange={() => toggleStaff(s.id)}
                  />
                ))}
              </FilterGroup>
            )}
          </div>
        )}
      </div>

      {/* Aksiyonlar */}
      <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border-soft">
        <button
          onClick={clearFilter}
          className="h-10 rounded-lg border border-border-soft text-sm font-semibold hover:bg-surface-low"
        >
          TEMİZLE
        </button>
        <button
          onClick={applyFilter}
          className="h-10 rounded-lg bg-ink text-white text-sm font-semibold hover:bg-ink/90"
        >
          UYGULA
        </button>
      </div>
    </aside>
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      {/* Üst bar */}
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Takvim</h1>
          <p className="text-sm text-ink-dim mt-0.5 capitalize">
            {format(date, 'EEEE, d MMMM yyyy', { locale: tr })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Mobil sidebar toggle */}
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="lg:hidden h-9 px-3 rounded-lg border border-border-soft text-sm font-medium hover:bg-surface-low relative"
          >
            Filtre
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 h-5 min-w-[20px] px-1 rounded-full bg-primary text-white text-[10px] font-bold grid place-items-center">
                {activeFilterCount}
              </span>
            )}
          </button>
          {/* Gün / Hafta / Ay */}
          <div className="flex bg-surface-low rounded-lg p-0.5">
            {([['day', 'Gün'], ['week', 'Hafta'], ['month', 'Ay']] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setCalView(v)}
                className={cn(
                  'h-8 px-3 rounded-md text-xs font-medium transition-colors',
                  calView === v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => navShift(-1)}
            className="h-9 w-9 rounded-lg hover:bg-surface-low border border-border-soft grid place-items-center"
            aria-label="Önceki"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => setDate(new Date())}
            className="h-9 px-3 rounded-lg border border-border-soft text-sm font-medium hover:bg-surface-low"
          >
            Bugün
          </button>
          <button
            onClick={() => navShift(1)}
            className="h-9 w-9 rounded-lg hover:bg-surface-low border border-border-soft grid place-items-center"
            aria-label="Sonraki"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Aktif filtre çipleri */}
      {activeFilterCount > 0 && (
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className="text-xs text-ink-dim">Aktif filtre:</span>
          {Array.from(appliedFilter.statuses).map((s) => (
            <FilterChip
              key={`status-${s}`}
              label={
                s === 'CONFIRMED' ? 'Onaylı'
                : s === 'PENDING' ? 'Bekleyen'
                : s === 'COMPLETED' ? 'Tamamlandı'
                : s === 'NO_SHOW' ? 'Gelmedi'
                : 'İptal'
              }
            />
          ))}
          {Array.from(appliedFilter.staffIds).map((id) => {
            const st = staffList?.find((s: any) => s.id === id);
            if (!st) return null;
            return <FilterChip key={`staff-${id}`} label={`${st.firstName} ${st.lastName}`} />;
          })}
          {Array.from(appliedFilter.payments).map((p) => (
            <FilterChip key={`pay-${p}`} label={p === 'PAID' ? 'Ödendi' : 'Ödenmedi'} />
          ))}
          <button onClick={clearFilter} className="text-xs text-primary hover:underline">
            Tümünü temizle
          </button>
        </div>
      )}

      <div className="flex gap-5">
        {/* Sol sidebar (desktop) */}
        <div className="hidden lg:block">{renderSidebar()}</div>

        {/* Mobil sidebar overlay */}
        {mobileSidebarOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-black/40" onClick={() => setMobileSidebarOpen(false)}>
            <div
              className="absolute left-0 top-0 bottom-0 w-[300px] bg-surface p-4 overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="font-semibold">Filtre &amp; Takvim</span>
                <button
                  onClick={() => setMobileSidebarOpen(false)}
                  className="h-8 w-8 rounded grid place-items-center hover:bg-surface-low"
                >
                  <X size={18} />
                </button>
              </div>
              {renderSidebar()}
            </div>
          </div>
        )}

        {/* Ana grid */}
        <div className="flex-1 min-w-0">
          {/* Personel seçici (mobil mantığı): biri seçilince SADECE onun randevuları görünür,
              diğerleri gizlenir. Tekrar tıkla → "Tümü". Gün/Hafta/Ay hepsine uygulanır. */}
          {canViewAll && allowedStaffList && allowedStaffList.length > 1 && (
            <div className="mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setStaffView('ALL')}
                className={cn(
                  'shrink-0 h-9 px-3.5 rounded-full text-sm font-medium border transition-colors',
                  staffView === 'ALL'
                    ? 'bg-ink text-white border-ink'
                    : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                )}
              >
                Tümü
              </button>
              {allowedStaffList.map((s: any) => {
                const active = staffView === s.id;
                const color = s.color ?? '#6b7280';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStaffView(active ? 'ALL' : s.id)}
                    className={cn(
                      'shrink-0 h-9 pl-1.5 pr-3.5 rounded-full text-sm font-medium border transition-colors flex items-center gap-2',
                      active
                        ? 'text-white border-transparent'
                        : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                    )}
                    style={active ? { backgroundColor: color } : undefined}
                  >
                    <span
                      className="h-6 w-6 rounded-full grid place-items-center text-[10px] font-bold"
                      style={
                        active
                          ? { backgroundColor: 'rgba(255,255,255,0.25)', color: '#fff' }
                          : { backgroundColor: color + '22', color }
                      }
                    >
                      {(s.firstName?.[0] ?? '') + (s.lastName?.[0] ?? '')}
                    </span>
                    {s.firstName}
                  </button>
                );
              })}
            </div>
          )}
          {calView === 'day' && (
          <div className="bg-white rounded-2xl border border-border-soft overflow-hidden">
            <div className="px-5 py-3 border-b border-border-soft flex items-center justify-between bg-surface-low/30">
              <span className="text-xs text-ink-dim">
                {staffScopedData.length} randevu
                {appliedFilter && !isFilterEmpty(appliedFilter) && (
                  <> · {staffScopedData.filter((a) => matchesFilter(a, appliedFilter)).length} vurgulu</>
                )}
              </span>
              <div className="flex bg-surface-low rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('personel')}
                  className={cn(
                    'h-7 px-3 rounded-md text-xs font-medium transition-colors',
                    viewMode === 'personel' ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
                  )}
                >
                  Personel
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('liste')}
                  className={cn(
                    'h-7 px-3 rounded-md text-xs font-medium transition-colors',
                    viewMode === 'liste' ? 'bg-white shadow-soft text-primary' : 'text-ink-dim hover:text-ink',
                  )}
                >
                  Liste
                </button>
              </div>
            </div>

            {(() => {
              const todayOff = (timeOff ?? []).filter((t) => {
                const s = (t.startDate ?? '').slice(0, 10);
                const e = (t.endDate ?? '').slice(0, 10);
                return s && e && s <= dateStr && dateStr <= e;
              });
              if (todayOff.length === 0) return null;
              const closed = todayOff.some((t) => !t.staffId);
              const names = todayOff
                .filter((t) => t.staffId)
                .map((t) => (t.staff ? `${t.staff.firstName} ${t.staff.lastName}`.trim() : 'Personel'));
              return (
                <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-sm text-amber-900 flex items-center gap-2">
                  <Umbrella size={15} className="shrink-0" />
                  {closed ? (
                    <span>Bugün işletme kapalı (izin).</span>
                  ) : (
                    <span><strong>İzinli:</strong> {names.join(', ')}</span>
                  )}
                </div>
              );
            })()}

            {isLoading ? (
              <div className="p-6 space-y-2">
                {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-14" />)}
              </div>
            ) : viewMode === 'personel' ? (
              <StaffDayGrid
                staff={visibleStaffCols}
                appts={staffScopedData}
                offStaff={offStaff}
                businessClosed={businessClosed}
                isDimmed={(a) => !isFilterEmpty(appliedFilter) && !matchesFilter(a, appliedFilter)}
                onSlot={openSlot}
                onAppt={setDetailAppt}
              />
            ) : (
              <div>
                {HOURS.map((h) => {
                  const slots = staffScopedData.filter((a) => getIstanbulHour(a.startTime) === h);
                  const timeStr = `${h.toString().padStart(2, '0')}:00`;
                  const inWorkHours = isHourInWorkingTime(h);

                  return (
                    <div
                      key={h}
                      className="flex border-b border-border-soft last:border-0 group"
                    >
                      <div className="w-14 sm:w-16 shrink-0 p-2 text-xs text-ink-dim border-r border-border-soft pt-3">
                        {timeStr}
                      </div>
                      <div
                        className={cn(
                          'flex-1 p-2 min-h-[64px] cursor-pointer hover:bg-surface-low/40 transition-colors relative',
                          !inWorkHours && 'pointer-events-none',
                        )}
                        onClick={() => inWorkHours && openModal(timeStr)}
                        title={inWorkHours ? `${timeStr} için randevu ekle` : 'Çalışma saatleri dışında'}
                        style={
                          !inWorkHours
                            ? {
                                backgroundImage:
                                  'repeating-linear-gradient(135deg, rgba(0,0,0,0.025) 0 6px, transparent 6px 14px)',
                              }
                            : undefined
                        }
                      >
                        {slots.map((a) => {
                          const isCancelled = CANCELLED_STATUSES.includes(a.status);
                          const highlighted = matchesFilter(a, appliedFilter);
                          const dimmed = !isFilterEmpty(appliedFilter) && !highlighted;

                          return (
                            <div
                              key={a.id}
                              className={cn(
                                'mb-1 p-2 rounded-lg text-xs border-l-4 cursor-pointer hover:shadow-soft transition-all',
                                isCancelled
                                  ? 'border-danger bg-red-50 line-through opacity-60'
                                  : a.status === 'CONFIRMED'
                                    ? 'border-success bg-emerald-50'
                                    : a.status === 'COMPLETED'
                                      ? 'border-ink-dim bg-surface-low'
                                      : a.status === 'NO_SHOW'
                                        ? 'border-danger bg-red-50'
                                        : 'border-warning bg-amber-50',
                                dimmed && 'opacity-30 grayscale',
                              )}
                              onClick={(e) => { e.stopPropagation(); setDetailAppt(a); }}
                            >
                              <div className="flex justify-between gap-2">
                                <span className="font-medium">
                                  {formatIstanbulTime(a.startTime)}{' '}
                                  · {apptCustomerName(a)}
                                </span>
                                <span className="text-ink-dim">{formatPrice(a.totalPrice)}</span>
                              </div>
                              <div className="text-ink-dim mt-0.5">
                                {appointmentServiceNames(a, ' + ')} · {a.staff?.firstName}
                              </div>
                            </div>
                          );
                        })}
                        {slots.length === 0 && inWorkHours && (
                          <div className="absolute inset-0 flex items-center px-3 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                            <span className="text-xs text-ink-dim flex items-center gap-1">
                              <Plus size={11} /> Randevu ekle
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}
          {calView === 'week' && (
            <div className="bg-white rounded-2xl border border-border-soft overflow-hidden p-2">
              <WeekView
                weekStart={weekStart}
                appointments={staffScopedRange as any}
                onSelectDay={(d) => { setDate(d); setCalView('day'); }}
              />
            </div>
          )}
          {calView === 'month' && (
            <div className="bg-white rounded-2xl border border-border-soft overflow-hidden p-2">
              <MonthView
                monthCursor={date}
                appointments={staffScopedRange as any}
                onSelectDay={(d) => { setDate(d); setCalView('day'); }}
              />
            </div>
          )}
        </div>
      </div>

      {/* FAB — Yeni Randevu */}
      {canCreate && (
        <button
          onClick={() => openModal()}
          className="fixed bottom-6 right-6 h-14 px-6 rounded-full bg-primary text-white font-semibold shadow-xl hover:bg-primary/90 transition-colors flex items-center gap-2 z-30"
        >
          <Plus size={18} />
          <span className="hidden sm:inline">Yeni Randevu</span>
        </button>
      )}

      {/* Randevu Detay Modal */}
      <Modal
        open={!!detailAppt}
        onClose={() => setDetailAppt(null)}
        title="Randevu Detayı"
        size="sm"
      >
        {detailAppt && (() => {
          const a = detailAppt;
          const st = STATUS_LABEL[String(a.status).toUpperCase() as StatusKey] ?? { label: a.status, v: 'neutral' as const };
          const isCancelled = CANCELLED_STATUSES.includes(a.status);
          const isFinal = isCancelled || a.status === 'COMPLETED' || a.status === 'NO_SHOW';

          const act = async (action: 'confirm' | 'complete' | 'cancel') => {
            if (!business || acting) return;
            if (action === 'cancel' && !window.confirm('Bu randevuyu iptal etmek istediğinize emin misiniz? Randevu takvimden kaldırılacak.')) return;
            setActing(true);
            try {
              if (action === 'cancel') {
                await api.put(`/api/appointments/${a.id}/cancel`, { cancellationReason: 'İşletme iptali' });
              } else {
                await api.put(`/api/appointments/${a.id}/${action}`);
              }
              await qc.invalidateQueries({ queryKey: ['calendar', business.id] });
              setDetailAppt(null);
            } catch {
              // sessiz
            } finally {
              setActing(false);
            }
          };

          const goCheckout = () => {
            const params = new URLSearchParams({
              mode: 'new',
              appointmentId: a.id,
              subtotal: String(a.totalPrice ?? 0),
              serviceName: appointmentServiceNames(a),
            });
            if (a.staff?.id) params.set('staffId', a.staff.id);
            if (a.customer?.id) params.set('customerId', a.customer.id);
            router.push(`/business-panel/checkout?${params.toString()}`);
          };

          return (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold">{apptCustomerName(a)}</p>
                  <p className="text-sm text-ink-dim">
                    {appointmentServiceNames(a, ' + ')} · {appointmentDurationMinutes(a)} dk
                  </p>
                </div>
                <Badge variant={st.v}>{st.label}</Badge>
              </div>

              <div className="bg-surface-low rounded-lg p-3 text-sm space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-ink-dim">Tarih</span>
                  <span className="font-medium">{formatIstanbulDate(a.startTime, { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-dim">Saat</span>
                  <span className="font-medium">{formatIstanbulTime(a.startTime)} - {formatIstanbulTime(a.endTime)}</span>
                </div>
                {appointmentServices(a).length > 1 && (
                  <div className="pt-1.5 space-y-1">
                    <span className="text-ink-dim">Hizmetler</span>
                    {appointmentServices(a).map((service, index) => (
                      <div key={`${service.id ?? service.name}-${index}`} className="flex justify-between gap-3 pl-3">
                        <span>{service.name}</span>
                        <span className="font-medium whitespace-nowrap">{service.durationMinutes ?? 0} dk</span>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 pl-3 font-semibold">
                      <span>Toplam</span>
                      <span>{appointmentDurationMinutes(a)} dk</span>
                    </div>
                  </div>
                )}
                {a.staff && (
                  <div className="flex justify-between">
                    <span className="text-ink-dim">Personel</span>
                    <span className="font-medium">{a.staff.firstName} {a.staff.lastName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-ink-dim">Tutar</span>
                  <span className="font-semibold">{formatPrice(a.totalPrice)}</span>
                </div>
                {a.isManual && (
                  <div className="text-xs text-warning pt-1">✏️ Manuel randevu</div>
                )}
              </div>

              {!isFinal && canManage && (
                <div className="grid grid-cols-2 gap-2">
                  {a.status === 'PENDING' && (
                    <Button onClick={() => act('confirm')} loading={acting}>Onayla</Button>
                  )}
                  {a.status === 'CONFIRMED' && (
                    <Button onClick={() => act('complete')} loading={acting}>Tamamla</Button>
                  )}
                  <Button variant="outline" onClick={() => act('cancel')} loading={acting}>İptal Et</Button>
                </div>
              )}

              {(a.status === 'PENDING' || a.status === 'CONFIRMED') && canManage && (
                <Button variant="outline" fullWidth onClick={() => openReschedule(a)}>
                  <Clock size={14} /> Ertele
                </Button>
              )}

              {!isCancelled && canCheckout && (
                <Button onClick={goCheckout} fullWidth variant={a.status === 'COMPLETED' ? 'primary' : 'outline'}>
                  Ödeme Al
                </Button>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Randevu Erteleme Modal */}
      <Modal
        open={!!rescheduleAppt}
        onClose={closeReschedule}
        title="Randevuyu Ertele"
        size="sm"
      >
        {rescheduleAppt && (
          <div className="space-y-4">
            <div className="bg-surface-low rounded-lg p-3 text-sm space-y-1">
              <p className="font-semibold">{apptCustomerName(rescheduleAppt)}</p>
              <p className="text-ink-dim">
                {appointmentServiceNames(rescheduleAppt, ' + ')} · {appointmentDurationMinutes(rescheduleAppt)} dk
              </p>
              <p className="text-ink-dim">
                Mevcut saat:{' '}
                {formatIstanbulDate(rescheduleAppt.startTime, { day: '2-digit', month: 'long' })}{' '}
                {formatIstanbulTime(rescheduleAppt.startTime)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-dim mb-1">Yeni tarih</label>
                <DateField
                  value={rescheduleForm.date}
                  onChange={(e) => setReschedule('date', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-dim mb-1">Yeni saat</label>
                <input
                  type="time"
                  value={rescheduleForm.time}
                  onChange={(e) => setReschedule('time', e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* Randevuyu baska personele aktarmak ayri bir anahtar. */}
            {canTransfer && (
              <div>
                <label className="block text-xs font-medium text-ink-dim mb-1">
                  Personel <span className="font-normal">(değiştirmek isteğe bağlı)</span>
                </label>
                <select
                  value={rescheduleForm.staffId}
                  onChange={(e) => setReschedule('staffId', e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
                >
                  <option value="">Personel değişmesin</option>
                  {(staffList ?? []).map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <p className="text-xs text-ink-dim leading-5">
              Randevu aynı kayıt üzerinde yeni saate taşınır: süre, hizmetler ve ücret değişmez.
            </p>

            {rescheduleConflict && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">{rescheduleConflict}</p>
                <p className="mt-1 text-xs leading-5 text-amber-800">
                  Başka bir saat seçebilir ya da çakışmayı göze alıp ertelemeye devam edebilirsiniz.
                  &quot;Yine de ertele&quot; seçilirse personel çakışması ve oda/cihaz kontrolü atlanır.
                </p>
                <Button
                  variant="danger"
                  fullWidth
                  className="mt-3"
                  loading={rescheduling}
                  onClick={() => void submitReschedule(true)}
                >
                  Yine de ertele
                </Button>
              </div>
            )}

            {rescheduleError && (
              <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{rescheduleError}</p>
            )}

            <div className="flex gap-3 pt-1">
              <Button variant="ghost" onClick={closeReschedule} className="flex-1">Vazgeç</Button>
              <Button
                onClick={() => void submitReschedule(false)}
                loading={rescheduling}
                className="flex-1"
              >
                Ertele
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Manuel Randevu Modal */}
      <Modal open={modalOpen} onClose={closeModal} title="Yeni Randevu" size="sm">
        <div className="space-y-4">
          {/* Tarih + Saat */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Tarih</label>
              <DateField
                value={form.date}
                onChange={(e) => set('date', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Saat</label>
              <input
                type="time"
                value={form.time}
                onChange={(e) => set('time', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Müşteri — mobildeki tek akıllı arama: listeden seç ya da yeni isim yaz */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-2">Müşteri</label>

            {form.customerLabel ? (
              // Seçili müşteri pill'i
              <div className="flex items-center gap-2 h-11 px-3 rounded-lg border border-primary/40 bg-primary-50">
                <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                <span className="flex-1 text-sm font-semibold text-primary truncate">{form.customerLabel}</span>
                <button
                  type="button"
                  onClick={clearCustomer}
                  className="text-ink-dim hover:text-ink"
                  aria-label="Müşteriyi kaldır"
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <div className="relative">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none" />
                  <input
                    type="text"
                    placeholder="İsim veya telefon ara / yeni isim yaz"
                    value={customerSearch}
                    onChange={(e) => {
                      const t = e.target.value;
                      setCustomerSearch(t);
                      setShowCustomerDropdown(true);
                      // Yazılan metin, eşleşme seçilmezse "kapıdan müşteri" adı olur
                      setForm((prev) => ({ ...prev, walkInName: t, customerId: '', manualCustomerId: '' }));
                    }}
                    onFocus={() => setShowCustomerDropdown(true)}
                    autoComplete="off"
                    className="w-full h-11 pl-8 pr-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                {/* Dropdown: eşleşen müşteriler (App rozetli = uygulama hesabı var) */}
                {showCustomerDropdown && (customers?.length ?? 0) > 0 && (
                  <div className="mt-1 border border-border-soft rounded-lg overflow-hidden max-h-52 overflow-y-auto shadow-soft">
                    {customers!.slice(0, 8).map((c: any) => {
                      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selectCustomer(c)}
                          className="w-full flex items-center gap-2.5 text-left px-3 py-2 hover:bg-surface-low transition-colors"
                        >
                          <span className="h-7 w-7 shrink-0 rounded-full bg-primary/10 grid place-items-center text-[11px] font-bold text-primary">
                            {(c.firstName?.[0] ?? '') + (c.lastName?.[0] ?? '')}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm text-ink truncate">{name}</span>
                            {c.phone && <span className="block text-[11px] text-ink-dim truncate">{c.phone}</span>}
                          </span>
                          {c.linkedUser && (
                            <span className="shrink-0 text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">
                              App
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {showCustomerDropdown &&
                  customers &&
                  customers.length === 0 &&
                  customerSearch.trim().length > 1 && (
                    <p className="text-[11px] text-ink-dim italic px-1 mt-1">
                      Eşleşme yok · &quot;{customerSearch.trim()}&quot; adıyla kapıdan müşteri eklenecek
                    </p>
                  )}
              </div>
            )}
          </div>

          {/* Hizmet(ler) — çoklu seçim */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Hizmet(ler)</label>
            <div className="max-h-40 overflow-auto rounded-lg border border-border-soft divide-y divide-border-soft">
              {(services ?? [])
                .filter((s: any) => s.isActive !== false)
                .map((s: any) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-surface-low"
                  >
                    <input
                      type="checkbox"
                      checked={form.serviceIds.includes(s.id)}
                      onChange={() => toggleService(s.id)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="flex-1">{s.name}</span>
                    <span className="text-xs text-ink-dim">
                      {s.durationMinutes ? `${s.durationMinutes}dk` : ''}
                      {s.price
                        ? ` · ${Number(s.price)}${s.maxPrice != null && Number(s.maxPrice) !== Number(s.price) ? `–${Number(s.maxPrice)}` : ''}₺`
                        : ''}
                    </span>
                  </label>
                ))}
            </div>
            {form.serviceIds.length > 1 && (
              <p className="mt-1 text-[11px] text-ink-dim">
                {form.serviceIds.length} hizmet seçildi — süre ve fiyat toplanır.
              </p>
            )}
          </div>

          {/* Süre (dk) — manuel düzenlenebilir */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Süre (dk)</label>
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              value={form.durationMinutes}
              onChange={(e) => set('durationMinutes', e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            />
            <p className="mt-1 text-[11px] text-ink-dim">Hizmete göre otomatik gelir; istersen değiştir.</p>
          </div>

          {/* Personel — baskasinin takvimine yazmak ayri anahtar; dar yetkide
              liste kendi kaydina daraltilir. */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Personel</label>
            <select
              value={form.staffId}
              onChange={(e) => set('staffId', e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Personel seçin</option>
              {(staffList ?? [])
                .filter((s: any) => s.isActive !== false)
                .filter((s: any) => canCreateForOthers || s.id === myStaffId)
                .map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName}
                  </option>
                ))}
            </select>
          </div>

          {/* Notlar */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">
              Notlar <span className="font-normal">(isteğe bağlı)</span>
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Müşteri notu..."
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary resize-none"
            />
          </div>

          {formError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{formError}</p>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={closeModal} className="flex-1">
              İptal
            </Button>
            <Button onClick={handleSubmit} loading={submitting} className="flex-1">
              Randevu Oluştur
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── Yardımcı bileşenler ──────────────────────────────────────────────────────
function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-ink-dim font-semibold mb-2">{label}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function FilterCheck({
  color,
  icon,
  initials,
  label,
  checked,
  onChange,
}: {
  color: string;
  icon?: string;
  initials?: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer text-sm py-1 hover:bg-surface-low rounded px-1 -mx-1">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="h-4 w-4 rounded border-border-soft text-primary focus:ring-primary/30"
      />
      <span
        className="h-5 w-5 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
        style={{ backgroundColor: color }}
      >
        {initials ?? icon ?? ''}
      </span>
      <span className="truncate">{label}</span>
    </label>
  );
}

function FilterChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-50 text-primary text-xs font-medium border border-primary/20">
      {label}
    </span>
  );
}

// ─── Personel gün ızgarası (mobildeki gibi: herkesi yan yana gösterir) ────────
const G_START = 7;
const G_END = 22;
const G_HOUR_H = 56; // saat başına px
const G_PXMIN = G_HOUR_H / 60;
const G_HEIGHT = (G_END - G_START) * G_HOUR_H;
const G_AXIS_W = 52;
const G_COL_W = 156;
const G_HOURS = Array.from({ length: G_END - G_START + 1 }, (_, i) => G_START + i);

function gMinutes(iso: string): number {
  return getIstanbulMinutes(iso);
}

function apptColorClass(a: CalendarAppointment): string {
  if (CANCELLED_STATUSES.includes(a.status)) return 'border-danger bg-red-50 line-through opacity-70';
  if (a.status === 'CONFIRMED') return 'border-success bg-emerald-50';
  if (a.status === 'COMPLETED') return 'border-ink-dim bg-surface-low';
  if (a.status === 'NO_SHOW') return 'border-danger bg-red-50';
  return 'border-warning bg-amber-50';
}

// Aynı sütundaki çakışan randevuları yan yana şeritlere (lane) yerleştirir.
function layoutColumn(appts: CalendarAppointment[]) {
  const items = appts
    .map((a) => {
      const startMin = gMinutes(a.startTime);
      let endMin = gMinutes(a.endTime);
      if (!(endMin > startMin)) endMin = startMin + (appointmentDurationMinutes(a) || 30);
      return { a, startMin, endMin };
    })
    .sort((x, y) => x.startMin - y.startMin || x.endMin - y.endMin);
  const laneEnds: number[] = [];
  const placed = items.map((it) => {
    let lane = laneEnds.findIndex((end) => end <= it.startMin);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.endMin); }
    else laneEnds[lane] = it.endMin;
    return { ...it, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

function StaffDayGrid({
  staff,
  appts,
  offStaff,
  businessClosed,
  isDimmed,
  onSlot,
  onAppt,
}: {
  staff: any[];
  appts: CalendarAppointment[];
  offStaff: Set<string>;
  businessClosed: boolean;
  isDimmed: (a: CalendarAppointment) => boolean;
  onSlot: (staffId: string, time: string) => void;
  onAppt: (a: CalendarAppointment) => void;
}) {
  const visible = (staff ?? []).filter((s) => s && s.isActive !== false);
  if (visible.length === 0) {
    return <div className="p-8 text-center text-sm text-ink-dim">Personel bulunamadı.</div>;
  }

  const byStaff: Record<string, CalendarAppointment[]> = {};
  for (const a of appts) {
    const id = a.staff?.id;
    if (!id) continue;
    (byStaff[id] ??= []).push(a);
  }

  const handleColClick = (e: React.MouseEvent<HTMLDivElement>, staffId: string) => {
    const y = e.nativeEvent.offsetY;
    const maxMin = (G_END - G_START) * 60 - 15;
    const rel = Math.max(0, Math.min(maxMin, Math.round(y / G_PXMIN / 15) * 15));
    const total = G_START * 60 + rel;
    const hh = String(Math.floor(total / 60)).padStart(2, '0');
    const mm = String(total % 60).padStart(2, '0');
    onSlot(staffId, `${hh}:${mm}`);
  };

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: G_AXIS_W + visible.length * G_COL_W }}>
        {/* Başlık satırı — personel adları */}
        <div className="flex border-b border-border-soft bg-surface-low/30">
          <div style={{ width: G_AXIS_W }} className="shrink-0" />
          {visible.map((s) => {
            const off = businessClosed || offStaff.has(s.id);
            const count = (byStaff[s.id] ?? []).length;
            return (
              <div
                key={s.id}
                style={{ width: G_COL_W }}
                className="shrink-0 border-l border-border-soft px-2 py-2 text-center"
              >
                <p className={cn('text-sm font-semibold truncate', off && 'line-through text-ink-dim')}>
                  {s.firstName} {(s.lastName ?? '').charAt(0)}{s.lastName ? '.' : ''}
                </p>
                <p className={cn('text-[11px]', off ? 'text-amber-600 font-medium' : 'text-ink-dim')}>
                  {off ? 'İzinli' : `${count} randevu`}
                </p>
              </div>
            );
          })}
        </div>

        {/* Gövde — zaman ekseni + personel sütunları */}
        <div className="flex" style={{ height: G_HEIGHT }}>
          {/* Saat ekseni */}
          <div style={{ width: G_AXIS_W }} className="shrink-0 relative">
            {G_HOURS.map((h) => (
              <div
                key={h}
                className="absolute right-1.5 text-[10px] text-ink-dim -translate-y-1/2"
                style={{ top: (h - G_START) * G_HOUR_H }}
              >
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* Personel sütunları */}
          {visible.map((s) => {
            const off = businessClosed || offStaff.has(s.id);
            const { placed, lanes } = layoutColumn(byStaff[s.id] ?? []);
            return (
              <div
                key={s.id}
                style={{ width: G_COL_W }}
                className="shrink-0 relative border-l border-border-soft"
              >
                {/* Saat çizgileri */}
                {G_HOURS.map((h) => (
                  <div
                    key={h}
                    className="absolute inset-x-0 border-t border-border-soft/50"
                    style={{ top: (h - G_START) * G_HOUR_H }}
                  />
                ))}

                {/* Boş slot tıklama katmanı (randevu ekle) */}
                <div
                  className="absolute inset-0 cursor-pointer hover:bg-surface-low/30 transition-colors"
                  onClick={(e) => handleColClick(e, s.id)}
                  title="Randevu eklemek için tıkla"
                />

                {/* İzinli overlay */}
                {off && (
                  <div className="absolute inset-0 bg-ink/[0.06] flex items-center justify-center pointer-events-none">
                    <span className="text-xs font-bold tracking-[0.2em] text-ink-dim rotate-90 select-none">
                      İZİNLİ
                    </span>
                  </div>
                )}

                {/* Randevular */}
                {placed.map(({ a, startMin, endMin, lane }) => {
                  const top = (startMin - G_START * 60) * G_PXMIN;
                  const height = Math.max(20, (endMin - startMin) * G_PXMIN);
                  const w = 100 / lanes;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onAppt(a); }}
                      className={cn(
                        'absolute rounded-md border-l-4 px-1.5 py-0.5 text-left text-[11px] leading-tight overflow-hidden hover:shadow-soft transition-shadow',
                        apptColorClass(a),
                        isDimmed(a) && 'opacity-30 grayscale',
                      )}
                      style={{
                        top,
                        height,
                        left: `calc(${lane * w}% + 2px)`,
                        width: `calc(${w}% - 4px)`,
                      }}
                    >
                      <span className="block font-medium truncate">
                        {formatIstanbulTime(a.startTime)}{' '}
                        {apptCustomerName(a)}
                      </span>
                      {height > 32 && (
                        <span className="block truncate text-ink-dim">{appointmentServiceNames(a, ' + ')}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
