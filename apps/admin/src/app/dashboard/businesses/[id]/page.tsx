'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '');

const PLANS = [
  { value: 'MONTHLY', label: '1 Aylık', months: 1 },
  { value: 'QUARTERLY', label: '3 Aylık', months: 3 },
  { value: 'BIANNUAL', label: '6 Aylık', months: 6 },
  { value: 'ANNUAL', label: '1 Yıllık', months: 12 },
  { value: 'CUSTOM', label: 'Manuel', months: 0 },
];

interface Subscription {
  id: string;
  plan: string;
  status: string;
  startDate: string;
  endDate: string;
  price: number;
  payments: { id: string; amount: number; method: string; status: string; paidAt: string | null }[];
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-green-100 text-green-700',
    EXPIRED: 'bg-red-100 text-red-700',
    CANCELLED: 'bg-slate-100 text-slate-600',
  };
  const labels: Record<string, string> = { ACTIVE: 'Aktif', EXPIRED: 'Süresi Doldu', CANCELLED: 'İptal' };
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[status] ?? ''}`}>
      {labels[status] ?? status}
    </span>
  );
}

function planLabel(plan: string) {
  return PLANS.find((p) => p.value === plan)?.label ?? plan;
}

interface EditableBusiness {
  name: string;
  description?: string | null;
  phone: string;
  email?: string | null;
  website?: string | null;
  category: { id?: string; name: string };
  address?: {
    street: string;
    city: string;
    district?: string | null;
    postalCode?: string | null;
  } | null;
}

/** İşletme profil bilgilerini düzenleme modalı (ad, kategori, iletişim, adres). */
function EditBusinessModal({
  businessId,
  business,
  onClose,
}: {
  businessId: string;
  business: EditableBusiness;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: business.name,
    description: business.description ?? '',
    phone: business.phone,
    email: business.email ?? '',
    website: business.website ?? '',
    categoryId: business.category.id ?? '',
    street: business.address?.street ?? '',
    city: business.address?.city ?? '',
    district: business.address?.district ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: categories } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{ id: string; name: string }[]>>(
        '/api/admin/categories',
      );
      return res.data;
    },
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/api/admin/businesses/${businessId}`, {
        name: form.name,
        description: form.description || null,
        phone: form.phone,
        email: form.email || null,
        website: form.website || null,
        ...(form.categoryId && { categoryId: form.categoryId }),
        ...(form.street && form.city
          ? { address: { street: form.street, city: form.city, district: form.district || null } }
          : {}),
      });
      void qc.invalidateQueries({ queryKey: ['admin-business', businessId] });
      onClose();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string; error?: { message?: string } } } })
          ?.response?.data?.message ??
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
            ?.message ??
          'Kaydedilemedi',
      );
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <h3 className="mb-4 text-lg font-semibold text-slate-800">İşletmeyi Düzenle</h3>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">İşletme adı</label>
            <input className={inputCls} value={form.name} onChange={set('name')} />
            <p className="mt-1 text-xs text-amber-600">
              Ad değişirse randevu sayfası linki (slug) de yenilenir — basılı QR'lar etkilenmez.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Kategori</label>
            <select className={inputCls} value={form.categoryId} onChange={set('categoryId')}>
              <option value="">— değiştirme —</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Açıklama</label>
            <textarea className={`${inputCls} resize-none`} rows={3} value={form.description} onChange={set('description')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Telefon</label>
              <input className={inputCls} value={form.phone} onChange={set('phone')} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">E-posta</label>
              <input className={inputCls} type="email" value={form.email} onChange={set('email')} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Website</label>
            <input className={inputCls} value={form.website} onChange={set('website')} placeholder="https://" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Adres</label>
            <input className={inputCls} value={form.street} onChange={set('street')} placeholder="Sokak / cadde" />
            <div className="mt-2 grid grid-cols-2 gap-3">
              <input className={inputCls} value={form.city} onChange={set('city')} placeholder="Şehir" />
              <input className={inputCls} value={form.district} onChange={set('district')} placeholder="İlçe" />
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 rounded-lg border border-slate-200 py-2 text-sm text-slate-600">
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || !form.name || !form.phone}
              className="flex-1 rounded-lg py-2 text-sm font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: '#6C47FF' }}
            >
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PaymentForm({
  businessId,
  onSuccess,
  onClose,
}: {
  businessId: string;
  onSuccess: () => void;
  onClose: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [tab, setTab] = useState<'onetime' | 'recurring'>('onetime');
  const [plan, setPlan] = useState('QUARTERLY');
  const [price, setPrice] = useState('');
  const [method, setMethod] = useState<'CARD' | 'CASH'>('CARD');
  const [customMonths, setCustomMonths] = useState('');
  const [recurringMonths, setRecurringMonths] = useState('3');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (tab === 'recurring') {
        if (!stripe || !elements) throw new Error('Stripe yüklenmedi');
        const cardElement = elements.getElement(CardElement);
        if (!cardElement) throw new Error('Kart bilgisi eksik');

        const pmResult = await stripe.createPaymentMethod({ type: 'card', card: cardElement });
        if (pmResult.error) throw new Error(pmResult.error.message);

        const { data: recRes } = await api.post<ApiSuccess<{ clientSecret: string | null }>>(
          '/api/subscriptions/recurring',
          {
            businessId,
            priceId: process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID,
            months: parseInt(recurringMonths),
            stripePaymentMethodId: pmResult.paymentMethod.id,
          },
        );

        if (recRes.data.clientSecret) {
          const confirmResult = await stripe.confirmCardPayment(recRes.data.clientSecret);
          if (confirmResult.error) throw new Error(confirmResult.error.message);
        }

        onSuccess();
        return;
      }

      let stripePaymentIntentId: string | undefined;
      if (method === 'CARD') {
        if (!stripe || !elements) throw new Error('Stripe yüklenmedi');
        const cardElement = elements.getElement(CardElement);
        if (!cardElement) throw new Error('Kart bilgisi eksik');

        const { data: piRes } = await api.post<ApiSuccess<{ clientSecret: string }>>(
          '/api/subscriptions/payment-intent',
          { amount: parseFloat(price) },
        );

        const result = await stripe.confirmCardPayment(piRes.data.clientSecret, {
          payment_method: { card: cardElement },
        });

        if (result.error) throw new Error(result.error.message);
        stripePaymentIntentId = result.paymentIntent?.id;
      }

      await api.post('/api/subscriptions', {
        businessId,
        plan,
        price: parseFloat(price),
        method,
        customMonths: plan === 'CUSTOM' ? parseInt(customMonths) : undefined,
        stripePaymentIntentId,
      });

      onSuccess();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } }; message?: string })
          ?.response?.data?.error?.message ??
        (err as { message?: string })?.message ??
        'Bir hata oluştu';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const inputCls = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary focus:outline-none';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Tab seçimi */}
      <div className="flex rounded-lg border border-slate-200 p-1">
        {(['onetime', 'recurring'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${
              tab === t ? 'bg-primary text-white' : 'text-slate-600'
            }`}
          >
            {t === 'onetime' ? 'Tek Seferlik' : 'Aylık Taksit'}
          </button>
        ))}
      </div>

      {tab === 'recurring' ? (
        <>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Kaç Ay</label>
            <select
              className={inputCls}
              value={recurringMonths}
              onChange={(e) => setRecurringMonths(e.target.value)}
            >
              <option value="1">1 Ay</option>
              <option value="3">3 Ay</option>
              <option value="6">6 Ay</option>
              <option value="12">12 Ay</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">
              500₺/ay × {recurringMonths} ay = {500 * parseInt(recurringMonths)}₺ toplam — Stripe her ay otomatik çeker
            </p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Kart Bilgileri</label>
            <div className="rounded-lg border border-slate-200 px-3 py-3">
              <CardElement options={{ style: { base: { fontSize: '14px' } } }} />
            </div>
          </div>
        </>
      ) : (
      <>
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Plan</label>
        <div className="grid grid-cols-5 gap-2">
          {PLANS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setPlan(p.value)}
              className={`rounded-lg border py-2 text-xs font-medium transition-colors ${
                plan === p.value
                  ? 'border-primary bg-primary text-white'
                  : 'border-slate-200 text-slate-700 hover:border-primary'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {plan === 'CUSTOM' && (
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Süre (ay)</label>
          <input
            className={inputCls}
            type="number"
            min="1"
            required
            value={customMonths}
            onChange={(e) => setCustomMonths(e.target.value)}
          />
        </div>
      )}

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Tutar (₺)</label>
        <input
          className={inputCls}
          type="number"
          min="1"
          step="0.01"
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="örn: 500"
        />
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Ödeme Yöntemi</label>
        <div className="flex gap-3">
          {(['CARD', 'CASH'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`flex-1 rounded-lg border py-2 text-sm font-medium transition-colors ${
                method === m
                  ? 'border-primary bg-primary text-white'
                  : 'border-slate-200 text-slate-700 hover:border-primary'
              }`}
            >
              {m === 'CARD' ? 'Kredi Kartı' : 'Nakit'}
            </button>
          ))}
        </div>
      </div>

      {method === 'CARD' && (
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Kart Bilgileri</label>
          <div className="rounded-lg border border-slate-200 px-3 py-3">
            <CardElement options={{ style: { base: { fontSize: '14px' } } }} />
          </div>
        </div>
      )}

      {tab === 'onetime' && <></>}
      </>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 rounded-lg border border-slate-200 py-2 text-sm text-slate-600"
        >
          İptal
        </button>
        <button
          type="submit"
          disabled={loading}
          className="flex-1 rounded-lg py-2 text-sm font-semibold text-white disabled:opacity-50"
          style={{ backgroundColor: '#6C47FF' }}
        >
          {loading ? 'İşleniyor...' : 'Ödemeyi Tamamla'}
        </button>
      </div>
    </form>
  );
}

function SubscriptionSection({ businessId }: { businessId: string }) {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingEndDate, setEditingEndDate] = useState(false);
  const [endDateDraft, setEndDateDraft] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const { data: sub, isLoading } = useQuery({
    queryKey: ['subscription', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Subscription | null>>(
        `/api/subscriptions/business/${businessId}`,
      );
      return res.data;
    },
  });

  const handleSuccess = () => {
    setShowModal(false);
    void queryClient.invalidateQueries({ queryKey: ['subscription', businessId] });
    void queryClient.refetchQueries({ queryKey: ['subscription', businessId] });
  };

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['subscription', businessId] });

  const runAction = async (fn: () => Promise<unknown>) => {
    setActionMsg(null);
    try {
      await fn();
      refresh();
    } catch (err: unknown) {
      setActionMsg(
        (err as { response?: { data?: { message?: string; error?: { message?: string } } } })
          ?.response?.data?.message ??
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data
            ?.error?.message ??
          'İşlem başarısız',
      );
    }
  };

  const cancelSub = () => {
    if (!confirm('Abonelik iptal edilsin mi? (Süre sonuna kadar erişim devam eder)')) return;
    void runAction(() => api.post(`/api/admin/businesses/${businessId}/subscription/cancel`));
  };

  const reactivateSub = () =>
    void runAction(() => api.post(`/api/admin/businesses/${businessId}/subscription/reactivate`));

  const saveEndDate = () => {
    if (!endDateDraft) return;
    void runAction(async () => {
      await api.patch(`/api/admin/businesses/${businessId}/subscription`, {
        endDate: new Date(`${endDateDraft}T23:59:59`).toISOString(),
      });
      setEditingEndDate(false);
    });
  };

  return (
    <section className="rounded-xl border bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Abonelik</h2>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-white"
          style={{ backgroundColor: '#6C47FF' }}
        >
          {sub ? 'Yenile / Uzat' : 'Ödeme Al'}
        </button>
      </div>

      {isLoading ? (
        <p className="mt-3 text-sm text-slate-400">Yükleniyor...</p>
      ) : sub ? (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex items-center gap-2">
            {statusBadge(sub.status)}
            <span className="text-slate-600">{planLabel(sub.plan)}</span>
            <span className="font-medium">₺{Number(sub.price).toFixed(2)}</span>
          </div>
          <p className="text-slate-500">
            {new Date(sub.startDate).toLocaleDateString('tr-TR')} →{' '}
            {new Date(sub.endDate).toLocaleDateString('tr-TR')}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {sub.status === 'ACTIVE' && (
              <button type="button" onClick={cancelSub}
                className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">
                İptal Et
              </button>
            )}
            {sub.status === 'CANCELLED' && (
              <button type="button" onClick={reactivateSub}
                className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-50">
                Yeniden Aktifleştir
              </button>
            )}
            {editingEndDate ? (
              <span className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={endDateDraft}
                  onChange={(e) => setEndDateDraft(e.target.value)}
                  className="rounded-lg border px-2 py-1 text-xs"
                />
                <button type="button" onClick={saveEndDate}
                  className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-white">
                  Kaydet
                </button>
                <button type="button" onClick={() => setEditingEndDate(false)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs text-slate-500">
                  Vazgeç
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEndDateDraft(new Date(sub.endDate).toISOString().slice(0, 10));
                  setEditingEndDate(true);
                }}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Bitiş Tarihini Düzenle
              </button>
            )}
          </div>
          {actionMsg && <p className="text-xs text-red-600">{actionMsg}</p>}
          {sub.payments.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 font-medium text-slate-700">Ödeme Geçmişi</p>
              <div className="space-y-1">
                {sub.payments.map((p) => (
                  <div key={p.id} className="flex justify-between text-xs text-slate-500">
                    <span>{p.paidAt ? new Date(p.paidAt).toLocaleDateString('tr-TR') : '—'}</span>
                    <span>₺{Number(p.amount).toFixed(2)}</span>
                    <span>{p.method === 'CARD' ? 'Kart' : 'Nakit'}</span>
                    <span className={p.status === 'SUCCESS' ? 'text-green-600' : 'text-red-500'}>
                      {p.status === 'SUCCESS' ? 'Başarılı' : 'Başarısız'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-400">Henüz abonelik yok</p>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="mb-4 text-lg font-semibold text-slate-800">Ödeme Al</h3>
            <Elements stripe={stripePromise}>
              <PaymentForm
                businessId={businessId}
                onSuccess={handleSuccess}
                onClose={() => setShowModal(false)}
              />
            </Elements>
          </div>
        </div>
      )}
    </section>
  );
}

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [showEdit, setShowEdit] = useState(false);

  const { data: business, isLoading } = useQuery({
    queryKey: ['admin-business', id],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Record<string, unknown>>>(
        `/api/admin/businesses/${id}`,
      );
      return res.data;
    },
    enabled: !!id,
  });

  if (isLoading || !business) {
    return <p className="text-slate-500">Yükleniyor...</p>;
  }

  const b = business as {
    name: string;
    description?: string;
    phone: string;
    email?: string | null;
    website?: string | null;
    isVerified: boolean;
    isActive: boolean;
    owner: { firstName: string; lastName: string; email: string };
    category: { id: string; name: string };
    address?: { street: string; city: string; district?: string | null; postalCode?: string | null };
    services: Array<{ name: string; durationMinutes: number; price: number }>;
    staff: Array<{ firstName: string; lastName: string }>;
    appointments: Array<{
      startTime: string;
      status: string;
      walkInName?: string | null;
      customer: { firstName: string; lastName?: string | null } | null;
    }>;
    reviews: Array<{ rating: number; comment?: string }>;
  };

  return (
    <div>
      <Link href="/dashboard/businesses" className="text-sm text-primary hover:underline">
        ← İşletmelere dön
      </Link>
      <Header title={b.name} subtitle={b.category.name} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Profil</h2>
            <button
              type="button"
              onClick={() => setShowEdit(true)}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Düzenle
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-600">{b.description ?? '—'}</p>
          <p className="mt-2 text-sm">{b.phone}{b.email ? ` · ${b.email}` : ''}</p>
          {b.address && (
            <p className="mt-1 text-sm text-slate-500">
              {b.address.street}, {b.address.district ? `${b.address.district}, ` : ''}{b.address.city}
            </p>
          )}
          <p className="mt-2 text-sm">
            Sahip: {b.owner.firstName} {b.owner.lastName} ({b.owner.email})
          </p>
        </section>

        <SubscriptionSection businessId={id} />

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Hizmetler ({b.services.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.services.slice(0, 8).map((s, i) => (
              <li key={i}>
                {s.name} — {s.durationMinutes} dk — ₺{s.price}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Personel ({b.staff.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.staff.map((s, i) => (
              <li key={i}>
                {s.firstName} {s.lastName}
              </li>
            ))}
          </ul>
        </section>

        {showEdit && (
          <EditBusinessModal businessId={id} business={b} onClose={() => setShowEdit(false)} />
        )}

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Son Randevular</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.appointments.map((a, i) => {
              const name =
                a.customer?.firstName
                  ? `${a.customer.firstName}${a.customer.lastName ? ' ' + a.customer.lastName : ''}`
                  : a.walkInName?.trim()
                  ? a.walkInName
                  : 'Kapıdan Müşteri';
              return (
                <li key={i}>
                  {name} — {new Date(a.startTime).toLocaleString('tr-TR')} — {a.status}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
