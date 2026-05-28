'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface BusinessRow {
  id: string;
  name: string;
  slug: string;
  isVerified: boolean;
  isActive: boolean;
  avgRating: number;
  city: string | null;
  category: { name: string };
  owner: { firstName: string; lastName: string; email: string };
  appointmentCount: number;
}

interface ListResult {
  items: BusinessRow[];
  total: number;
  page: number;
  hasNext: boolean;
}

export default function BusinessesPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-businesses', search, status, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(
        `/api/admin/businesses?${params}`,
      );
      return res.data;
    },
  });

  const toggleVerified = async (id: string, isVerified: boolean) => {
    await api.patch(`/api/admin/businesses/${id}`, { isVerified });
    void refetch();
  };

  const toggleActive = async (id: string, isActive: boolean) => {
    await api.patch(`/api/admin/businesses/${id}`, { isActive });
    void refetch();
  };

  return (
    <div>
      <Header title="İşletme Yönetimi" subtitle={`Toplam ${data?.total ?? 0} işletme`}>
        <button
          type="button"
          onClick={() => router.push('/dashboard/businesses/new')}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          + Yeni İşletme
        </button>
      </Header>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          placeholder="Ara..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">Tüm durumlar</option>
          <option value="pending">Onay bekleyen</option>
          <option value="verified">Onaylı</option>
          <option value="inactive">Pasif</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-3">İsim</th>
              <th className="px-4 py-3">Sahip</th>
              <th className="px-4 py-3">Şehir</th>
              <th className="px-4 py-3">Puan</th>
              <th className="px-4 py-3">Randevu</th>
              <th className="px-4 py-3">İşlemler</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Yükleniyor...
                </td>
              </tr>
            ) : (
              data?.items.map((b) => (
                <tr key={b.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/businesses/${b.id}`} className="font-medium text-primary hover:underline">
                      {b.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {b.owner.firstName} {b.owner.lastName}
                  </td>
                  <td className="px-4 py-3">{b.city ?? '—'}</td>
                  <td className="px-4 py-3">{b.avgRating.toFixed(1)}</td>
                  <td className="px-4 py-3">{b.appointmentCount}</td>
                  <td className="px-4 py-3 space-x-2">
                    <button
                      type="button"
                      onClick={() => toggleVerified(b.id, !b.isVerified)}
                      className="text-xs text-primary"
                    >
                      {b.isVerified ? 'Onayı kaldır' : 'Onayla'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(b.id, !b.isActive)}
                      className="text-xs text-slate-600"
                    >
                      {b.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40"
        >
          Önceki
        </button>
        <span className="py-1 text-sm text-slate-500">Sayfa {page}</span>
        <button
          type="button"
          disabled={!data?.hasNext}
          onClick={() => setPage((p) => p + 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40"
        >
          Sonraki
        </button>
      </div>
    </div>
  );
}
