'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface PaymentRow {
  id: string;
  amount: number;
  status: string;
  method: string;
  provider: string;
  providerPaymentId: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  subscription: { business: { name: string }; plan: string };
}

interface ListResult {
  items: PaymentRow[];
  total: number;
}

export default function PaymentsPage() {
  const [status, setStatus] = useState('');
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-payments', status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(`/api/admin/payments?${params}`);
      return res.data;
    },
  });

  const refund = async (id: string) => {
    await api.post(`/api/admin/payments/${id}/refund`);
    void refetch();
  };

  return (
    <div>
      <Header title="Odemeler" subtitle={`${data?.total ?? 0} kayit`} />

      <div className="mb-4">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <option value="">Tum durumlar</option>
          <option value="SUCCESS">Basarili</option>
          <option value="FAILED">Basarisiz</option>
          <option value="PENDING">Bekliyor</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-3">Isletme</th>
              <th className="px-4 py-3">Tutar</th>
              <th className="px-4 py-3">Durum</th>
              <th className="px-4 py-3">Yontem</th>
              <th className="px-4 py-3">Saglayici</th>
              <th className="px-4 py-3">Tarih</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Yukleniyor...</td></tr>
            ) : (
              data?.items.map((payment) => (
                <tr key={payment.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">{payment.subscription.business.name}</td>
                  <td className="px-4 py-3">₺{payment.amount.toFixed(2)}</td>
                  <td className="px-4 py-3">{payment.status}</td>
                  <td className="px-4 py-3">{payment.method}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{payment.provider}</div>
                    <div className="text-xs text-slate-400">{payment.providerPaymentId ?? '-'}</div>
                  </td>
                  <td className="px-4 py-3">{payment.paidAt ? new Date(payment.paidAt).toLocaleString('tr-TR') : 'Yok'}</td>
                  <td className="px-4 py-3 text-right">
                    {payment.status === 'SUCCESS' && !payment.refundedAt && payment.provider !== 'TAMI' && (
                      <button type="button" onClick={() => void refund(payment.id)} className="text-xs font-medium text-rose-600">
                        Iade et
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
