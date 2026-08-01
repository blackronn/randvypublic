'use client';
import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, AlertTriangle, RefreshCw, XCircle } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { canRenewSubscription } from '@/lib/subscription-policy';
import { LEGAL } from '@/lib/legal-info';
import { LegalDocumentLink } from '@/components/legal/LegalDocumentLink';
import { PaymentTrustBar } from '@/components/legal/PaymentTrustBar';
import { parsePaymentReturn, type PaymentCapabilities } from '@/lib/payment-checkout';

type SubStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'TRIALING';
type PlanKey = 'TEST_DAILY' | 'MONTHLY' | 'QUARTERLY' | 'BIANNUAL' | 'ANNUAL' | 'CUSTOM';
type SubscriptionSource = 'APPLE' | 'GOOGLE_PLAY' | 'IYZICO' | 'ADMIN_GRANT' | 'STRIPE' | 'TAMI';

interface Payment {
  id: string;
  amount: number;
  currency: string;
  method: 'CARD' | 'CASH';
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  paidAt: string | null;
  createdAt: string;
}

interface Subscription {
  id: string;
  plan: PlanKey;
  status: SubStatus;
  startDate: string;
  endDate: string;
  price: number;
  isRecurring: boolean;
  source: SubscriptionSource;
  nextChargeAt: string | null;
  lastPaymentFailedAt: string | null;
  lastPaymentFailureReason: string | null;
  payments: Payment[];
}

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

interface PlansResponse {
  plans: Plan[];
  provider: 'stripe' | 'tami' | 'iyzico';
  capabilities?: PaymentCapabilities;
}

type PaymentNotice = {
  kind: 'success' | 'warning' | 'error';
  title: string;
  message: string;
};

type VerifyPaymentResponse = {
  status: 'paid' | 'pending' | 'failed';
};

const PAYMENT_VERIFY_TIMEOUT_MS = 20_000;
const PAYMENT_VERIFY_INTERVAL_MS = 2_000;
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const STATUS_LABEL: Record<SubStatus, { label: string; cls: string }> = {
  ACTIVE:    { label: 'Aktif',         cls: 'bg-emerald-100 text-emerald-700' },
  TRIALING:  { label: 'Deneme',        cls: 'bg-amber-100 text-amber-700' },
  EXPIRED:   { label: 'Süresi Doldu',  cls: 'bg-red-100 text-red-700' },
  CANCELLED: { label: 'İptal Edildi',  cls: 'bg-gray-100 text-gray-700' },
};

const PLAN_LABEL: Record<PlanKey, string> = {
  TEST_DAILY: 'Günlük Test',
  MONTHLY: 'Aylık',
  QUARTERLY: '3 Aylık',
  BIANNUAL: '6 Aylık',
  ANNUAL: 'Yıllık',
  CUSTOM: 'Özel',
};

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
const fmtTL = (kurus: number) => `₺${(kurus / 100).toLocaleString('tr-TR')}`;
const fmtAmount = (amount: number, currency: string) => {
  const sym = currency.toUpperCase() === 'TRY' ? '₺' : currency.toUpperCase();
  return `${sym}${amount.toLocaleString('tr-TR')}`;
};
const daysBetween = (a: Date, b: Date) =>
  Math.ceil((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));

export default function SubscriptionPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const sp = useSearchParams();
  const router = useRouter();

  const [selectedPlan, setSelectedPlan] = useState<string>('QUARTERLY');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [paying, setPaying] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [agreementError, setAgreementError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState<PaymentNotice | null>(null);
  const handledPaymentAttempt = useRef<string | null>(null);

  useEffect(() => {
    setAgreementAccepted(false);
    setAgreementError('');
  }, [selectedPlan]);

  const { data: sub, isLoading } = useQuery({
    queryKey: ['business-subscription', business?.id],
    queryFn: () =>
      api
        .get<{ data: Subscription | null }>(`/api/businesses/${business!.id}/subscription`)
        .then(unwrap),
    enabled: !!business,
  });

  const { data: plansData } = useQuery({
    queryKey: ['subscription-plans', business?.id],
    queryFn: () =>
      api
        .get<{ data: PlansResponse }>(`/api/businesses/${business!.id}/subscription/plans`)
        .then(unwrap),
    enabled: !!business,
  });

  const plans = plansData?.plans ?? [];
  // Hosted payment donusu: iyzico sonucu kesinlesene kadar en fazla 20 saniye
  // boyunca sorgula; sonra success/failed veya halen pending bilgisini goster.
  useEffect(() => {
    if (!business) return;
    const parsed = parsePaymentReturn(`?${sp.toString()}`);
    if (!parsed?.attemptId || handledPaymentAttempt.current === parsed.attemptId) return;
    handledPaymentAttempt.current = parsed.attemptId;
    let cancelled = false;

    void (async () => {
      if (parsed.status === 'failed') {
        if (!cancelled) {
          setPaymentNotice({
            kind: 'error',
            title: 'Ödeme alınamadı',
            message: 'Kartınızdan tahsilat yapılamadı. Kart bilgilerinizi kontrol ederek veya farklı bir kartla tekrar deneyebilirsiniz.',
          });
        }
        router.replace('/business-panel/subscription');
        return;
      }

      setPaymentNotice({
        kind: 'warning',
        title: 'Ödemeniz kontrol ediliyor',
        message: 'iyzico onayı bekleniyor. Bu işlem 20 saniyeye kadar sürebilir; lütfen sayfayı kapatmayın.',
      });

      const deadline = Date.now() + PAYMENT_VERIFY_TIMEOUT_MS;
      let lastErrorMessage: string | undefined;

      while (!cancelled && Date.now() < deadline) {
        try {
          const response = await api.post<{ data: VerifyPaymentResponse }>(
            `/api/businesses/${business.id}/subscription/verify`,
            { attemptId: parsed.attemptId },
          );
          const status = response.data.data.status;
          lastErrorMessage = undefined;

          if (status === 'paid') {
            await qc.invalidateQueries({ queryKey: ['business-subscription', business.id] });
            if (!cancelled) setPaymentNotice({
              kind: 'success',
              title: 'Ödeme başarılı',
              message: 'Aboneliğiniz aktifleştirildi.',
            });
            router.replace('/business-panel/subscription');
            return;
          }

          if (status === 'failed') {
            if (!cancelled) setPaymentNotice({
              kind: 'error',
              title: 'Ödeme alınamadı',
              message: 'Kartınızdan tahsilat yapılamadı. Kart bilgilerinizi kontrol ederek veya farklı bir kartla tekrar deneyebilirsiniz.',
            });
            router.replace('/business-panel/subscription');
            return;
          }
        } catch (error: unknown) {
          const apiError = error as { response?: { data?: { message?: string } } };
          lastErrorMessage = apiError.response?.data?.message;
        }

        if (!cancelled && Date.now() < deadline) {
          await wait(PAYMENT_VERIFY_INTERVAL_MS);
        }
      }

      if (!cancelled) {
        setPaymentNotice({
          kind: 'warning',
          title: 'Ödeme kontrolü devam ediyor',
          message: lastErrorMessage
            ? `${lastErrorMessage} Yeniden ödeme yapmadan önce birkaç dakika sonra abonelik durumunuzu yenileyin.`
            : 'iyzico henüz kesin sonuç vermedi. Yeniden ödeme yapmayın; birkaç dakika sonra abonelik durumunuzu yenileyin.',
        });
        router.replace('/business-panel/subscription');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [business, sp, qc, router]);

  const daysLeft = sub ? daysBetween(new Date(sub.endDate), new Date()) : 0;
  const hasActiveAccess = !!sub && (sub.status === 'ACTIVE' || sub.status === 'TRIALING' || (sub.status === 'CANCELLED' && daysLeft > 0));
  const isExpiring = hasActiveAccess && !sub?.isRecurring && daysLeft <= 3 && daysLeft >= 0;
  // Satın alma güvenliği backend'de de uygulanır; bu yalnızca anlık UI geri bildirimidir.
  const isStoreManaged = hasActiveAccess && (sub?.source === 'APPLE' || sub?.source === 'GOOGLE_PLAY');
  const isGiftAccess = hasActiveAccess && sub?.source === 'ADMIN_GRANT';
  const isProviderRecurring = hasActiveAccess && sub?.isRecurring;
  const isCancelledIyzicoAccess = hasActiveAccess && sub?.source === 'IYZICO' && sub.status === 'CANCELLED';
  const selectedWebSource = plansData?.provider?.toUpperCase() as SubscriptionSource | undefined;
  const isDifferentPaymentSource = hasActiveAccess && !!sub && !!selectedWebSource && sub.source !== selectedWebSource;
  const showRenew = canRenewSubscription(sub) && !isStoreManaged && !isGiftAccess
    && !isDifferentPaymentSource && !isProviderRecurring && !isCancelledIyzicoAccess;

  const handleCancel = async () => {
    if (!business || cancelling) return;
    setCancelling(true);
    try {
      await api.post(`/api/businesses/${business.id}/subscription/cancel`);
      await qc.invalidateQueries({ queryKey: ['business-subscription', business.id] });
      setConfirmCancel(false);
    } catch {
      // sessiz
    } finally {
      setCancelling(false);
    }
  };

  const handleReactivate = async () => {
    if (!business || reactivating) return;
    setReactivating(true);
    try {
      await api.post(`/api/businesses/${business.id}/subscription/renew`);
      await qc.invalidateQueries({ queryKey: ['business-subscription', business.id] });
    } catch {
      // sessiz
    } finally {
      setReactivating(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!business || retryingPayment) return;
    setRetryingPayment(true);
    try {
      await api.post(`/api/businesses/${business.id}/subscription/retry-payment`);
      setPaymentNotice({
        kind: 'warning',
        title: 'Ödeme tekrar deneniyor',
        message: 'iyzico sonucu geldiğinde abonelik durumunuz otomatik güncellenecek.',
      });
      await qc.invalidateQueries({ queryKey: ['business-subscription', business.id] });
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { message?: string } } };
      setPaymentNotice({
        kind: 'error',
        title: 'Ödeme tekrar denenemedi',
        message: apiError.response?.data?.message ?? 'Lütfen daha sonra tekrar deneyin.',
      });
    } finally {
      setRetryingPayment(false);
    }
  };

  const handlePay = async () => {
    if (!business || paying) return;
    if (!agreementAccepted) {
      setAgreementError('Ödeme için abonelik sözleşmesini kabul etmelisiniz.');
      return;
    }
    setPaying(true);
    try {
      const res = await api.post<{ data: { checkoutUrl: string } }>(
        `/api/businesses/${business.id}/subscription/checkout`,
        {
          plan: selectedPlan,
          billingType: 'recurring',
          agreementAccepted: true,
          agreementVersion: LEGAL.versions.businessSubscription,
          // iyzico'dan donus once public ara sayfaya gelir. Ara sayfa localStorage
          // tokenini cookie ile tekrar esitleyip korumali abonelik sayfasina gecer.
          returnTarget: `${window.location.origin}/payment-return/iyzico`,
        },
      );
      window.location.assign(res.data.data.checkoutUrl);
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { message?: string } } };
      setPaymentNotice({
        kind: 'error',
        title: 'Ödeme başlatılamadı',
        message: apiError.response?.data?.message ?? 'Ödeme sayfası açılırken bir sorun oluştu. Lütfen tekrar deneyin.',
      });
      setPaying(false);
    }
  };

  const monthlyKurus = plans.find((p) => p.key === 'MONTHLY')?.amountKurus ?? 49900;

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader title="Abonelik" subtitle="Plan, ödeme geçmişi ve faturalandırma" />

      {paymentNotice && (
        <div className={cn(
          'mb-6 flex items-start gap-3 rounded-xl border p-4',
          paymentNotice.kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-900',
          paymentNotice.kind === 'warning' && 'border-amber-200 bg-amber-50 text-amber-900',
          paymentNotice.kind === 'error' && 'border-red-200 bg-red-50 text-red-900',
        )}>
          {paymentNotice.kind === 'success'
            ? <Check size={18} className="mt-0.5 shrink-0" />
            : paymentNotice.kind === 'warning'
              ? <RefreshCw size={18} className="mt-0.5 shrink-0 animate-spin" />
              : <AlertTriangle size={18} className="mt-0.5 shrink-0" />}
          <div className="flex-1">
            <p className="font-semibold">{paymentNotice.title}</p>
            <p className="mt-1 text-sm opacity-90">{paymentNotice.message}</p>
          </div>
          <button
            type="button"
            aria-label="Bildirimi kapat"
            onClick={() => setPaymentNotice(null)}
            className="rounded p-1 opacity-60 hover:opacity-100"
          >
            <XCircle size={17} />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Mevcut Durum */}
          {sub && (
            <div className="bg-white rounded-xl border border-border-soft p-5">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-xl font-bold">{PLAN_LABEL[sub.plan]} Plan</p>
                  {sub.isRecurring && (
                    <p className="text-xs text-primary mt-1 flex items-center gap-1">
                      <RefreshCw size={11} /> Otomatik yenileme aktif
                    </p>
                  )}
                </div>
                <span className={cn('text-xs font-semibold px-2.5 py-1 rounded-full', STATUS_LABEL[sub.status].cls)}>
                  {STATUS_LABEL[sub.status].label}
                </span>
              </div>

              {hasActiveAccess && (
                <div className="mb-4 rounded-xl border border-primary/15 bg-primary-50/40 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">Kalan abonelik süresi</p>
                  <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                    <p className={cn('text-3xl font-extrabold text-ink', daysLeft <= 3 && 'text-danger')}>
                      {daysLeft <= 0 ? 'Bugün bitiyor' : `${daysLeft} gün`}
                    </p>
                    <p className="text-sm text-ink-dim">
                      Bitiş: <span className="font-semibold text-ink">{fmtDate(sub.endDate)}</span>
                    </p>
                  </div>
                </div>
              )}

              {hasActiveAccess && (
                <div className="grid grid-cols-3 gap-2 text-center bg-surface-low rounded-lg p-3 mb-4">
                  <div>
                    <p className="text-xs text-ink-dim">Başlangıç</p>
                    <p className="text-sm font-semibold mt-0.5">{fmtDate(sub.startDate)}</p>
                  </div>
                  <div className="border-x border-border-soft">
                    <p className="text-xs text-ink-dim">{sub.status === 'CANCELLED' ? 'İptal Tarihi' : 'Bitiş'}</p>
                    <p className="text-sm font-semibold mt-0.5">{fmtDate(sub.endDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-dim">Kalan</p>
                    <p className={cn(
                      'text-sm font-semibold mt-0.5',
                      (isExpiring || sub.status === 'CANCELLED') && 'text-danger',
                    )}>
                      {daysLeft <= 0 ? 'Bugün' : `${daysLeft} gün`}
                    </p>
                  </div>
                </div>
              )}

              {sub.status === 'EXPIRED' && (
                <p className="text-sm text-danger text-center">
                  Aboneliğiniz {fmtDate(sub.endDate)} tarihinde sona erdi.
                </p>
              )}

              {sub.isRecurring && sub.status === 'ACTIVE' && (
                <div className="flex items-start gap-2 bg-emerald-50 rounded-lg p-3 text-sm text-emerald-900 mb-3">
                  <Check size={14} className="mt-0.5 shrink-0" />
                  <span>{fmtDate(sub.nextChargeAt ?? sub.endDate)} tarihinde otomatik olarak yenilenecek.</span>
                </div>
              )}

              {sub.source === 'IYZICO' && sub.lastPaymentFailedAt && sub.status !== 'CANCELLED' && (
                <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold">Son otomatik ödeme alınamadı</p>
                      <p className="mt-1 text-xs opacity-90">
                        {sub.lastPaymentFailureReason ?? 'Kartınızı kontrol edip ödemeyi yeniden deneyebilirsiniz.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRetryPayment}
                    loading={retryingPayment}
                    className="mt-3 border-red-200 text-danger hover:bg-red-100"
                  >
                    <RefreshCw size={14} /> Ödemeyi Tekrar Dene
                  </Button>
                </div>
              )}

              {sub.status === 'CANCELLED' && daysLeft > 0 && (
                <div className="flex items-start gap-2 bg-amber-50 rounded-lg p-3 text-sm text-amber-900 mb-3">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>Abonelik iptal edildi. {fmtDate(sub.endDate)} tarihine kadar erişiminiz devam ediyor.</span>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {sub.status === 'ACTIVE' && (sub.source === 'IYZICO' || sub.source === 'STRIPE') && sub.isRecurring && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmCancel(true)}
                    className="text-danger border-red-200 hover:bg-red-50"
                  >
                    <XCircle size={14} /> Aboneliği İptal Et
                  </Button>
                )}
                {sub.status === 'CANCELLED' && sub.source === 'STRIPE' && daysLeft > 0 && (
                  <Button size="sm" onClick={handleReactivate} loading={reactivating}>
                    <RefreshCw size={14} /> Yeniden Aktifleştir
                  </Button>
                )}
              </div>

              {isStoreManaged && (
                <div className="mt-3 rounded-lg border border-border-soft bg-surface-low p-3">
                  <p className="text-sm font-semibold text-ink">
                    Ödeme {sub.source === 'APPLE' ? 'Apple' : 'Google Play'} tarafından yönetiliyor
                  </p>
                  <p className="mt-1 text-sm text-ink-dim">
                    Plan değişikliği ve iptal işlemlerini mağaza abonelikleri ekranından yapabilirsiniz.
                  </p>
                </div>
              )}
              {hasActiveAccess && sub.source === 'ADMIN_GRANT' && (
                <div className="mt-3 rounded-lg border border-primary/20 bg-primary-50/40 p-3">
                  <p className="text-sm font-semibold text-primary">Hediye abonelik</p>
                  <p className="mt-1 text-sm text-ink-dim">Bu süre Randvy tarafından tanımlandı ve otomatik yenilenmez.</p>
                </div>
              )}
            </div>
          )}

          {/* Bitiş yaklaşıyor uyarısı */}
          {isExpiring && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0" />
              <p className="text-sm text-amber-900">
                Aboneliğin <strong>{daysLeft} gün</strong> içinde sona erecek. Aşağıdan yenileyebilirsin.
              </p>
            </div>
          )}

          {!showRenew && sub && !isStoreManaged && !isGiftAccess && !isDifferentPaymentSource
            && !isProviderRecurring && !isCancelledIyzicoAccess && (
            <div className="bg-surface-low border border-border-soft rounded-xl p-4">
              <p className="text-sm font-medium text-ink">Yenileme henüz kullanılamıyor</p>
              <p className="text-sm text-ink-dim mt-1">
                Aboneliğini bitiş tarihine 3 gün veya daha az kaldığında yenileyebilirsin.
                Mevcut bitiş tarihi: <strong>{fmtDate(sub.endDate)}</strong>.
              </p>
            </div>
          )}

          {/* Plan Seç / Uzat */}
          {showRenew && plans.length > 0 && (
            <div className="bg-white rounded-xl border border-border-soft p-5">
              <h3 className="font-semibold mb-4">
                {sub?.status === 'ACTIVE' ? 'Aboneliği Uzat' : 'Plan Seç'}
              </h3>

              <div className="mb-5 rounded-lg border border-border-soft bg-surface-low p-3">
                <p className="mb-2 text-xs leading-relaxed text-ink-mid">
                  Seçilen tutar KDV dâhildir. Ödeme {LEGAL.paymentProvider} altyapısı üzerinden alınır.
                </p>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={agreementAccepted}
                    onChange={(event) => {
                      setAgreementAccepted(event.target.checked);
                      if (event.target.checked) setAgreementError('');
                    }}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span className="text-xs leading-relaxed text-ink-mid">
                    <LegalDocumentLink
                      href="/legal/distance-sales"
                      title="İşletme Abonelik ve Mesafeli Hizmet Sözleşmesi"
                      className="font-semibold"
                    >
                      İşletme Abonelik ve Mesafeli Hizmet Sözleşmesi
                    </LegalDocumentLink>
                    &apos;ni okudum ve kabul ediyorum.
                  </span>
                </label>
                {agreementError && <p className="mt-1.5 text-xs text-danger">{agreementError}</p>}
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                {plans.map((p) => {
                  const isActive = selectedPlan === p.key;
                  const isDailyTest = p.key === 'TEST_DAILY';
                  const perMonth = p.months > 0 ? Math.round(p.amountKurus / p.months) : 0;
                  const saving = isDailyTest ? 0 : Math.round(100 - (perMonth / monthlyKurus) * 100);
                  return (
                    <button
                      key={p.key}
                      onClick={() => setSelectedPlan(p.key)}
                      className={cn(
                        'relative rounded-xl border-2 p-4 text-left transition-all',
                        isActive
                          ? 'border-primary bg-primary-50/40'
                          : 'border-border-soft bg-white hover:border-primary/40',
                      )}
                    >
                      {saving > 0 && (
                        <span className="absolute -top-2 right-3 bg-success text-white text-[10px] font-bold px-2 py-0.5 rounded">
                          %{saving} tasarruf
                        </span>
                      )}
                      <p className={cn('text-sm font-medium', isActive ? 'text-primary' : 'text-ink-dim')}>
                        {p.label}
                      </p>
                      <p className={cn('text-2xl font-bold mt-1', isActive && 'text-primary')}>
                        {fmtTL(p.amountKurus)}
                      </p>
                      {p.months > 1 && (
                        <p className={cn('text-xs mt-0.5', isActive ? 'text-primary/80' : 'text-ink-dim')}>
                          {fmtTL(perMonth)}/ay
                        </p>
                      )}
                      <p className={cn('mt-2 text-[11px]', isActive ? 'text-primary/80' : 'text-ink-dim')}>
                        {isDailyTest
                          ? 'Her gün otomatik yenilenir · TEST'
                          : `${p.months === 1 ? 'Her ay' : `Her ${p.months} ayda bir`} otomatik yenilenir`}
                      </p>
                      {isActive && (
                        <div className="absolute top-3 left-3 w-5 h-5 bg-primary rounded-full grid place-items-center">
                          <Check size={12} className="text-white" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <Button onClick={handlePay} loading={paying} disabled={!agreementAccepted} fullWidth size="lg">
                <CreditCard size={16} />
                {fmtTL(plans.find((p) => p.key === selectedPlan)?.amountKurus ?? 0)} · Aboneliği Başlat
              </Button>
              <p className="mt-3 text-center text-xs text-ink-dim">
                Seçtiğiniz dönem sonunda otomatik yenilenir. İstediğiniz zaman iptal edebilirsiniz.
              </p>
              <PaymentTrustBar compact className="mt-4" />
            </div>
          )}

          {/* Ödeme Geçmişi */}
          {sub && sub.payments.length > 0 && (
            <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
              <div className="px-5 py-3 border-b border-border-soft">
                <h3 className="font-semibold">Ödeme Geçmişi</h3>
              </div>
              <div className="divide-y divide-border-soft">
                {sub.payments.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 p-4">
                    <div className={cn(
                      'w-9 h-9 rounded-full grid place-items-center shrink-0',
                      p.status === 'SUCCESS' ? 'bg-emerald-100' : p.status === 'FAILED' ? 'bg-red-100' : 'bg-amber-100',
                    )}>
                      {p.status === 'SUCCESS' ? <Check size={14} className="text-emerald-600" /> : <XCircle size={14} className="text-red-600" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold">{fmtAmount(p.amount, p.currency)}</p>
                      <p className="text-xs text-ink-dim">
                        {p.method === 'CARD' ? 'Kart' : 'Nakit'} · {fmtDate(p.paidAt ?? p.createdAt)}
                      </p>
                    </div>
                    <span className={cn(
                      'text-xs font-semibold px-2 py-0.5 rounded-full',
                      p.status === 'SUCCESS' && 'bg-emerald-100 text-emerald-700',
                      p.status === 'FAILED' && 'bg-red-100 text-red-700',
                      p.status === 'PENDING' && 'bg-amber-100 text-amber-700',
                    )}>
                      {p.status === 'SUCCESS' ? 'Başarılı' : p.status === 'FAILED' ? 'Başarısız' : 'Bekliyor'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* İptal onay */}
      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Aboneliği İptal Et" size="sm">
        <p className="text-sm text-ink-mid mb-2">
          Aboneliğiniz dönem sonunda sona erecek. <strong>Mevcut dönem boyunca</strong> erişiminiz devam edecek.
        </p>
        <p className="text-xs text-ink-dim mb-6">
          İptal sonrasında otomatik yenileme durdurulur. İstediğin zaman tekrar aktifleştirebilirsin.
        </p>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={() => setConfirmCancel(false)} className="flex-1">Vazgeç</Button>
          <Button variant="danger" onClick={handleCancel} loading={cancelling} className="flex-1">İptal Et</Button>
        </div>
      </Modal>
    </div>
  );
}
