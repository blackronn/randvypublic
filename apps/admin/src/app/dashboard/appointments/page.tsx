'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';

interface AppointmentRow {
  id: string;
  startTime: string;
  status: string;
  totalPrice: number;
  customer: { firstName: string; lastName: string };
  business: { name: string };
  service: { name: string };
}

interface ListResult {
  items: AppointmentRow[];
  total: number;
  hasNext: boolean;
}

export default function AppointmentsPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-appointments', status, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (status) params.set('status', status);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(
        `/api/admin/appointments?${params}`,
      );
      return res.data;
    },
  });

  return (
    <div>
      <Header title="Randevular" subtitle="Salt okunur liste" />

      <select
        value={status}
        onChange={(e) => {
          setStatus(e.target.value);
          setPage(1);
        }}
        className="mb-4 rounded-lg border px-3 py-2 text-sm"
      >
        <option value="">Tüm durumlar</option>
        <option value="PENDING">Bekleyen</option>
        <option value="CONFIRMED">Onaylı</option>
        <option value="COMPLETED">Tamamlanan</option>
        <option value="CANCELLED_BY_CUSTOMER">İptal (müşteri)</option>
        <option value="CANCELLED_BY_BUSINESS">İptal (işletme)</option>
      </select>

      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-3">Müşteri</th>
              <th className="px-4 py-3">İşletme</th>
              <th className="px-4 py-3">Hizmet</th>
              <th className="px-4 py-3">Tarih</th>
              <th className="px-4 py-3">Durum</th>
              <th className="px-4 py-3">Tutar</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center">
                  Yükleniyor...
                </td>
              </tr>
            ) : (
              data?.items.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-4 py-3">
                    {a.customer.firstName} {a.customer.lastName}
                  </td>
                  <td className="px-4 py-3">{a.business.name}</td>
                  <td className="px-4 py-3">{a.service.name}</td>
                  <td className="px-4 py-3">
                    {format(new Date(a.startTime), 'd MMM yyyy HH:mm', { locale: tr })}
                  </td>
                  <td className="px-4 py-3">{a.status}</td>
                  <td className="px-4 py-3">₺{a.totalPrice.toLocaleString('tr-TR')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
