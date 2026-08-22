'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';
import { BusinessChangeHistory } from './BusinessChangeHistory';

type TabKey = 'general' | 'subscription' | 'notes' | 'support' | 'history' | 'changes';

interface BusinessDetail {
  id: string;
  name: string;
  description?: string | null;
  phone: string;
  email?: string | null;
  website?: string | null;
  isVerified: boolean;
  isActive: boolean;
  isApproved: boolean;
  owner: { firstName: string; lastName: string; email: string; phone?: string | null };
  category: { name: string };
  address?: { street: string; city: string; district?: string | null; postalCode?: string | null } | null;
  services: Array<{ id: string; name: string; durationMinutes: number; price: number }>;
  staff: Array<{ id: string; firstName: string; lastName: string; isActive: boolean }>;
  setup: { completed: number; total: number; items: Array<{ key: string; label: string; complete: boolean }> };
  subscription: {
    id: string;
    status: string;
    plan: string;
    price: number;
    startDate: string;
    endDate: string;
    trialEndDate: string | null;
    payments: Array<{ id: string; amount: number; status: string; method: string; paidAt: string | null }>;
  } | null;
  adminNotes: Array<{ id: string; body: string; createdAt: string; author: { firstName: string; lastName: string } }>;
  supportTickets: Array<{
    id: string;
    subject: string;
    status: string;
    priority: string;
    createdAt: string;
    reporterUser?: { firstName: string; lastName: string; email: string } | null;
  }>;
  auditLogs: Array<{ id: string; action: string; createdAt: string; actorAdmin?: { firstName: string; lastName: string } | null }>;
  messageLogs: Array<{ id: string; channel: string; body: string; createdAt: string; deliveryStatus: string }>;
}

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'general', label: 'Genel' },
  { key: 'subscription', label: 'Abonelik' },
  { key: 'notes', label: 'Notlar' },
  { key: 'support', label: 'Destek' },
  { key: 'history', label: 'Gecmis' },
  { key: 'changes', label: 'Degisiklik Gecmisi' },
];

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('general');
  const [noteBody, setNoteBody] = useState('');
  const [trialDays, setTrialDays] = useState('30');
  const [manualMonths, setManualMonths] = useState('3');
  const [manualAmount, setManualAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [isFreeGrant, setIsFreeGrant] = useState(false);
  const [subscriptionNote, setSubscriptionNote] = useState('');
  const [exactEndDate, setExactEndDate] = useState('');
  const [adjustValue, setAdjustValue] = useState('1');
  const [adjustUnit, setAdjustUnit] = useState<'DAYS' | 'MONTHS'>('MONTHS');
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionError, setSubscriptionError] = useState('');

  const { data: business, isLoading, refetch } = useQuery({
    queryKey: ['admin-business', id],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<BusinessDetail>>(`/api/admin/businesses/${id}`);
      return res.data;
    },
    enabled: !!id,
  });

  const stats = useMemo(() => {
    if (!business) return null;
    return [
      { label: 'Kurulum', value: `${business.setup.completed}/${business.setup.total}` },
      { label: 'Hizmet', value: business.services.length },
      { label: 'Personel', value: business.staff.length },
      { label: 'Destek', value: business.supportTickets.length },
    ];
  }, [business]);

  const addNote = async () => {
    if (!noteBody.trim()) return;
    await api.post('/api/admin/notes', { businessId: id, body: noteBody.trim() });
    setNoteBody('');
    await queryClient.invalidateQueries({ queryKey: ['admin-business', id] });
  };

  const startTrial = async () => {
    await api.post(`/api/admin/businesses/${id}/trial/start`, { days: Number(trialDays) });
    await refetch();
    setTab('subscription');
  };

  const extendTrial = async () => {
    await api.post(`/api/admin/businesses/${id}/trial/extend`, { days: Number(trialDays) });
    await refetch();
  };

  const endTrial = async () => {
    await api.post(`/api/admin/businesses/${id}/trial/end`);
    await refetch();
  };

  const runSubscriptionAction = async (action: () => Promise<unknown>) => {
    if (subscriptionNote.trim().length < 3) {
      setSubscriptionError('İşlem notu en az 3 karakter olmalıdır.');
      return;
    }
    setSubscriptionBusy(true);
    setSubscriptionError('');
    try {
      await action();
      setSubscriptionNote('');
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ['admin-businesses'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
      ]);
    } catch (error: any) {
      setSubscriptionError(error?.response?.data?.message ?? error?.message ?? 'İşlem tamamlanamadı.');
    } finally {
      setSubscriptionBusy(false);
    }
  };

  const grantManualSubscription = () => runSubscriptionAction(() =>
    api.post(`/api/admin/businesses/${id}/subscription/manual-grant`, {
      months: Number(manualMonths),
      amount: isFreeGrant ? 0 : Number(manualAmount),
      paymentMethod,
      isFree: isFreeGrant,
      note: subscriptionNote.trim(),
    }),
  );

  const updateExactEndDate = () => runSubscriptionAction(() =>
    api.patch(`/api/admin/businesses/${id}/subscription`, {
      endDate: new Date(`${exactEndDate}T23:59:59`).toISOString(),
      note: subscriptionNote.trim(),
    }),
  );

  const adjustSubscription = () => runSubscriptionAction(() =>
    api.post(`/api/admin/businesses/${id}/subscription/adjust`, {
      unit: adjustUnit,
      value: Number(adjustValue),
      note: subscriptionNote.trim(),
    }),
  );

  const lifecycleAction = (action: 'cancel' | 'reactivate' | 'terminate') => {
    const labels = {
      cancel: 'Abonelik süre sonuna kadar kullanılacak ve yenilenmeyecek. Devam edilsin mi?',
      reactivate: 'İptal edilmiş abonelik yeniden etkinleştirilsin mi?',
      terminate: 'Abonelik hemen sonlandırılacak ve işletme pasifleşecek. Devam edilsin mi?',
    };
    if (!window.confirm(labels[action])) return;
    void runSubscriptionAction(() => api.post(
      `/api/admin/businesses/${id}/subscription/${action}`,
      { note: subscriptionNote.trim() },
    ));
  };

  if (isLoading || !business) {
    return <p className="text-slate-500">Yukleniyor...</p>;
  }

  return (
    <div className="space-y-6">
      <Link href="/dashboard/businesses" className="text-sm text-primary hover:underline">
        ← Isletmelere don
      </Link>

      <Header title={business.name} subtitle={business.category.name}>
        <div className="flex gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${business.isApproved ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            {business.isApproved ? 'Yayinda' : 'Onay bekliyor'}
          </span>
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${business.isActive ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
            {business.isActive ? 'Aktif' : 'Pasif'}
          </span>
        </div>
      </Header>

      <div className="grid gap-4 md:grid-cols-4">
        {stats?.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-full px-4 py-2 text-sm ${tab === item.key ? 'bg-primary text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Profil</h2>
            <p className="mt-3 text-sm text-slate-600">{business.description ?? 'Aciklama yok'}</p>
            <div className="mt-4 space-y-2 text-sm text-slate-600">
              <p>{business.phone}{business.email ? ` · ${business.email}` : ''}</p>
              <p>{business.owner.firstName} {business.owner.lastName} · {business.owner.email}</p>
              {business.address && (
                <p>
                  {business.address.street}, {business.address.district ? `${business.address.district}, ` : ''}{business.address.city}
                </p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Kurulum Kontrolu</h2>
            <div className="mt-4 space-y-3">
              {business.setup.items.map((item) => (
                <div key={item.key} className="flex items-center justify-between text-sm">
                  <span>{item.label}</span>
                  <span className={item.complete ? 'text-emerald-600' : 'text-rose-600'}>
                    {item.complete ? 'Tamam' : 'Eksik'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'subscription' && (
        <div className="space-y-6">
          {subscriptionError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {subscriptionError}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-slate-900">Abonelik Durumu</h2>
                  <p className="mt-1 text-xs text-slate-500">İptal, kalan kullanım süresini silmez.</p>
                </div>
                {business.subscription && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                    {business.subscription.status}
                  </span>
                )}
              </div>
              {business.subscription ? (
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-600">
                  <p><span className="block text-xs text-slate-400">Plan</span>{business.subscription.plan}</p>
                  <p><span className="block text-xs text-slate-400">Son tutar</span>₺{business.subscription.price.toFixed(2)}</p>
                  <p className="col-span-2"><span className="block text-xs text-slate-400">Bitiş</span>{new Date(business.subscription.endDate).toLocaleString('tr-TR')}</p>
                </div>
              ) : <p className="mt-4 text-sm text-slate-500">Abonelik kaydı yok.</p>}

              {business.subscription && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {business.subscription.status !== 'CANCELLED' && business.subscription.status !== 'EXPIRED' && (
                    <button disabled={subscriptionBusy} type="button" onClick={() => lifecycleAction('cancel')} className="rounded-lg border border-amber-200 px-3 py-2 text-sm text-amber-700 disabled:opacity-50">İptal et</button>
                  )}
                  {business.subscription.status === 'CANCELLED' && (
                    <button disabled={subscriptionBusy} type="button" onClick={() => lifecycleAction('reactivate')} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm text-emerald-700 disabled:opacity-50">Yeniden etkinleştir</button>
                  )}
                  {business.subscription.status !== 'EXPIRED' && (
                    <button disabled={subscriptionBusy} type="button" onClick={() => lifecycleAction('terminate')} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-700 disabled:opacity-50">Hemen sonlandır</button>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-900">İşlem Notu</h2>
              <p className="mt-1 text-xs text-slate-500">Tüm abonelik işlemlerinde zorunludur ve audit geçmişine yazılır.</p>
              <textarea value={subscriptionNote} onChange={(e) => setSubscriptionNote(e.target.value)} rows={4} maxLength={500} placeholder="Örn. 3 aylık paket elden nakit tahsil edildi" className="mt-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Manuel Abonelik Tanımla veya Uzat</h2>
            <p className="mt-1 text-xs text-slate-500">Kalan süre varsa seçilen ay mevcut bitiş tarihine eklenir. Tutarlar KDV dahildir.</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              <label className="text-sm text-slate-600">Süre
                <select value={manualMonths} onChange={(e) => setManualMonths(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                  <option value="1">1 ay</option><option value="3">3 ay</option><option value="6">6 ay</option><option value="12">12 ay</option>
                </select>
              </label>
              <label className="text-sm text-slate-600">Tahsil edilen tutar
                <input disabled={isFreeGrant} value={manualAmount} onChange={(e) => setManualAmount(e.target.value)} type="number" min="0" step="0.01" placeholder="1000.00" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 disabled:bg-slate-50" />
              </label>
              <label className="text-sm text-slate-600">Ödeme yöntemi
                <select disabled={isFreeGrant} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 disabled:bg-slate-50">
                  <option value="CASH">Nakit</option><option value="ONLINE">Havale / EFT</option><option value="OTHER">Diğer</option>
                </select>
              </label>
              <label className="flex items-center gap-2 self-end rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input type="checkbox" checked={isFreeGrant} onChange={(e) => setIsFreeGrant(e.target.checked)} /> Ücretsiz tanımla
              </label>
              <button disabled={subscriptionBusy || !subscriptionNote.trim() || (!isFreeGrant && Number(manualAmount) <= 0)} type="button" onClick={() => void grantManualSubscription()} className="self-end rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
                {subscriptionBusy ? 'İşleniyor...' : 'Aboneliği Tanımla'}
              </button>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-900">Süreyi Düzenle</h2>
              <div className="mt-4 flex flex-wrap gap-3">
                <input value={adjustValue} onChange={(e) => setAdjustValue(e.target.value)} type="number" min="-3650" max="3650" className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <select value={adjustUnit} onChange={(e) => setAdjustUnit(e.target.value as 'DAYS' | 'MONTHS')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <option value="DAYS">Gün</option><option value="MONTHS">Ay</option>
                </select>
                <button disabled={subscriptionBusy || !business.subscription || Number(adjustValue) === 0} type="button" onClick={() => void adjustSubscription()} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:opacity-50">Ekle / Çıkar</button>
              </div>
              <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
                <input value={exactEndDate} onChange={(e) => setExactEndDate(e.target.value)} type="date" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <button disabled={subscriptionBusy || !business.subscription || !exactEndDate} type="button" onClick={() => void updateExactEndDate()} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:opacity-50">Bitiş Tarihini Ayarla</button>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-900">Deneme Süresi</h2>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <input value={trialDays} onChange={(e) => setTrialDays(e.target.value)} type="number" min="1" max="90" className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <button type="button" onClick={() => void startTrial()} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">Başlat</button>
                <button disabled={business.subscription?.status !== 'TRIALING'} type="button" onClick={() => void extendTrial()} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:opacity-50">Uzat</button>
                <button disabled={business.subscription?.status !== 'TRIALING'} type="button" onClick={() => void endTrial()} className="rounded-lg border border-rose-200 px-4 py-2 text-sm text-rose-600 disabled:opacity-50">Bitir</button>
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Tahsilat Geçmişi</h2>
            <div className="mt-4 space-y-3">
              {business.subscription?.payments.length ? business.subscription.payments.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-3 text-sm">
                  <div><p className="font-medium text-slate-900">₺{payment.amount.toFixed(2)}</p><p className="text-slate-400">{payment.method} · {payment.status}</p></div>
                  <span className="text-slate-500">{payment.paidAt ? new Date(payment.paidAt).toLocaleString('tr-TR') : 'Tarih yok'}</span>
                </div>
              )) : <p className="text-sm text-slate-500">Tahsilat kaydı yok.</p>}
            </div>
          </section>
        </div>
      )}

      {tab === 'notes' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Admin Notlari</h2>
          <div className="mt-4 flex gap-3">
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              placeholder="Isletme ile ilgili operasyon notu"
            />
            <button type="button" onClick={() => void addNote()} className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">
              Ekle
            </button>
          </div>
          <div className="mt-6 space-y-3">
            {business.adminNotes.map((note) => (
              <div key={note.id} className="rounded-lg border border-slate-100 p-4">
                <p className="text-sm text-slate-800">{note.body}</p>
                <p className="mt-2 text-xs text-slate-400">
                  {note.author.firstName} {note.author.lastName} · {new Date(note.createdAt).toLocaleString('tr-TR')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'support' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Destek Kayitlari</h2>
          <div className="mt-4 space-y-3">
            {business.supportTickets.map((ticket) => (
              <div key={ticket.id} className="rounded-lg border border-slate-100 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium text-slate-900">{ticket.subject}</p>
                  <span className="text-xs text-slate-500">{ticket.priority} · {ticket.status}</span>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  {ticket.reporterUser
                    ? `${ticket.reporterUser.firstName} ${ticket.reporterUser.lastName} · ${ticket.reporterUser.email}`
                    : 'Muhatap yok'}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'history' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Audit Log</h2>
            <div className="mt-4 space-y-3">
              {business.auditLogs.map((log) => (
                <div key={log.id} className="rounded-lg border border-slate-100 p-4 text-sm">
                  <p className="font-medium text-slate-900">{log.action}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {log.actorAdmin ? `${log.actorAdmin.firstName} ${log.actorAdmin.lastName}` : 'Sistem'} · {new Date(log.createdAt).toLocaleString('tr-TR')}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Mesaj Gecmisi</h2>
            <div className="mt-4 space-y-3">
              {business.messageLogs.map((log) => (
                <div key={log.id} className="rounded-lg border border-slate-100 p-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-900">{log.channel}</p>
                    <span className="text-xs text-slate-400">{log.deliveryStatus}</span>
                  </div>
                  <p className="mt-2 text-slate-600">{log.body}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'changes' && <BusinessChangeHistory businessId={id} />}
    </div>
  );
}
