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
  customer: { firstName: string; lastName: string } | null;
  business: { name: string };
  service: { name: string };
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Bekliyor',
  CONFIRMED: 'Onaylı',
  COMPLETED: 'Tamamlandı',
  CANCELLED_BY_CUSTOMER: 'İptal (müşteri)',
  CANCELLED_BY_BUSINESS: 'İptal (işletme)',
  NO_SHOW: 'Gelmedi',
  CHECKED_OUT: 'Ödeme alındı',
};

interface ListResult {
  items: AppointmentRow[];
  total: number;
  hasNext: boolean;
}

export default function AppointmentsPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, refetch } = useQuery({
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

  const setAppointmentStatus = async (a: AppointmentRow, newStatus: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    await api.patch(`/api/admin/appointments/${a.id}/status`, { status: newStatus });
    void refetch();
  };

  return (
    <div>
      <Header title="Randevular" subtitle={`${data?.total ?? 0} randevu`} />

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
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center">
                  Yükleniyor...
                </td>
              </tr>
            ) : (
              data?.items.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-4 py-3">
                    {a.customer ? `${a.customer.firstName} ${a.customer.lastName}` : 'Kapıdan müşteri'}
                  </td>
                  <td className="px-4 py-3">{a.business.name}</td>
                  <td className="px-4 py-3">{a.service.name}</td>
                  <td className="px-4 py-3">
                    {format(new Date(a.startTime), 'd MMM yyyy HH:mm', { locale: tr })}
                  </td>
                  <td className="px-4 py-3">{STATUS_LABELS[a.status] ?? a.status}</td>
                  <td className="px-4 py-3">₺{a.totalPrice.toLocaleString('tr-TR')}</td>
                  <td className="px-4 py-3 space-x-2 text-right">
                    {a.status === 'PENDING' && (
                      <button type="button" className="text-xs font-medium text-emerald-600"
                        onClick={() => void setAppointmentStatus(a, 'CONFIRMED')}>
                        Onayla
                      </button>
                    )}
                    {a.status === 'CONFIRMED' && (
                      <button type="button" className="text-xs font-medium text-slate-600"
                        onClick={() => void setAppointmentStatus(a, 'COMPLETED')}>
                        Tamamlandı
                      </button>
                    )}
                    {(a.status === 'PENDING' || a.status === 'CONFIRMED') && (
                      <button type="button" className="text-xs font-medium text-red-600"
                        onClick={() => void setAppointmentStatus(a, 'CANCELLED_BY_BUSINESS', 'Randevu iptal edilsin mi?')}>
                        İptal Et
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex gap-2">
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40">
          Önceki
        </button>
        <button type="button" disabled={!data?.hasNext} onClick={() => setPage((p) => p + 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40">
          Sonraki
        </button>
      </div>
    </div>
  );
}
