'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

type TabKey = 'general' | 'subscription' | 'notes' | 'support' | 'history';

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
];

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('general');
  const [noteBody, setNoteBody] = useState('');
  const [trialDays, setTrialDays] = useState('30');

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
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Abonelik Durumu</h2>
            {business.subscription ? (
              <div className="mt-4 space-y-3 text-sm text-slate-600">
                <p><span className="font-medium text-slate-900">Durum:</span> {business.subscription.status}</p>
                <p><span className="font-medium text-slate-900">Plan:</span> {business.subscription.plan}</p>
                <p><span className="font-medium text-slate-900">Tutar:</span> ₺{business.subscription.price.toFixed(2)}</p>
                <p><span className="font-medium text-slate-900">Bitis:</span> {new Date(business.subscription.endDate).toLocaleDateString('tr-TR')}</p>
                {business.subscription.trialEndDate && (
                  <p><span className="font-medium text-slate-900">Trial bitis:</span> {new Date(business.subscription.trialEndDate).toLocaleDateString('tr-TR')}</p>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Abonelik kaydi yok.</p>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Trial ve Odeme Isleri</h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                type="number"
                min="1"
                className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <button type="button" onClick={() => void startTrial()} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">
                Trial Baslat
              </button>
              <button type="button" onClick={() => void extendTrial()} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700">
                Trial Uzat
              </button>
              <button type="button" onClick={() => void endTrial()} className="rounded-lg border border-rose-200 px-4 py-2 text-sm text-rose-600">
                Trial Bitir
              </button>
            </div>

            <div className="mt-6 space-y-3">
              {business.subscription?.payments.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">₺{payment.amount.toFixed(2)}</p>
                    <p className="text-slate-400">{payment.method} · {payment.status}</p>
                  </div>
                  <span className="text-slate-500">
                    {payment.paidAt ? new Date(payment.paidAt).toLocaleDateString('tr-TR') : 'Tarih yok'}
                  </span>
                </div>
              )) ?? <p className="text-sm text-slate-500">Odeme yok.</p>}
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
    </div>
  );
}
