'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, DollarSign, Users, TrendingUp, Check, X, Zap } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice } from '@/lib/utils';
import { formatIstanbulDate, formatIstanbulTime, formatLocalDate } from '@/lib/local-date';
import { appointmentServiceNames } from '@/lib/appointment-display';

interface Stats {
  todayAppointments: number;
  todayRevenue: number;
  monthRevenue: number;
  totalCustomers: number;
}

export default function TodayPage() {
  const { data: business, summary, staffId } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const queryClient = useQueryClient();
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  // Bugün ekranı herkese açık; içindeki bölümler tek tek yetkiye bağlı.
  const canSeeStats = can(PERMISSIONS.REPORTS_VIEW_OWN);
  const canSeeAppointments = can(PERMISSIONS.APPOINTMENTS_VIEW_OWN);
  const canManageAppointments = can(PERMISSIONS.APPOINTMENTS_MANAGE_OWN);

  // mine=true → owner/staff sadece kendi randevu istatistiklerini görür.
  const { data: stats, isLoading } = useQuery({
    queryKey: ['business-stats', business?.id, 'mine'],
    queryFn: () => api.get<{ data: Stats }>(`/api/businesses/${business!.id}/stats?mine=true`).then(unwrap),
    enabled: !!business && canSeeStats,
  });

  const { data: staffProfiles } = useQuery({
    queryKey: ['business-staff-autoconfirm', business?.id],
    queryFn: () => api.get<{ data: Array<{ id: string; autoConfirmAppointments?: boolean }> }>(`/api/businesses/${business!.id}/staff/manage`).then(unwrap),
    enabled: !!business,
  });
  const ownStaff = staffProfiles?.find((staff) => staff.id === staffId) ?? staffProfiles?.[0];

  useEffect(() => {
    const value = ownStaff?.autoConfirmAppointments;
    if (value !== undefined) setAutoConfirm(Boolean(value));
  }, [ownStaff?.autoConfirmAppointments]);

  const toggleAutoConfirm = async () => {
    if (!business || !ownStaff?.id) return;
    const next = !autoConfirm;
    setAutoConfirm(next);
    setAutoSaving(true);
    setActionError('');
    try {
      await api.patch(`/api/businesses/${business.id}/staff/${ownStaff.id}/auto-confirm`, { autoConfirmAppointments: next });
      await queryClient.invalidateQueries({ queryKey: ['business-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['business-staff-autoconfirm'] });
    } catch (error: any) {
      setAutoConfirm(!next);
      setActionError(error?.response?.data?.message ?? 'Otomatik onay güncellenemedi.');
    } finally {
      setAutoSaving(false);
    }
  };

  const today = formatIstanbulDate(new Date(), {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="p-6 sm:p-8 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Bugün</h1>
          <p className="text-sm text-ink-dim mt-1">{today}</p>
        </div>
      </div>

      {summary?.isApproved === false && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
          <span className="mt-1.5 h-2 w-2 rounded-full bg-amber-500 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-amber-900">İşletmen onay bekliyor</p>
            <p className="text-sm text-amber-800 mt-0.5 leading-relaxed">
              Hesabını şimdiden kurabilirsin (hizmet, personel, çalışma saatleri). Ekibimiz onayladıktan sonra işletmen aramada görünür ve müşteriler randevu alabilir.
            </p>
          </div>
        </div>
      )}

      {canSeeStats && (
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          icon={<Calendar size={18} />}
          label="Bugünkü Randevu"
          value={isLoading ? '—' : String(stats?.todayAppointments ?? 0)}
          color="primary"
        />
        <StatCard
          icon={<DollarSign size={18} />}
          label="Bugünkü Gelir"
          value={isLoading ? '—' : formatPrice(stats?.todayRevenue ?? 0)}
          color="success"
        />
        <StatCard
          icon={<TrendingUp size={18} />}
          label="Aylık Gelir"
          value={isLoading ? '—' : formatPrice(stats?.monthRevenue ?? 0)}
          color="warning"
        />
        <StatCard
          icon={<Users size={18} />}
          label="Toplam Müşteri"
          value={isLoading ? '—' : String(stats?.totalCustomers ?? 0)}
          color="info"
        />
      </div>
      )}

      <div className={`mb-6 flex items-center gap-4 rounded-xl border p-4 ${autoConfirm ? 'border-emerald-200 bg-emerald-50' : 'border-border-soft bg-white'}`}>
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${autoConfirm ? 'bg-emerald-600 text-white' : 'bg-primary-100 text-primary'}`}><Zap size={18} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Otomatik Onay (Bana Ozel)</p>
          <p className="mt-0.5 text-xs text-ink-dim">{autoConfirm ? 'Size atanan yeni randevular dogrudan onaylaniyor.' : 'Size atanan yeni randevular manuel onay bekliyor.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={autoConfirm} disabled={autoSaving || !ownStaff?.id} onClick={() => void toggleAutoConfirm()} className={`relative h-6 w-11 shrink-0 overflow-hidden rounded-full transition-colors disabled:opacity-50 ${autoConfirm ? 'bg-emerald-600' : 'bg-slate-300'}`}>
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${autoConfirm ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      </div>
      {actionError && <p className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{actionError}</p>}

      {canSeeAppointments && (
        <>
          <div className="mb-6 bg-white rounded-xl border border-border-soft p-6">
            <h2 className="font-semibold mb-4">Onay Bekleyenler</h2>
            <PendingAppointments
              businessId={business?.id}
              canAct={canManageAppointments}
              onError={setActionError}
            />
          </div>

          <div className="bg-white rounded-xl border border-border-soft p-6">
            <h2 className="font-semibold mb-4">Yaklaşan Randevular</h2>
            <UpcomingAppointments businessId={business?.id} />
          </div>
        </>
      )}
    </div>
  );
}

function PendingAppointments({ businessId, canAct, onError }: { businessId?: string; canAct: boolean; onError: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [processingId, setProcessingId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['business-pending', businessId, 'mine'],
    queryFn: () => api.get<{ data: any }>(`/api/businesses/${businessId}/appointments`, { params: { status: 'PENDING', mine: 'true', limit: 10 } }).then(unwrap),
    enabled: !!businessId,
  });
  const items = Array.isArray(data) ? data : data?.items ?? [];

  const act = async (appointmentId: string, action: 'confirm' | 'cancel') => {
    setProcessingId(appointmentId);
    onError('');
    try {
      if (action === 'confirm') await api.put(`/api/appointments/${appointmentId}/confirm`);
      else await api.put(`/api/appointments/${appointmentId}/cancel`, { cancellationReason: 'İşletme tarafından reddedildi' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['business-pending', businessId] }),
        queryClient.invalidateQueries({ queryKey: ['business-calendar', businessId] }),
        queryClient.invalidateQueries({ queryKey: ['business-stats', businessId] }),
      ]);
    } catch (error: any) {
      onError(error?.response?.data?.message ?? 'Randevu işlemi tamamlanamadı.');
    } finally {
      setProcessingId(null);
    }
  };

  if (isLoading) return <div className="space-y-2">{[...Array(2)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>;
  if (!items.length) return <p className="text-sm text-ink-dim">Onay bekleyen randevu yok.</p>;
  return <div className="divide-y divide-border-soft">{items.map((appointment: any) => (
    <div key={appointment.id} className="flex flex-wrap items-center gap-3 py-3">
      <div className="w-14 shrink-0 font-semibold text-primary">{formatIstanbulTime(appointment.startTime)}</div>
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{appointment.customer?.firstName ?? appointment.walkInName ?? 'Müşteri'} {appointment.customer?.lastName ?? ''}</p><p className="text-xs text-ink-dim">{appointmentServiceNames(appointment, ' + ')} · {appointment.staff?.firstName}</p></div>
      {canAct && (
        <>
          <button title="Onayla" disabled={processingId === appointment.id} onClick={() => void act(appointment.id, 'confirm')} className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-100 text-emerald-700 disabled:opacity-50"><Check size={17} /></button>
          <button title="Reddet" disabled={processingId === appointment.id} onClick={() => void act(appointment.id, 'cancel')} className="grid h-9 w-9 place-items-center rounded-lg bg-rose-100 text-rose-700 disabled:opacity-50"><X size={17} /></button>
        </>
      )}
    </div>
  ))}</div>;
}

function StatCard({
  icon, label, value, color,
}: { icon: React.ReactNode; label: string; value: string; color: 'primary' | 'success' | 'warning' | 'info' }) {
  const colorClasses = {
    primary: 'bg-primary-100 text-primary',
    success: 'bg-emerald-100 text-emerald-700',
    warning: 'bg-amber-100 text-amber-700',
    info: 'bg-blue-100 text-blue-700',
  }[color];
  return (
    <div className="bg-white rounded-xl border border-border-soft p-5">
      <div className={`w-9 h-9 rounded-lg grid place-items-center mb-3 ${colorClasses}`}>
        {icon}
      </div>
      <p className="text-xs text-ink-dim">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}

function UpcomingAppointments({ businessId }: { businessId?: string }) {
  const today = formatLocalDate(new Date());
  // mine=true → "Yaklaşan Randevular" kişisel queue, başka staff'in randevuları gözükmesin.
  const { data, isLoading } = useQuery({
    queryKey: ['business-calendar', businessId, today, 'mine'],
    queryFn: () =>
      api
        .get<{ data: any }>(`/api/businesses/${businessId}/appointments`, {
          params: { date: today, mine: 'true' },
        })
        .then(unwrap)
        .catch(() => []),
    enabled: !!businessId,
  });

  if (isLoading) return <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>;
  const items = Array.isArray(data) ? data : data?.items ?? [];

  const now = new Date();
  const upcoming = items
    .filter((a: any) => {
      const status = String(a.status ?? '').toUpperCase();
      return (
        new Date(a.startTime) > now &&
        (status === 'PENDING' || status === 'CONFIRMED')
      );
    })
    .sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  if (upcoming.length === 0) return <p className="text-sm text-ink-dim">Bugün için bekleyen randevu yok.</p>;

  return (
    <div className="divide-y divide-border-soft">
      {upcoming.slice(0, 6).map((a: any) => {
        return (
          <div key={a.id} className="py-3 flex items-center gap-4">
            <div className="text-center w-14 shrink-0">
              <div className="text-lg font-semibold text-primary">
                {formatIstanbulTime(a.startTime)}
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm">
                {a.customer?.firstName} {a.customer?.lastName}
              </p>
              <p className="text-xs text-ink-dim">
                {appointmentServiceNames(a, ' + ')} · {a.staff?.firstName} {a.staff?.lastName}
              </p>
            </div>
            <span className="text-sm font-semibold">{formatPrice(a.totalPrice)}</span>
          </div>
        );
      })}
    </div>
  );
}
