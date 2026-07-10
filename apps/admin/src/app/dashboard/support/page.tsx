'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface SupportTicket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  business?: { name: string } | null;
  reporterUser?: { firstName: string; lastName: string; email: string } | null;
}

interface AbuseReport {
  id: string;
  reason: string;
  status: string;
  targetBusiness: { name: string };
}

interface TicketListResult {
  items: SupportTicket[];
  total: number;
}

export default function SupportPage() {
  const [status, setStatus] = useState('');
  const { data: tickets, refetch } = useQuery({
    queryKey: ['admin-support-tickets', status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      const { data } = await api.get<ApiSuccess<TicketListResult>>(`/api/admin/support-tickets?${params}`);
      return data.data;
    },
  });
  const { data: abuse } = useQuery({
    queryKey: ['admin-abuse-reports'],
    queryFn: async () => {
      const { data } = await api.get<ApiSuccess<AbuseReport[]>>('/api/admin/abuse-reports');
      return data.data;
    },
  });

  const resolveTicket = async (id: string) => {
    await api.patch(`/api/admin/support-tickets/${id}`, { status: 'RESOLVED' });
    void refetch();
  };

  const reviewAbuse = async (id: string) => {
    await api.patch(`/api/admin/abuse-reports/${id}`, { status: 'REVIEWING' });
  };

  return (
    <div className="space-y-6">
      <Header title="Destek ve Sikayet" subtitle={`${tickets?.total ?? 0} destek kaydi`} />

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Destek Kayitlari</h2>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <option value="">Tum durumlar</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
        <div className="space-y-3">
          {tickets?.items.map((ticket) => (
            <div key={ticket.id} className="rounded-lg border border-slate-100 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-900">{ticket.subject}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {ticket.business?.name ?? 'Isletme yok'} · {ticket.priority} · {ticket.status}
                  </p>
                </div>
                {ticket.status !== 'RESOLVED' && (
                  <button type="button" onClick={() => void resolveTicket(ticket.id)} className="text-xs font-medium text-emerald-600">
                    Coz
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Sikayet Kayitlari</h2>
        <div className="mt-4 space-y-3">
          {abuse?.map((report) => (
            <div key={report.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-4">
              <div>
                <p className="font-medium text-slate-900">{report.targetBusiness.name}</p>
                <p className="mt-1 text-xs text-slate-400">{report.reason} · {report.status}</p>
              </div>
              {report.status === 'OPEN' && (
                <button type="button" onClick={() => void reviewAbuse(report.id)} className="text-xs font-medium text-primary">
                  Incele
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
