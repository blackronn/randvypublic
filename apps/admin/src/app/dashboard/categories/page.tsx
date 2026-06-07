'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface Category {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  _count: { businesses: number };
  children: Array<{ id: string; name: string; slug: string; sortOrder: number }>;
}

export default function CategoriesPage() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: categories, isLoading, refetch } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Category[]>>('/api/admin/categories');
      return res.data;
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !slug.trim()) return;
    await api.post('/api/admin/categories', { name: name.trim(), slug: slug.trim() });
    setName('');
    setSlug('');
    void refetch();
  };

  const startEdit = (id: string, currentName: string) => {
    setEditId(id);
    setEditName(currentName);
  };

  const handleUpdate = async (id: string) => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      await api.put(`/api/admin/categories/${id}`, { name: editName.trim() });
      setEditId(null);
      setEditName('');
      void refetch();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, businessCount: number) => {
    if (businessCount > 0) {
      alert('İşletmesi olan kategori silinemez');
      return;
    }
    if (!confirm('Kategori silinsin mi?')) return;
    await api.delete(`/api/admin/categories/${id}`);
    void refetch();
  };

  // Sıralama: küçük sayı önce gösterilir. Değeri değiştir → liste yeniden sıralanır.
  const saveSortOrder = async (id: string, value: number, current: number) => {
    if (Number.isNaN(value) || value === current) return;
    await api.put(`/api/admin/categories/${id}`, { sortOrder: value });
    void refetch();
  };

  return (
    <div>
      <Header title="Kategori Yönetimi" />

      <form onSubmit={handleCreate} className="mb-6 flex flex-wrap gap-3 rounded-xl border bg-white p-4">
        <input
          placeholder="Kategori adı"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm"
        />
        <input
          placeholder="slug-ornek"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white">
          Ekle
        </button>
      </form>

      {isLoading ? (
        <p className="text-slate-500">Yükleniyor...</p>
      ) : (
        <div className="space-y-4">
          {categories?.map((cat) => (
            <div key={cat.id} className="rounded-xl border bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                {editId === cat.id ? (
                  <>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleUpdate(cat.id);
                        if (e.key === 'Escape') setEditId(null);
                      }}
                      className="flex-1 rounded-lg border px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUpdate(cat.id)}
                      disabled={saving}
                      className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {saving ? 'Kaydediliyor…' : 'Kaydet'}
                    </button>
                    <button type="button" onClick={() => setEditId(null)} className="text-sm text-slate-500">
                      İptal
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="font-semibold">{cat.name}</p>
                      <p className="text-xs text-slate-500">
                        /{cat.slug} · {cat._count.businesses} işletme · sıra {cat.sortOrder}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-xs text-slate-500">
                        Sıra
                        <input
                          type="number"
                          defaultValue={cat.sortOrder}
                          onBlur={(e) => void saveSortOrder(cat.id, Number(e.target.value), cat.sortOrder)}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                          className="w-16 rounded-lg border px-2 py-1 text-sm"
                          title="Küçük sayı listede önce gösterilir"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => startEdit(cat.id, cat.name)}
                        className="text-sm font-medium text-primary"
                      >
                        Düzenle
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(cat.id, cat._count.businesses)}
                        className="text-sm text-red-600"
                      >
                        Sil
                      </button>
                    </div>
                  </>
                )}
              </div>
              {cat.children.length > 0 && (
                <ul className="mt-3 ml-4 space-y-1 text-sm text-slate-600">
                  {cat.children.map((c) => (
                    <li key={c.id}>
                      ↳ {c.name} ({c.slug})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
