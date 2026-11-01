'use client';
/**
 * Entegrasyonlar
 *
 * Mobil paneldeki `entegrasyonlar.tsx` ekranının web karşılığı. Aynı uçları
 * kullanır, yeni alan eklemez:
 *  - Randevu otomatik onayı (personele özel)
 *  - WhatsApp onay / hatırlatma mesajları (işletme geneli, yalnızca sahip)
 *  - Google Takvim bağlantısı
 *
 * Otomatik onay kişiye özeldir: oturum açan kullanıcının kendi personel kaydı
 * üzerinde çalışır, bu yüzden `staff/manage` listesinden kendi kaydı bulunur.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { useAuthStore } from '@/stores/auth.store';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Bell, Calendar, Check, Smartphone } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';

interface CalendarStatus {
  connected: boolean;
  email?: string | null;
}

interface StaffRecord {
  id: string;
  userId?: string | null;
  autoConfirmAppointments?: boolean;
}

/** Erişilebilir aç/kapa anahtarı — web'de ortak bir Switch bileşeni yok. */
function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        checked ? 'bg-primary' : 'bg-border-soft',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

function Row({
  icon,
  title,
  subtitle,
  right,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  right: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={cn('flex items-center gap-3 p-4', disabled && 'opacity-55')}>
      <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-ink-dim mt-0.5">{subtitle}</p>
      </div>
      {right}
    </div>
  );
}

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const { summary, isLoading } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const userId = useAuthStore((s) => s.user?.id);
  const businessId = summary?.id;

  const [autoConfirm, setAutoConfirm] = useState(false);
  const [whatsappConfirmation, setWhatsappConfirmation] = useState(false);
  const [whatsappReminder, setWhatsappReminder] = useState(false);
  const [checkoutReminder, setCheckoutReminder] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Kendi personel kaydı: otomatik onay işletme geneli değil, kişiye özeldir.
  const staffQuery = useQuery({
    queryKey: ['business-staff-me', businessId],
    queryFn: () =>
      api.get<{ data: StaffRecord[] }>(`/api/businesses/${businessId}/staff/manage`).then(unwrap),
    enabled: !!businessId,
  });

  const myStaff = useMemo(
    () => (staffQuery.data ?? []).find((member) => member.userId === userId) ?? null,
    [staffQuery.data, userId],
  );

  const calendarQuery = useQuery({
    queryKey: ['biz-calendar-status', businessId],
    queryFn: () =>
      api
        .get<{ data: CalendarStatus }>('/api/calendar/google/status', { params: { businessId } })
        .then(unwrap),
    enabled: !!businessId,
    retry: false,
  });

  useEffect(() => {
    if (myStaff?.autoConfirmAppointments !== undefined) {
      setAutoConfirm(myStaff.autoConfirmAppointments === true);
    }
  }, [myStaff?.autoConfirmAppointments]);

  useEffect(() => {
    setWhatsappConfirmation(summary?.whatsappConfirmationEnabled === true);
    setWhatsappReminder(summary?.whatsappReminderEnabled === true);
    setCheckoutReminder(summary?.checkoutReminderEnabled !== false);
  }, [summary?.whatsappConfirmationEnabled, summary?.whatsappReminderEnabled, summary?.checkoutReminderEnabled]);

  // Google dönüşünde callback `?googleCalendar=...` ekler; durumu tazeleyip bildir.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('googleCalendar');
    if (!status) return;
    setNotice(
      status === 'success' ? 'Google Takvim bağlandı.' : 'Google Takvim bağlantısı tamamlanamadı.',
    );
    void calendarQuery.refetch();
    window.history.replaceState({}, '', window.location.pathname);
    // Yalnızca ilk yüklemede çalışır; sorgu nesnesi bağımlılığa alınmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAutoConfirm = async (next: boolean) => {
    if (!businessId || !myStaff) {
      setError('Personel profili bulunamadı.');
      return;
    }
    setAutoConfirm(next);
    setSaving('autoConfirm');
    setError(null);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${myStaff.id}/auto-confirm`, {
        autoConfirmAppointments: next,
      });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
    } catch (err) {
      setAutoConfirm(!next);
      setError(apiMessage(err, 'Otomatik onay güncellenemedi.'));
    } finally {
      setSaving(null);
    }
  };

  const toggleBusinessSetting = async (
    key: 'whatsappConfirmationEnabled' | 'whatsappReminderEnabled' | 'checkoutReminderEnabled',
    next: boolean,
  ) => {
    if (!businessId) return;
    const setter =
      key === 'whatsappConfirmationEnabled'
        ? setWhatsappConfirmation
        : key === 'whatsappReminderEnabled'
        ? setWhatsappReminder
        : setCheckoutReminder;
    setter(next);
    setSaving(key);
    setError(null);
    try {
      await api.put(`/api/businesses/${businessId}`, { [key]: next });
      await qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
    } catch (err) {
      setter(!next);
      setError(apiMessage(err, 'Ayar kaydedilemedi.'));
    } finally {
      setSaving(null);
    }
  };

  const connectCalendar = async () => {
    if (!businessId) return;
    setSaving('calendar');
    setError(null);
    try {
      const res = await api.post<{ data: { authUrl: string } }>('/api/calendar/google/auth-url', {
        businessId,
        returnUrl: `${window.location.origin}/business-panel/integrations`,
      });
      const url = unwrap(res)?.authUrl;
      if (url) window.location.href = url;
    } catch (err) {
      setError(apiMessage(err, 'Takvim bağlantısı başlatılamadı.'));
    } finally {
      setSaving(null);
    }
  };

  const disconnectCalendar = async () => {
    if (!businessId) return;
    if (!window.confirm('Google Takvim bağlantısı kaldırılsın mı?')) return;
    setSaving('calendar');
    setError(null);
    try {
      await api.delete('/api/calendar/google', { data: { businessId } });
      await calendarQuery.refetch();
    } catch (err) {
      setError(apiMessage(err, 'Bağlantı kaldırılamadı.'));
    } finally {
      setSaving(null);
    }
  };

  // WhatsApp yalnızca onaylı işletmelerde ve ayar yetkisi olanda açılır.
  const whatsappAvailable = can(PERMISSIONS.SETTINGS_MANAGE) && summary?.isApproved === true;
  const calendar = calendarQuery.data;
  const busy = saving !== null;

  if (isLoading) {
    return (
      <div className="p-6 sm:p-8 max-w-3xl">
        <Skeleton className="h-10 w-56 mb-6" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 max-w-3xl">
      <PanelHeader
        title="Entegrasyonlar"
        subtitle="Otomatik onay, mesaj bildirimleri ve takvim bağlantısı tek yerde"
      />

      {notice && (
        <div className="mb-4 rounded-lg border border-border-soft bg-surface-low px-4 py-3 text-sm">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      <p className="text-xs font-bold text-ink-dim tracking-wide mb-2">RANDEVU</p>
      <div className="bg-white rounded-xl border border-border-soft overflow-hidden divide-y divide-border-soft">
        <Row
          icon={<Check size={18} />}
          title="Randevuları otomatik onayla"
          subtitle="Sana alınan randevular onay beklemeden onaylanır"
          right={
            <Toggle
              label="Randevuları otomatik onayla"
              checked={autoConfirm}
              onChange={(next) => void toggleAutoConfirm(next)}
              disabled={busy || staffQuery.isLoading || !myStaff}
            />
          }
        />
        <Row
          icon={<Bell size={18} />}
          title="Randevu sonrası bildirimi"
          subtitle="Randevu bittiğinde adisyon/tahsilat almayı hatırlatan bildirim gönderilir"
          right={
            <Toggle
              label="Randevu sonrası bildirimi"
              checked={checkoutReminder}
              onChange={(next) => void toggleBusinessSetting('checkoutReminderEnabled', next)}
              disabled={busy || !can(PERMISSIONS.SETTINGS_MANAGE)}
            />
          }
        />
      </div>
      {!staffQuery.isLoading && !myStaff && (
        <p className="text-xs text-ink-dim mt-2">
          Bu hesaba bağlı bir personel kaydı bulunamadı, otomatik onay ayarlanamıyor.
        </p>
      )}

      <p className="text-xs font-bold text-ink-dim tracking-wide mt-6 mb-2">MESAJ BİLDİRİMLERİ</p>
      <div className="bg-white rounded-xl border border-border-soft overflow-hidden divide-y divide-border-soft">
        <Row
          icon={<Smartphone size={18} />}
          title="Randevu onay mesajı"
          subtitle="Randevu onaylandığında müşteriye WhatsApp mesajı gönderilir"
          disabled={!whatsappAvailable}
          right={
            <Toggle
              label="Randevu onay mesajı"
              checked={whatsappConfirmation}
              onChange={(next) => void toggleBusinessSetting('whatsappConfirmationEnabled', next)}
              disabled={!whatsappAvailable || busy}
            />
          }
        />
        <Row
          icon={<Bell size={18} />}
          title="Randevu hatırlatma mesajı"
          subtitle="Randevudan önce müşteriye hatırlatma gönderilir"
          disabled={!whatsappAvailable}
          right={
            <Toggle
              label="Randevu hatırlatma mesajı"
              checked={whatsappReminder}
              onChange={(next) => void toggleBusinessSetting('whatsappReminderEnabled', next)}
              disabled={!whatsappAvailable || busy}
            />
          }
        />
      </div>
      {!whatsappAvailable && (
        <p className="text-xs text-ink-dim mt-2 leading-relaxed">
          Mesaj bildirimleri için işletmenizin onaylı olması ve aktif aboneliğinizin bulunması
          gerekir.
        </p>
      )}

      <p className="text-xs font-bold text-ink-dim tracking-wide mt-6 mb-2">TAKVİM</p>
      <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
        <Row
          icon={<Calendar size={18} />}
          title="Google Takvim"
          subtitle={
            calendar?.connected
              ? `Bağlı${calendar.email ? ` · ${calendar.email}` : ''}`
              : 'Randevularınız Google Takvim’e aktarılsın'
          }
          right={
            <Button
              size="sm"
              variant={calendar?.connected ? 'outline' : 'primary'}
              loading={saving === 'calendar'}
              disabled={busy || calendarQuery.isLoading}
              onClick={() =>
                calendar?.connected ? void disconnectCalendar() : void connectCalendar()
              }
            >
              {calendar?.connected ? 'Kaldır' : 'Bağla'}
            </Button>
          }
        />
      </div>
    </div>
  );
}
