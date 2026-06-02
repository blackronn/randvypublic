'use client';
import { useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Search } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { formatPrice, cn } from '@/lib/utils';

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
  if (a.isManual && a.walkInName) return a.walkInName;
  if (a.customer) return `${a.customer.firstName} ${a.customer.lastName}`;
  return 'Kapıdan Müşteri';
}

const CANCELLED_STATUSES = ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS', 'CANCELLED'];

interface ManualForm {
  type: 'walkin' | 'registered';
  walkInName: string;
  customerId: string;
  serviceId: string;
  staffId: string;
  time: string;
  notes: string;
}

const EMPTY_FORM: ManualForm = {
  type: 'walkin',
  walkInName: '',
  customerId: '',
  serviceId: '',
  staffId: '',
  time: '09:00',
  notes: '',
};

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 07:00 - 22:00

export default function CalendarPage() {
  const router = useRouter();
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const [date, setDate] = useState(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ManualForm>(EMPTY_FORM);
  const [customerSearch, setCustomerSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Detay modal
  const [detailAppt, setDetailAppt] = useState<CalendarAppointment | null>(null);
  const [acting, setActing] = useState(false);

  const dateStr = useMemo(() => date.toISOString().slice(0, 10), [date]);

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

  const { data: services } = useQuery({
    queryKey: ['business-services-list', business?.id],
    queryFn: () =>
      api.get(`/api/businesses/${business!.id}/services`).then((r) => {
        const d = unwrap(r) as any;
        return (Array.isArray(d) ? d : d?.items ?? []) as any[];
      }),
    enabled: !!business && modalOpen,
  });

  const { data: staffList } = useQuery({
    queryKey: ['business-staff-panel', business?.id],
    queryFn: () =>
      api.get(`/api/businesses/${business!.id}/staff`).then((r) => {
        const d = unwrap(r) as any;
        return (Array.isArray(d) ? d : d?.items ?? []) as any[];
      }),
    enabled: !!business && modalOpen,
  });

  const { data: customers } = useQuery({
    queryKey: ['business-customers-list', business?.id],
    queryFn: () =>
      api.get(`/api/businesses/${business!.id}/customers`).then((r) => {
        const d = unwrap(r) as any;
        return (Array.isArray(d) ? d : d?.items ?? []) as any[];
      }),
    enabled: !!business && modalOpen && form.type === 'registered',
  });

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    const q = customerSearch.toLowerCase();
    if (!q) return customers.slice(0, 20);
    return customers
      .filter((c: any) =>
        `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
        (c.phone ?? '').includes(q),
      )
      .slice(0, 20);
  }, [customers, customerSearch]);

  const openModal = useCallback((prefillTime?: string) => {
    setForm({ ...EMPTY_FORM, time: prefillTime ?? '09:00' });
    setCustomerSearch('');
    setFormError('');
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setFormError('');
  }, []);

  const set = (key: keyof ManualForm, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async () => {
    if (!business) return;
    setFormError('');

    if (!form.serviceId || !form.staffId) {
      setFormError('Hizmet ve personel seçimi zorunludur.');
      return;
    }
    if (form.type === 'walkin' && !form.walkInName.trim()) {
      setFormError('Müşteri adı zorunludur.');
      return;
    }
    if (form.type === 'registered' && !form.customerId) {
      setFormError('Kayıtlı müşteri seçimi zorunludur.');
      return;
    }

    const startTime = new Date(`${dateStr}T${form.time}:00`).toISOString();

    try {
      setSubmitting(true);
      await api.post(`/api/businesses/${business.id}/appointments/manual`, {
        staffId: form.staffId,
        serviceId: form.serviceId,
        startTime,
        walkInName: form.type === 'walkin' ? form.walkInName.trim() : undefined,
        customerId: form.type === 'registered' ? form.customerId : undefined,
        notes: form.notes.trim() || undefined,
      });
      await qc.invalidateQueries({ queryKey: ['calendar', business.id] });
      closeModal();
    } catch (e: any) {
      setFormError(e?.response?.data?.message ?? 'Randevu oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const shift = (days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    setDate(d);
  };

  return (
    <div className="p-6 sm:p-8">
      <PanelHeader
        title="Takvim"
        subtitle={date.toLocaleDateString('tr-TR', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })}
        right={
          <Button size="sm" onClick={() => openModal()}>
            <Plus size={14} /> Manuel Randevu
          </Button>
        }
      />

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => shift(-1)}
            className="p-2 rounded-lg hover:bg-surface-low border border-border-soft"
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
            onClick={() => shift(1)}
            className="p-2 rounded-lg hover:bg-surface-low border border-border-soft"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <span className="text-sm text-ink-dim">{(data ?? []).length} randevu</span>
      </div>

      <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-2">
            {[...Array(8)].map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : (
          <div>
            {HOURS.map((h) => {
              const slots = (data ?? []).filter(
                (a) => new Date(a.startTime).getHours() === h,
              );
              const timeStr = `${h.toString().padStart(2, '0')}:00`;
              return (
                <div
                  key={h}
                  className="flex border-b border-border-soft last:border-0 group"
                >
                  <div className="w-16 shrink-0 p-2 text-xs text-ink-dim border-r border-border-soft pt-3">
                    {timeStr}
                  </div>
                  <div
                    className="flex-1 p-2 min-h-[60px] cursor-pointer hover:bg-surface-low/40 transition-colors relative"
                    onClick={() => openModal(timeStr)}
                    title={`${timeStr} için randevu ekle`}
                  >
                    {slots.map((a) => {
                      const isCancelled = CANCELLED_STATUSES.includes(a.status);
                      return (
                        <div
                          key={a.id}
                          className={cn(
                            'mb-1 p-2 rounded-md text-xs border-l-4 cursor-pointer hover:shadow-soft transition-shadow',
                            isCancelled
                              ? 'border-danger bg-red-50 line-through opacity-60'
                              : a.status === 'CONFIRMED'
                                ? 'border-success bg-emerald-50'
                                : a.status === 'COMPLETED'
                                  ? 'border-ink-dim bg-surface-low'
                                  : 'border-primary bg-primary-100/40',
                          )}
                          onClick={(e) => { e.stopPropagation(); setDetailAppt(a); }}
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-medium">
                              {new Date(a.startTime).toLocaleTimeString('tr-TR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              · {apptCustomerName(a)}
                            </span>
                            <span className="text-ink-dim">{formatPrice(a.totalPrice)}</span>
                          </div>
                          <div className="text-ink-dim mt-0.5">
                            {a.service?.name} · {a.staff?.firstName}
                          </div>
                        </div>
                      );
                    })}
                    {slots.length === 0 && (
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

      {/* Randevu Detay Modal */}
      <Modal
        open={!!detailAppt}
        onClose={() => setDetailAppt(null)}
        title="Randevu Detayı"
        size="sm"
      >
        {detailAppt && (() => {
          const a = detailAppt;
          const start = new Date(a.startTime);
          const end = new Date(a.endTime);
          const st = STATUS_LABEL[String(a.status).toUpperCase() as StatusKey] ?? { label: a.status, v: 'neutral' as const };
          const isCancelled = CANCELLED_STATUSES.includes(a.status);
          const isFinal = isCancelled || a.status === 'COMPLETED' || a.status === 'NO_SHOW';

          const act = async (action: 'confirm' | 'complete' | 'cancel') => {
            if (!business || acting) return;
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
              serviceName: a.service?.name ?? '',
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
                    {a.service?.name}{a.service?.durationMinutes ? ` · ${a.service.durationMinutes} dk` : ''}
                  </p>
                </div>
                <Badge variant={st.v}>{st.label}</Badge>
              </div>

              <div className="bg-surface-low rounded-lg p-3 text-sm space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-ink-dim">Tarih</span>
                  <span className="font-medium">{start.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-dim">Saat</span>
                  <span className="font-medium">
                    {start.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} – {end.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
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

              {!isFinal && (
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

              {!isCancelled && (
                <Button onClick={goCheckout} fullWidth variant={a.status === 'COMPLETED' ? 'primary' : 'outline'}>
                  Ödeme Al
                </Button>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Manuel Randevu Modal */}
      <Modal open={modalOpen} onClose={closeModal} title="Manuel Randevu" size="sm">
        <div className="space-y-4">
          {/* Tarih + Saat */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Tarih</label>
              <input
                type="date"
                value={dateStr}
                readOnly
                className="w-full h-10 px-3 rounded-lg border border-border-soft bg-surface-low text-sm text-ink-dim"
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

          {/* Müşteri Tipi */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-2">Müşteri</label>
            <div className="flex gap-2 mb-3">
              {(['walkin', 'registered'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    set('type', t);
                    setCustomerSearch('');
                  }}
                  className={cn(
                    'flex-1 h-9 rounded-lg text-sm font-medium border transition-colors',
                    form.type === t
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                  )}
                >
                  {t === 'walkin' ? 'Kapıdan' : 'Kayıtlı Müşteri'}
                </button>
              ))}
            </div>

            {form.type === 'walkin' ? (
              <input
                type="text"
                placeholder="Müşteri adı soyadı"
                value={form.walkInName}
                onChange={(e) => set('walkInName', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
              />
            ) : (
              <div>
                <div className="relative mb-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Müşteri ara..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full h-10 pl-8 pr-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
                  />
                </div>
                {filteredCustomers.length > 0 && (
                  <div className="border border-border-soft rounded-lg overflow-hidden max-h-40 overflow-y-auto">
                    {filteredCustomers.map((c: any) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          set('customerId', c.id);
                          setCustomerSearch(`${c.firstName} ${c.lastName}`);
                        }}
                        className={cn(
                          'w-full text-left px-3 py-2 text-sm hover:bg-surface-low transition-colors',
                          form.customerId === c.id && 'bg-primary-50 text-primary',
                        )}
                      >
                        {c.firstName} {c.lastName}
                        {c.phone && <span className="text-ink-dim ml-2 text-xs">{c.phone}</span>}
                      </button>
                    ))}
                  </div>
                )}
                {form.type === 'registered' && customers && filteredCustomers.length === 0 && (
                  <p className="text-xs text-ink-dim px-1 mt-1">Müşteri bulunamadı.</p>
                )}
              </div>
            )}
          </div>

          {/* Hizmet */}
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Hizmet</label>
            <select
              value={form.serviceId}
              onChange={(e) => set('serviceId', e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Hizmet seçin</option>
              {(services ?? [])
                .filter((s: any) => s.isActive !== false)
                .map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.durationMinutes ? `· ${s.durationMinutes} dk` : ''}
                  </option>
                ))}
            </select>
          </div>

          {/* Personel */}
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
