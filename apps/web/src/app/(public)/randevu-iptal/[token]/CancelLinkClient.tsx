'use client';

import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { formatIstanbulDate, formatIstanbulTime } from '@/lib/local-date';

// API sözleşmesi: GET/POST /api/appointments/cancel-link/:token (auth yok).
// Bu sayfa WhatsApp/SMS/e-postadaki bağlantıdan açılır; giriş gerektirmez.
type CancelReason = 'ok' | 'too_late' | 'past' | 'already_cancelled' | 'not_cancellable';

interface CancelLinkData {
  canCancel: boolean;
  reason: CancelReason;
  minutesUntilStart: number;
  minHours?: number;
  /** Yalnızca POST yanıtında: iptali bu istek yaptı mı (idempotent "zaten iptal" → false). */
  cancelledByThisRequest?: boolean;
  appointment: {
    businessName: string;
    businessPhone: string | null;
    businessSlug: string;
    serviceNames: string[];
    staffName: string;
    startTime: string;
    customerFirstName: string;
  };
}

type ViewState =
  | { kind: 'loading' }
  | { kind: 'invalid' } // 404: bağlantı geçersiz/süresi dolmuş — randevu bilgisi YOK (varlık sızdırmamak için)
  | { kind: 'error'; message: string } // ağ/sunucu hatası — tekrar denenebilir
  | { kind: 'ready'; data: CancelLinkData; justCancelled: boolean };

// Sunucu tarafı limit 300; aynı sınırı istemcide de uyguluyoruz ki 400 yemeyelim.
const REASON_MAX = 300;

function describeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 429) {
      return 'Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.';
    }
    const msg = (error.response?.data as { message?: string } | undefined)?.message;
    if (msg) return msg;
    if (!error.response) {
      return 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
    }
  }
  return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
}

/** Telefonu tel: bağlantısına uygun hale getirir (boşluk/parantez temizliği). */
function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <div className={last ? 'py-2' : 'border-b border-border py-2'}>
      <dt className="text-xs uppercase tracking-wide text-ink-dim">{label}</dt>
      <dd className="mt-0.5 text-base font-medium text-ink">{value}</dd>
    </div>
  );
}

function AppointmentSummary({ a }: { a: CancelLinkData['appointment'] }) {
  const dateStr = formatIstanbulDate(a.startTime, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = formatIstanbulTime(a.startTime);
  return (
    <dl className="rounded-2xl border border-border bg-white p-5 text-left">
      <Row label="İşletme" value={a.businessName} />
      <Row label="Hizmet" value={a.serviceNames.length ? a.serviceNames.join(', ') : '—'} />
      <Row label="Personel" value={a.staffName} />
      <Row label="Tarih" value={dateStr} />
      <Row label="Saat" value={timeStr} last />
    </dl>
  );
}

function PhoneButton({ phone, variant = 'primary' }: { phone: string | null; variant?: 'primary' | 'secondary' }) {
  if (!phone) {
    return <p className="text-sm text-ink-dim">İşletmenin telefon numarası kayıtlı değil.</p>;
  }
  // Mobilde tek dokunuşla arama: büyük dokunma hedefi (h-14).
  // secondary: yaninda "Yeni randevu al" gibi birincil bir eylem varken cerceveli.
  const look = variant === 'secondary'
    ? 'border border-primary bg-white text-primary hover:bg-primary/5'
    : 'bg-primary text-white hover:bg-primary-700';
  return (
    <a
      href={telHref(phone)}
      className={`inline-flex h-14 w-full items-center justify-center rounded-lg px-7 text-base font-semibold ${look}`}
    >
      İşletmeyi ara: {phone}
    </a>
  );
}

export function CancelLinkClient({ token }: { token: string }): React.JSX.Element {
  const [state, setState] = useState<ViewState>({ kind: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const res = await api.get<{ data: CancelLinkData }>(
        `/api/appointments/cancel-link/${encodeURIComponent(token)}`,
      );
      setState({ kind: 'ready', data: res.data.data, justCancelled: false });
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        setState({ kind: 'invalid' });
        return;
      }
      setState({ kind: 'error', message: describeError(error) });
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = reason.trim() ? { reason: reason.trim() } : {};
      const res = await api.post<{ data: CancelLinkData }>(
        `/api/appointments/cancel-link/${encodeURIComponent(token)}`,
        body,
      );
      // Sunucu idempotent: randevu bu arada (örn. işletme tarafından) iptal edildiyse
      // 200 + already_cancelled döner; o durumda "iptal ettiniz" değil "zaten iptal" göster.
      setState({
        kind: 'ready',
        data: res.data.data,
        justCancelled: res.data.data.cancelledByThisRequest !== false,
      });
      setConfirming(false);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        // Sunucu 2 saat kuralını yeniden kontrol etti; sayfadaki durum eskimiş → yeniden yükle,
        // böylece "işletmeyi arayın" ekranı gösterilir.
        setSubmitError(describeError(error));
        setConfirming(false);
        await load();
        return;
      }
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        setState({ kind: 'invalid' });
        return;
      }
      setSubmitError(describeError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      {state.kind === 'loading' && (
        <div className="text-center" role="status" aria-live="polite">
          <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
          <h1 className="text-lg font-semibold text-ink">Randevu bilgisi yükleniyor</h1>
          <p className="mt-2 text-sm text-ink-dim">Lütfen bekleyin…</p>
        </div>
      )}

      {state.kind === 'error' && (
        <div className="text-center">
          <h1 className="text-2xl font-bold text-ink">Bir sorun oluştu</h1>
          <p className="mt-2 text-sm text-ink-dim">{state.message}</p>
          <Button className="mt-8" fullWidth size="lg" onClick={() => void load()}>
            Tekrar dene
          </Button>
        </div>
      )}

      {state.kind === 'invalid' && (
        <div className="text-center">
          <h1 className="text-2xl font-bold text-ink">Bağlantı geçersiz</h1>
          <p className="mt-2 text-sm text-ink-dim">
            Bu iptal bağlantısı geçersiz veya süresi dolmuş. Randevunuzu iptal etmek için lütfen
            işletmeyle iletişime geçin.
          </p>
        </div>
      )}

      {state.kind === 'ready' && (
        <ReadyView
          data={state.data}
          justCancelled={state.justCancelled}
          confirming={confirming}
          setConfirming={setConfirming}
          reason={reason}
          setReason={setReason}
          submitting={submitting}
          submitError={submitError}
          onSubmit={() => void submit()}
        />
      )}
    </div>
  );
}

interface ReadyViewProps {
  data: CancelLinkData;
  justCancelled: boolean;
  confirming: boolean;
  setConfirming: (v: boolean) => void;
  reason: string;
  setReason: (v: string) => void;
  submitting: boolean;
  submitError: string | null;
  onSubmit: () => void;
}

function ReadyView({
  data,
  justCancelled,
  confirming,
  setConfirming,
  reason,
  setReason,
  submitting,
  submitError,
  onSubmit,
}: ReadyViewProps) {
  const { appointment: a } = data;

  // Az önce bu sayfadan iptal edildi → başarı ekranı (already_cancelled'dan ayrı tutuyoruz
  // ki "zaten iptalmiş" değil "iptal ettiniz" mesajı görünsün).
  if (justCancelled) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-primary/10">
          <svg
            viewBox="0 0 24 24"
            className="h-8 w-8 text-primary"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-ink">Randevunuz iptal edildi</h1>
        <p className="mt-2 text-sm text-ink-dim">
          {a.businessName} bilgilendirildi. Dilerseniz hemen yeni bir randevu alabilirsiniz.
        </p>
        <div className="mt-8 space-y-3">
          {/* Birincil eylem: isletme profili — oradan yeni randevu alinir.
              Arama ikincil: musteri konusmak isterse. */}
          <a
            href={`/salon/${a.businessSlug}`}
            className="inline-flex h-14 w-full items-center justify-center rounded-lg bg-primary px-7 text-base font-semibold text-white hover:bg-primary-700"
          >
            Yeni randevu al
          </a>
          <PhoneButton phone={a.businessPhone} variant="secondary" />
        </div>
      </div>
    );
  }

  if (data.reason === 'already_cancelled') {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-bold text-ink">Bu randevu zaten iptal edilmiş</h1>
        <p className="mt-2 text-sm text-ink-dim">Yapmanız gereken başka bir işlem yok.</p>
        <div className="mt-6">
          <AppointmentSummary a={a} />
        </div>
      </div>
    );
  }

  if (data.reason === 'past') {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-bold text-ink">Randevu tarihi geçmiş</h1>
        <p className="mt-2 text-sm text-ink-dim">
          Geçmiş bir randevu bağlantı üzerinden iptal edilemez.
        </p>
        <div className="mt-6">
          <AppointmentSummary a={a} />
        </div>
      </div>
    );
  }

  if (data.reason === 'too_late' || data.reason === 'not_cancellable') {
    const tooLate = data.reason === 'too_late';
    return (
      <div className="text-center">
        <h1 className="text-2xl font-bold text-ink">
          {tooLate ? `Randevunuza ${data.minHours ?? 2} saatten az kaldı` : 'Bu randevu bağlantıdan iptal edilemiyor'}
        </h1>
        <p className="mt-2 text-sm text-ink-dim">
          {tooLate
            ? 'Bu aşamada iptal yalnızca işletme tarafından yapılabilir. Lütfen işletmeyi arayın.'
            : 'İptal için lütfen işletmeyle iletişime geçin.'}
        </p>
        <div className="mt-6">
          <PhoneButton phone={a.businessPhone} />
        </div>
        <div className="mt-6">
          <AppointmentSummary a={a} />
        </div>
      </div>
    );
  }

  // reason === 'ok' → iptal edilebilir
  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Merhaba {a.customerFirstName},</h1>
      <p className="mt-2 text-sm text-ink-dim">Aşağıdaki randevunuzu iptal etmek üzeresiniz.</p>
      <div className="mt-6">
        <AppointmentSummary a={a} />
      </div>

      {!confirming ? (
        <Button
          className="mt-8"
          variant="danger"
          fullWidth
          size="lg"
          onClick={() => setConfirming(true)}
        >
          Randevuyu İptal Et
        </Button>
      ) : (
        <div className="mt-8 rounded-2xl border border-danger/30 bg-danger/5 p-5">
          <h2 className="text-lg font-semibold text-ink">Emin misiniz?</h2>
          <p className="mt-1 text-sm text-ink-dim">Bu işlem geri alınamaz.</p>
          <label htmlFor="cancel-reason" className="mt-4 block text-sm font-medium text-ink-mid">
            İptal sebebi (isteğe bağlı)
          </label>
          <textarea
            id="cancel-reason"
            value={reason}
            maxLength={REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Örn. programım değişti"
            className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-dim focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <p className="mt-1 text-right text-xs text-ink-dim">
            {reason.length}/{REASON_MAX}
          </p>
          {submitError && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {submitError}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-3">
            <Button variant="danger" fullWidth size="lg" loading={submitting} onClick={onSubmit}>
              Evet, iptal et
            </Button>
            <Button
              variant="ghost"
              fullWidth
              size="lg"
              disabled={submitting}
              onClick={() => setConfirming(false)}
            >
              Vazgeç
            </Button>
          </div>
        </div>
      )}

      {submitError && !confirming && (
        <p className="mt-4 text-sm text-danger" role="alert">
          {submitError}
        </p>
      )}

      <p className="mt-6 text-center text-xs text-ink-dim">
        Randevu saatine {data.minHours ?? 2} saatten az kaldığında iptal yalnızca işletme üzerinden yapılabilir.
      </p>
    </div>
  );
}
