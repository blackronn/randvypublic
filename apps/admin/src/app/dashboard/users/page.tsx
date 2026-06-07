'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface UserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  createdAt: string;
}

interface ListResult {
  items: UserRow[];
  total: number;
  hasNext: boolean;
}

export default function UsersPage() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-users', search, role, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (role) params.set('role', role);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(`/api/admin/users?${params}`);
      return res.data;
    },
  });

  const toggleActive = async (id: string, isActive: boolean) => {
    await api.patch(`/api/admin/users/${id}`, { isActive });
    void refetch();
  };

  const sendReset = async (id: string) => {
    await api.post(`/api/admin/users/${id}/reset-password`);
    alert('Şifre sıfırlama e-postası gönderildi');
  };

  const deleteUser = async (id: string, email: string, userRole: string) => {
    if (userRole === 'ADMIN') { alert('Admin kullanıcı silinemez.'); return; }
    if (!window.confirm(`"${email}" kullanıcısı kalıcı silinecek (varsa sahip olduğu işletme de). Sonrasında aynı mail/telefon yeniden kullanılabilir. Emin misin?`)) return;
    await api.delete(`/api/admin/users/${id}`);
    void refetch();
  };

  return (
    <div>
      <Header title="Kullanıcı Yönetimi" subtitle={`${data?.total ?? 0} kullanıcı`} />

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          placeholder="Ara..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border px-3 py-2 text-sm"
        />
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          <option value="">Tüm roller</option>
          <option value="CUSTOMER">Müşteri</option>
          <option value="BUSINESS_OWNER">İşletme sahibi</option>
          <option value="STAFF">Personel</option>
          <option value="ADMIN">Admin</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-3">İsim</th>
              <th className="px-4 py-3">E-posta</th>
              <th className="px-4 py-3">Rol</th>
              <th className="px-4 py-3">Durum</th>
              <th className="px-4 py-3">İşlemler</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center">
                  Yükleniyor...
                </td>
              </tr>
            ) : (
              data?.items.map((u) => (
                <tr key={u.id} className="border-t">
                  <td className="px-4 py-3">
                    {u.firstName} {u.lastName}
                  </td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">{u.role}</td>
                  <td className="px-4 py-3">{u.isActive ? 'Aktif' : 'Pasif'}</td>
                  <td className="px-4 py-3 space-x-2">
                    <button type="button" className="text-xs text-primary" onClick={() => toggleActive(u.id, !u.isActive)}>
                      {u.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                    </button>
                    <button type="button" className="text-xs text-slate-600" onClick={() => sendReset(u.id)}>
                      Şifre sıfırla
                    </button>
                    {u.role !== 'ADMIN' && (
                      <button type="button" className="text-xs font-medium text-red-600" onClick={() => deleteUser(u.id, u.email, u.role)}>
                        Sil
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
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-3 py-1 text-sm disabled:opacity-40">
          Önceki
        </button>
        <button type="button" disabled={!data?.hasNext} onClick={() => setPage((p) => p + 1)} className="rounded border px-3 py-1 text-sm disabled:opacity-40">
          Sonraki
        </button>
      </div>
    </div>
  );
}
