'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface MessageLog {
  id: string;
  channel: string;
  subject?: string | null;
  body: string;
  deliveryStatus: string;
  createdAt: string;
}

export default function NotificationsPage() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetRole, setTargetRole] = useState('ALL');
  const { data, refetch } = useQuery({
    queryKey: ['admin-message-logs'],
    queryFn: async () => {
      const { data } = await api.get<ApiSuccess<MessageLog[]>>('/api/admin/message-logs?limit=50');
      return data.data;
    },
  });

  const send = async () => {
    if (!title.trim() || !body.trim()) return;
    await api.post('/api/admin/broadcasts', { title, body, targetRole });
    setTitle('');
    setBody('');
    void refetch();
  };

  return (
    <div className="space-y-6">
      <Header title="Bildirimler" subtitle="Admin duyurulari ve mesaj loglari" />

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Yeni Duyuru</h2>
        <div className="mt-4 grid gap-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Baslik" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Mesaj" rows={4} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <div className="flex items-center gap-3">
            <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="ALL">Tum roller</option>
              <option value="CUSTOMER">Musteriler</option>
              <option value="BUSINESS_OWNER">Isletme sahipleri</option>
              <option value="STAFF">Personel</option>
            </select>
            <button type="button" onClick={() => void send()} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">
              Gonder
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Mesaj Loglari</h2>
        <div className="mt-4 space-y-3">
          {data?.map((log) => (
            <div key={log.id} className="rounded-lg border border-slate-100 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-slate-900">{log.subject ?? log.channel}</p>
                <span className="text-xs text-slate-400">{log.deliveryStatus}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{log.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
