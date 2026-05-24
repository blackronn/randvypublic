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

  const handleDelete = async (id: string, businessCount: number) => {
    if (businessCount > 0) {
      alert('İşletmesi olan kategori silinemez');
      return;
    }
    if (!confirm('Kategori silinsin mi?')) return;
    await api.delete(`/api/admin/categories/${id}`);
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
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold">{cat.name}</p>
                  <p className="text-xs text-slate-500">
                    /{cat.slug} · {cat._count.businesses} işletme · sıra {cat.sortOrder}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(cat.id, cat._count.businesses)}
                  className="text-sm text-red-600"
                >
                  Sil
                </button>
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
