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
  isApproved: boolean;
  avgRating: number;
  city: string | null;
  category: { name: string };
  owner: { firstName: string; lastName: string; email: string };
  appointmentCount: number;
  serviceCount: number;
  staffCount: number;
  supportTicketCount: number;
  subscription: { status: string; endDate: string } | null;
  setup: { status: 'complete' | 'partial' | 'incomplete'; completed: number; total: number };
}

interface ListResult {
  items: BusinessRow[];
  total: number;
  page: number;
  hasNext: boolean;
}

function setupTone(status: BusinessRow['setup']['status']) {
  if (status === 'complete') return 'text-emerald-600';
  if (status === 'partial') return 'text-amber-600';
  return 'text-rose-600';
}

export default function BusinessesPage() {
  const router = useRouter();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [subscriptionStatus, setSubscriptionStatus] = useState('');
  const [setupStatus, setSetupStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-businesses', search, status, subscriptionStatus, setupStatus, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      if (subscriptionStatus) params.set('subscriptionStatus', subscriptionStatus);
      if (setupStatus) params.set('setupStatus', setupStatus);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(`/api/admin/businesses?${params}`);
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

  const toggleApproved = async (id: string, isApproved: boolean) => {
    await api.patch(`/api/admin/businesses/${id}`, { isApproved });
    void refetch();
  };

  /**
   * Silme basarisiz olunca sunucunun sebebini goster. Onceden hata yakalanmiyordu:
   * istek patlasa bile ekranda hicbir sey degismiyor, kullanici "silinmiyor" diye
   * gormesine ragmen nedenini ogrenemiyordu.
   */
  const deleteBusiness = async (id: string, name: string) => {
    if (!window.confirm(`"${name}" isletmesi kalici olarak silinecek. Emin misin?`)) return;
    setDeleteError(null);
    setDeletingId(id);
    try {
      await api.delete(`/api/admin/businesses/${id}`);
      await refetch();
    } catch (error) {
      const response = (error as { response?: { data?: { message?: string; error?: string } } })?.response;
      setDeleteError(
        `"${name}" silinemedi: ${response?.data?.message ?? response?.data?.error ?? 'bilinmeyen hata'}`,
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <Header title="Isletme Yonetimi" subtitle={`Toplam ${data?.total ?? 0} isletme`}>
        <button
          type="button"
          onClick={() => router.push('/dashboard/businesses/new')}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          + Yeni Isletme
        </button>
      </Header>

      {deleteError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {deleteError}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          placeholder="Isletme ara"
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
          <option value="">Tum durumlar</option>
          <option value="unapproved">Onay bekleyen</option>
          <option value="pending">Dogrulanmamis</option>
          <option value="verified">Rozetli</option>
          <option value="inactive">Pasif</option>
        </select>
        <select
          value={subscriptionStatus}
          onChange={(e) => {
            setSubscriptionStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">Tum abonelikler</option>
          <option value="trialing">Deneme</option>
          <option value="active">Aktif</option>
          <option value="cancelled">Iptal</option>
          <option value="expired">Suresi dolmus</option>
          <option value="none">Yok</option>
        </select>
        <select
          value={setupStatus}
          onChange={(e) => {
            setSetupStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">Tum kurulumlar</option>
          <option value="complete">Tamam</option>
          <option value="partial">Kismi</option>
          <option value="incomplete">Eksik</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-3">Isletme</th>
              <th className="px-4 py-3">Sahip</th>
              <th className="px-4 py-3">Kurulum</th>
              <th className="px-4 py-3">Abonelik</th>
              <th className="px-4 py-3">Operasyon</th>
              <th className="px-4 py-3">Islemler</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Yukleniyor...
                </td>
              </tr>
            ) : (
              data?.items.map((business) => (
                <tr key={business.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/businesses/${business.id}`} className="font-medium text-primary hover:underline">
                      {business.name}
                    </Link>
                    <div className="text-xs text-slate-400">
                      {business.category.name} · {business.city ?? 'Sehir yok'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{business.owner.firstName} {business.owner.lastName}</div>
                    <div className="text-xs text-slate-400">{business.owner.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className={`font-medium ${setupTone(business.setup.status)}`}>
                      {business.setup.completed}/{business.setup.total}
                    </div>
                    <div className="text-xs text-slate-400">
                      {business.serviceCount} hizmet · {business.staffCount} personel
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{business.subscription?.status ?? 'Yok'}</div>
                    <div className="text-xs text-slate-400">
                      {business.subscription?.endDate
                        ? new Date(business.subscription.endDate).toLocaleDateString('tr-TR')
                        : 'Tarih yok'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{business.appointmentCount} randevu</div>
                    <div className="text-xs text-slate-400">{business.supportTicketCount} destek kaydi</div>
                  </td>
                  <td className="space-x-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleApproved(business.id, !business.isApproved)}
                      className={business.isApproved ? 'text-xs text-slate-600' : 'text-xs font-semibold text-emerald-600'}
                    >
                      {business.isApproved ? 'Yayindan kaldir' : 'Onayla'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleVerified(business.id, !business.isVerified)}
                      className="text-xs text-primary"
                    >
                      {business.isVerified ? 'Rozeti kaldir' : 'Rozet ver'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(business.id, !business.isActive)}
                      className="text-xs text-slate-600"
                    >
                      {business.isActive ? 'Pasiflestir' : 'Aktiflestir'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteBusiness(business.id, business.name)}
                      disabled={deletingId === business.id}
                      className="text-xs font-medium text-red-600"
                    >
                      {deletingId === business.id ? 'Siliniyor…' : 'Sil'}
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
          onClick={() => setPage((current) => current - 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40"
        >
          Onceki
        </button>
        <span className="py-1 text-sm text-slate-500">Sayfa {page}</span>
        <button
          type="button"
          disabled={!data?.hasNext}
          onClick={() => setPage((current) => current + 1)}
          className="rounded border px-3 py-1 text-sm disabled:opacity-40"
        >
          Sonraki
        </button>
      </div>
    </div>
  );
}
