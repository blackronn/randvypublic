'use client';
/**
 * İşletme Yönetimi > Bekleme Listesi
 *
 * İstediği saatte yer bulamayan müşteriler burada sıraya alınır. Bir randevu
 * iptal edilince veya ertelenince boşalan slot için sıradaki kişiye otomatik
 * teklif gider. Sunucu tarafı: `/api/businesses/:businessId/waitlist`.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { NoPermission } from '@/components/business/NoPermission';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Clock, Plus, Search, Trash2 } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import {
  combineIstanbulDateTime,
  formatIstanbulDate,
  formatIstanbulTime,
  formatLocalDate,
} from '@/lib/local-date';
import type {
  BusinessService,
  BusinessStaff,
  WaitlistEntry,
  WaitlistOffer,
  WaitlistOfferStatus,
  WaitlistStatus,
} from '@/types';

const STATUS_META: Record<
  WaitlistStatus,
  { label: string; variant: 'primary' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  WAITING: { label: 'Bekliyor', variant: 'primary' },
  OFFERED: { label: 'Teklif edildi', variant: 'warning' },
  FULFILLED: { label: 'Karşılandı', variant: 'success' },
  CANCELLED: { label: 'İptal', variant: 'danger' },
  EXPIRED: { label: 'Süresi doldu', variant: 'neutral' },
};

const STATUS_ORDER: WaitlistStatus[] = [
  'WAITING',
  'OFFERED',
  'FULFILLED',
  'CANCELLED',
  'EXPIRED',
];

const OFFER_STATUS_LABEL: Record<WaitlistOfferStatus, string> = {
  OFFERED: 'Teklif edildi',
  ACCEPTED: 'Kabul edildi',
  DECLINED: 'Reddedildi',
  EXPIRED: 'Süresi doldu',
};

const PRIORITY_MIN = -100;
const PRIORITY_MAX = 100;

interface DirectoryCustomer {
  id: string;
  firstName: string;
  lastName?: string | null;
  phone?: string | null;
  linkedUser?: { id: string } | null;
}

function personName(
  person: { firstName: string; lastName?: string | null } | null | undefined,
): string {
  if (!person) return '';
  return `${person.firstName} ${person.lastName ?? ''}`.trim();
}

function customerLabel(entry: WaitlistEntry): string {
  return (
    personName(entry.customer ?? entry.manualCustomer)
    || entry.guestName?.trim()
    || entry.guestPhone?.trim()
    || 'Bilinmeyen müşteri'
  );
}

function customerContact(entry: WaitlistEntry): string {
  return entry.customer?.phone ?? entry.manualCustomer?.phone ?? entry.guestPhone ?? '';
}

function formatDay(value: string): string {
  return formatIstanbulDate(value, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatOffer(offer: WaitlistOffer): string {
  const day = formatIstanbulDate(offer.startTime, { day: '2-digit', month: '2-digit' });
  return `${day} ${formatIstanbulTime(offer.startTime)} – ${formatIstanbulTime(offer.endTime)} · ${OFFER_STATUS_LABEL[offer.status]}`;
}

function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return formatLocalDate(next);
}

export default function WaitlistPage() {
  const { data: business } = useOwnedBusiness();
  const { can, isLoading: permsLoading } = useMyPermissions();
  const qc = useQueryClient();
  const businessId = business?.id;

  const canView = can(PERMISSIONS.WAITLIST_VIEW);
  const canManage = can(PERMISSIONS.WAITLIST_MANAGE);
  const canReorder = can(PERMISSIONS.WAITLIST_PRIORITY);

  const [statusFilter, setStatusFilter] = useState<WaitlistStatus | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<WaitlistEntry | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [priorityBusyId, setPriorityBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState('');

  const entriesQuery = useQuery({
    queryKey: ['business-waitlist', businessId, statusFilter],
    queryFn: () =>
      api
        .get<{ data: WaitlistEntry[] }>(`/api/businesses/${businessId}/waitlist`, {
          params: { status: statusFilter ?? undefined },
        })
        .then(unwrap),
    enabled: !!businessId && canView,
  });

  const entries = entriesQuery.data ?? [];

  const refresh = () => qc.invalidateQueries({ queryKey: ['business-waitlist', businessId] });

  const changePriority = async (entry: WaitlistEntry, delta: number) => {
    if (!businessId) return;
    const priority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, entry.priority + delta));
    if (priority === entry.priority) return;

    setPriorityBusyId(entry.id);
    setListError('');
    try {
      await api.patch(`/api/businesses/${businessId}/waitlist/${entry.id}/priority`, { priority });
      await refresh();
    } catch (error) {
      setListError(apiMessage(error, 'Öncelik güncellenemedi.'));
    } finally {
      setPriorityBusyId(null);
    }
  };

  const confirmRemove = async () => {
    if (!businessId || !removeTarget) return;
    setRemoving(true);
    setRemoveError('');
    try {
      await api.delete(`/api/businesses/${businessId}/waitlist/${removeTarget.id}`);
      await refresh();
      setRemoveTarget(null);
    } catch (error) {
      setRemoveError(apiMessage(error, 'Bekleme kaydı kaldırılamadı.'));
    } finally {
      setRemoving(false);
    }
  };

  if (!permsLoading && !canView) return <NoPermission />;

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader
        title="Bekleme Listesi"
        subtitle="Yer bulamayan müşterileri sıraya al; boşalan slot otomatik teklif edilsin"
        right={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus size={14} /> Kayıt Ekle
            </Button>
          ) : undefined
        }
      />

      <div className="bg-primary-50 border border-primary/20 rounded-xl p-4 mb-6">
        <p className="text-sm text-ink-mid leading-6">
          Bir randevu iptal edilince veya ertelenince boşalan slot, aradığı tarih ve saat penceresi
          tutan sıradaki kişiye teklif edilir. Teklife 2 saat içinde yanıt gelmezse kayıt tekrar
          sıraya döner. <strong>Küçük öncelik değeri önce teklif alır.</strong>
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <FilterChip
          label="Tümü"
          active={statusFilter === null}
          onClick={() => setStatusFilter(null)}
        />
        {STATUS_ORDER.map((status) => (
          <FilterChip
            key={status}
            label={STATUS_META[status].label}
            active={statusFilter === status}
            onClick={() => setStatusFilter(status)}
          />
        ))}
      </div>

      {listError && (
        <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg mb-4">{listError}</p>
      )}

      {entriesQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : entriesQuery.isError ? (
        <PanelErrorBox
          message="Bekleme listesi yüklenemedi."
          onRetry={() => void entriesQuery.refetch()}
        />
      ) : entries.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Clock size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">
            {statusFilter ? 'Bu duruma uyan kayıt yok.' : 'Bekleme listesinde kayıt yok.'}
          </p>
          {!statusFilter && canManage && (
            <Button size="sm" variant="outline" className="mt-4" onClick={() => setFormOpen(true)}>
              İlk kaydı ekle
            </Button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {entries.map((entry) => {
            const lastOffer = entry.offers?.[0];
            const contact = customerContact(entry);
            return (
              <div key={entry.id} className="p-4 flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-sm">{customerLabel(entry)}</p>
                    <Badge variant={STATUS_META[entry.status].variant}>
                      {STATUS_META[entry.status].label}
                    </Badge>
                  </div>

                  <p className="text-xs text-ink-mid mt-1">
                    {entry.service?.name ?? 'Hizmet'} ·{' '}
                    {entry.staff ? personName(entry.staff) : 'Personel fark etmez'}
                  </p>

                  <p className="text-xs text-ink-dim mt-0.5">
                    {formatDay(entry.fromDate)} – {formatDay(entry.toDate)} ·{' '}
                    {entry.earliestTime || entry.latestTime
                      ? `${entry.earliestTime ?? 'açılış'} – ${entry.latestTime ?? 'kapanış'}`
                      : 'Gün boyu'}
                    {contact ? ` · ${contact}` : ''}
                  </p>

                  {lastOffer && (
                    <p className="text-xs text-ink-dim mt-0.5">Son teklif: {formatOffer(lastOffer)}</p>
                  )}

                  {entry.note && <p className="text-xs text-ink-mid italic mt-0.5">{entry.note}</p>}

                  <p className="text-xs text-ink-dim mt-1">Öncelik: {entry.priority}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {canReorder && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={priorityBusyId === entry.id}
                        disabled={entry.priority <= PRIORITY_MIN}
                        onClick={() => void changePriority(entry, -1)}
                      >
                        Öne al
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={priorityBusyId === entry.id}
                        disabled={entry.priority >= PRIORITY_MAX}
                        onClick={() => void changePriority(entry, 1)}
                      >
                        Geri al
                      </Button>
                    </>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemoveError('');
                        setRemoveTarget(entry);
                      }}
                      aria-label="Kaydı kaldır"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {businessId && (
        <WaitlistFormModal
          open={formOpen}
          businessId={businessId}
          onClose={() => setFormOpen(false)}
          onCreated={() => {
            setFormOpen(false);
            setStatusFilter(null);
          }}
        />
      )}

      <Modal
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        title="Kaydı Kaldır"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-mid">
            <strong>{removeTarget ? customerLabel(removeTarget) : ''}</strong> kaydı iptal edilecek
            ve boşalan slotlarda değerlendirilmeyecek. Varsa bekleyen teklif düşer.
          </p>

          {removeError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{removeError}</p>
          )}

          <div className="flex gap-3">
            <Button variant="ghost" onClick={() => setRemoveTarget(null)} className="flex-1">
              Vazgeç
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmRemove()}
              loading={removing}
              className="flex-1"
            >
              Kaldır
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
        active
          ? 'bg-primary text-white border-primary'
          : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
      )}
    >
      {label}
    </button>
  );
}

// ─── Kayıt formu ─────────────────────────────────────────────────────────────

function WaitlistFormModal({
  open,
  businessId,
  onClose,
  onCreated,
}: {
  open: boolean;
  businessId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const qc = useQueryClient();
  const today = formatLocalDate(new Date());

  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(addDays(today, 14));
  const [earliestTime, setEarliestTime] = useState('');
  const [latestTime, setLatestTime] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [picked, setPicked] = useState<DirectoryCustomer | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [saveToCustomers, setSaveToCustomers] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) return;
    setServiceId('');
    setStaffId('');
    setFromDate(today);
    setToDate(addDays(today, 14));
    setEarliestTime('');
    setLatestTime('');
    setCustomerQuery('');
    setPicked(null);
    setGuestName('');
    setGuestPhone('');
    setSaveToCustomers(false);
    setNote('');
    setError('');
  }, [open, today]);

  const servicesQuery = useQuery({
    queryKey: ['business-waitlist-services', businessId],
    queryFn: () =>
      api.get<{ data: BusinessService[] }>(`/api/businesses/${businessId}/services`).then(unwrap),
    enabled: open,
  });

  const staffQuery = useQuery({
    queryKey: ['business-waitlist-staff', businessId],
    queryFn: () =>
      api.get<{ data: BusinessStaff[] }>(`/api/businesses/${businessId}/staff/manage`).then(unwrap),
    enabled: open,
  });

  const term = customerQuery.trim();
  const { data: directory, isFetching: searching } = useQuery({
    queryKey: ['business-waitlist-customer-search', businessId, term],
    queryFn: () =>
      api
        .get<{ data: { customers: DirectoryCustomer[] } }>(
          `/api/businesses/${businessId}/customers`,
          { params: { search: term, limit: 10 } },
        )
        .then(unwrap),
    enabled: open && !picked && term.length > 1,
  });

  const services = servicesQuery.data ?? [];
  const activeStaff = useMemo(
    () => (staffQuery.data ?? []).filter((member) => member.isActive !== false),
    [staffQuery.data],
  );

  const submit = async () => {
    if (!serviceId) {
      setError('Bir hizmet seçin.');
      return;
    }
    if (!fromDate || !toDate) {
      setError('Tarih aralığı zorunludur.');
      return;
    }
    if (toDate < fromDate) {
      setError('Bitiş tarihi başlangıçtan önce olamaz.');
      return;
    }
    if (earliestTime && latestTime && latestTime <= earliestTime) {
      setError('Saat penceresinin bitişi başlangıçtan sonra olmalıdır.');
      return;
    }
    if (!picked && !guestPhone.trim()) {
      setError(
        'Kayıtlı bir müşteri seçin veya telefon girin: yer açıldığında haber verilemezse kayıt işe yaramaz.',
      );
      return;
    }
    if (!picked && !guestName.trim()) {
      setError('Misafir kayıt için ad soyad girin.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/waitlist`, {
        serviceId,
        staffId: staffId || null,
        ...(picked
          ? { manualCustomerId: picked.id }
          : {
              guestName: guestName.trim(),
              guestPhone: guestPhone.trim(),
              saveToCustomers,
            }),
        // Tarihler gün bazında karşılaştırılır; gün ortası gönderilerek saat
        // dilimi kaymasının günü değiştirmesi engellenir.
        fromDate: combineIstanbulDateTime(fromDate, '12:00'),
        toDate: combineIstanbulDateTime(toDate, '12:00'),
        earliestTime: earliestTime || null,
        latestTime: latestTime || null,
        note: note.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: ['business-waitlist', businessId] });
      onCreated();
    } catch (err) {
      setError(apiMessage(err, 'Bekleme kaydı eklenemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Bekleme Kaydı Ekle" size="md">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Hizmet</label>
            <select
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Hizmet seçin</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Personel</label>
            <select
              value={staffId}
              onChange={(event) => setStaffId(event.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Fark etmez</option>
              {activeStaff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.firstName} {member.lastName}
                </option>
              ))}
            </select>
            <p className="text-xs text-ink-dim mt-1.5">
              Personel seçilirse yalnızca o personelin boşalan slotları teklif edilir.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Başlangıç tarihi</label>
            <DateField
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">Bitiş tarihi</label>
            <DateField
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">
              En erken saat (isteğe bağlı)
            </label>
            <input
              type="time"
              value={earliestTime}
              onChange={(event) => setEarliestTime(event.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-dim mb-1">
              En geç saat (isteğe bağlı)
            </label>
            <input
              type="time"
              value={latestTime}
              onChange={(event) => setLatestTime(event.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
            />
          </div>
        </div>
        <p className="text-xs text-ink-dim leading-5">
          Saat penceresi boş bırakılırsa aralıktaki her saat kabul edilir.
        </p>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Müşteri</label>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800 mb-3">
            <strong>Müşteri seçimi veya telefon zorunludur.</strong> Yer açıldığında haber
            verilemeyecek bir kaydı sunucu kabul etmez.
          </div>

          {picked ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-primary-100 p-3">
              <span className="min-w-0 text-sm font-semibold text-primary truncate">
                {personName(picked)}
                {picked.phone ? ` · ${picked.phone}` : ''}
                {picked.linkedUser ? ' · Kayıtlı kullanıcı' : ''}
              </span>
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="shrink-0 text-xs font-semibold text-ink-dim hover:text-danger"
              >
                Değiştir
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <Input
                icon={<Search size={16} />}
                placeholder="Müşteri defterinde ara (isim veya telefon)"
                value={customerQuery}
                onChange={(event) => setCustomerQuery(event.target.value)}
              />
              {term.length > 1 && (
                <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
                  {searching && !directory ? (
                    <p className="p-3 text-sm text-ink-dim">Aranıyor...</p>
                  ) : (directory?.customers ?? []).length === 0 ? (
                    <p className="p-3 text-sm text-ink-dim">Eşleşen müşteri yok.</p>
                  ) : (
                    (directory?.customers ?? []).map((customer) => (
                      <button
                        key={customer.id}
                        type="button"
                        onClick={() => {
                          setPicked(customer);
                          setCustomerQuery('');
                        }}
                        className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-surface-low"
                      >
                        <span className="min-w-0 truncate">{personName(customer)}</span>
                        <span className="shrink-0 text-xs text-ink-dim">
                          {customer.phone ?? '—'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
              <p className="text-xs text-ink-dim">Defterde yoksa misafir bilgilerini gir:</p>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Ad Soyad"
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                  placeholder="Ayşe Yılmaz"
                />
                <Input
                  label="Telefon"
                  value={guestPhone}
                  onChange={(event) => setGuestPhone(event.target.value)}
                  placeholder="+90 5XX XXX XX XX"
                />
              </div>

              {/* Yalnızca defterden seçim yapılmamışken görünür; zaten kayıtlı
                  birini seçtiyse kutucuk anlamsız olurdu. */}
              <label className="flex items-start gap-2 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={saveToCustomers}
                  onChange={(event) => setSaveToCustomers(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border-soft text-primary focus:ring-primary/30"
                />
                <span>
                  Müşteri defterine de ekle
                  <span className="block text-xs text-ink-dim">
                    Aynı telefon defterde varsa yeni kayıt açılmaz, mevcut müşteriye bağlanır.
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-1.5">
            Not (isteğe bağlı)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none resize-none"
          />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Vazgeç
          </Button>
          <Button onClick={() => void submit()} loading={saving} className="flex-1">
            Sıraya Ekle
          </Button>
        </div>
      </div>
    </Modal>
  );
}
