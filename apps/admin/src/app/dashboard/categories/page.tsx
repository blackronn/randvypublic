'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface Category {
  id: string;
  name: string;
  slug: string;
  iconUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  _count: { businesses: number };
  children: Array<{ id: string; name: string; slug: string; sortOrder: number }>;
}

export default function CategoriesPage() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ name: '', slug: '', iconUrl: '' });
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

  const startEdit = (cat: Category) => {
    setEditId(cat.id);
    setEdit({ name: cat.name, slug: cat.slug, iconUrl: cat.iconUrl ?? '' });
  };

  const handleUpdate = async (id: string) => {
    if (!edit.name.trim() || !edit.slug.trim()) return;
    setSaving(true);
    try {
      await api.put(`/api/admin/categories/${id}`, {
        name: edit.name.trim(),
        slug: edit.slug.trim(),
        iconUrl: edit.iconUrl.trim() || null,
      });
      setEditId(null);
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
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={edit.name}
                        onChange={(e) => setEdit((f) => ({ ...f, name: e.target.value }))}
                        autoFocus
                        placeholder="Kategori adı"
                        className="flex-1 min-w-40 rounded-lg border px-3 py-2 text-sm"
                      />
                      <input
                        value={edit.slug}
                        onChange={(e) => setEdit((f) => ({ ...f, slug: e.target.value }))}
                        placeholder="slug"
                        className="w-44 rounded-lg border px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <input
                      value={edit.iconUrl}
                      onChange={(e) => setEdit((f) => ({ ...f, iconUrl: e.target.value }))}
                      placeholder="Görsel URL (boş = web'deki varsayılan görsel haritası kullanılır)"
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                    <p className="text-xs text-amber-600">
                      Slug’ı değiştirirsen web’deki /{cat.slug}/... linkleri ve kategori görsel eşleşmesi etkilenir.
                    </p>
                    <div className="flex gap-2">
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
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      {cat.iconUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cat.iconUrl} alt="" className="h-10 w-10 rounded-lg object-cover" />
                      ) : (
                        <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-xs text-slate-400">—</div>
                      )}
                      <div>
                        <p className="font-semibold">{cat.name}</p>
                        <p className="text-xs text-slate-500">
                          /{cat.slug} · {cat._count.businesses} işletme · sıra {cat.sortOrder}
                        </p>
                      </div>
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
                        onClick={() => startEdit(cat)}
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
