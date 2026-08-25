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

const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: 'Müşteri',
  BUSINESS_OWNER: 'İşletme sahibi',
  STAFF: 'Personel',
  ADMIN: 'Admin',
};

/** API hata gövdesindeki mesajı çıkarır; yoksa geri düşüş metnini döndürür. */
function apiErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string; error?: { message?: string } } } })
    ?.response?.data;
  return data?.message ?? data?.error?.message ?? fallback;
}

/** Kullanıcı düzenleme modalı: ad, e-posta, rol, manuel şifre atama. */
function EditUserModal({ user, onClose, onSaved }: { user: UserRow; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    newPassword: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/api/admin/users/${user.id}`, {
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        ...(user.role !== 'ADMIN' && form.role !== user.role && { role: form.role }),
        ...(form.newPassword && { newPassword: form.newPassword }),
      });
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, 'Kaydedilemedi'));
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h3 className="mb-4 text-lg font-semibold text-slate-800">Kullanıcıyı Düzenle</h3>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Ad</label>
              <input className={inputCls} value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Soyad</label>
              <input className={inputCls} value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">E-posta</label>
            <input className={inputCls} type="email" value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Rol</label>
            <select
              className={inputCls}
              value={form.role}
              disabled={user.role === 'ADMIN'}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
            >
              {(user.role === 'ADMIN' ? ['ADMIN'] : ['CUSTOMER', 'BUSINESS_OWNER', 'STAFF']).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            {user.role === 'ADMIN' && (
              <p className="mt-1 text-xs text-slate-400">Admin rolü değiştirilemez.</p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Yeni şifre (opsiyonel)</label>
            <input className={inputCls} type="text" value={form.newPassword} placeholder="Boş bırak = değişmez"
              onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))} />
            <p className="mt-1 text-xs text-slate-400">
              En az 8 karakter. Doldurursan kullanıcının şifresi anında bu olur (mail gitmez).
            </p>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 rounded-lg border border-slate-200 py-2 text-sm text-slate-600">
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || !form.firstName || !form.lastName || !form.email || (!!form.newPassword && form.newPassword.length < 8)}
              className="flex-1 rounded-lg py-2 text-sm font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: '#6C47FF' }}
            >
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function UsersPage() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [editTarget, setEditTarget] = useState<UserRow | null>(null);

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

  // Bu üç eylem hatayı YUTMAMALI: await'in reddi hiçbir yerde yakalanmayınca
  // düğme "hiçbir şey yapmıyor" gibi görünüyordu; sunucunun hangi adımda
  // düştüğünü söyleyen mesaj da ("Kullanıcı silinemedi: [adım] ...") kayboluyordu.
  const toggleActive = async (id: string, isActive: boolean) => {
    try {
      await api.patch(`/api/admin/users/${id}`, { isActive });
    } catch (err: unknown) {
      alert(apiErrorMessage(err, 'Kullanıcı durumu güncellenemedi.'));
      return;
    }
    void refetch();
  };

  const sendReset = async (id: string) => {
    try {
      await api.post(`/api/admin/users/${id}/reset-password`);
    } catch (err: unknown) {
      alert(apiErrorMessage(err, 'Şifre sıfırlama e-postası gönderilemedi.'));
      return;
    }
    alert('Şifre sıfırlama e-postası gönderildi');
  };

  const deleteUser = async (id: string, email: string, userRole: string) => {
    if (userRole === 'ADMIN') { alert('Admin kullanıcı silinemez.'); return; }
    if (!window.confirm(`"${email}" kullanıcısı kalıcı silinecek (varsa sahip olduğu işletme de). Sonrasında aynı mail/telefon yeniden kullanılabilir. Emin misin?`)) return;
    try {
      await api.delete(`/api/admin/users/${id}`);
    } catch (err: unknown) {
      alert(apiErrorMessage(err, 'Kullanıcı silinemedi. Sunucu loglarında "[silme]" satırına bakın.'));
      return;
    }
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
                  <td className="px-4 py-3">{ROLE_LABELS[u.role] ?? u.role}</td>
                  <td className="px-4 py-3">{u.isActive ? 'Aktif' : 'Pasif'}</td>
                  <td className="px-4 py-3 space-x-2">
                    <button type="button" className="text-xs font-medium text-primary" onClick={() => setEditTarget(u)}>
                      Düzenle
                    </button>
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

      {editTarget && (
        <EditUserModal
          user={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => void refetch()}
        />
      )}
    </div>
  );
}
