'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, Eye, EyeOff, Trash2 } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface ReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  isVisible: boolean;
  createdAt: string;
  business: { id: string; name: string; slug: string };
  customer: { id: string; firstName: string; lastName: string; email: string };
}

interface ListResult {
  items: ReviewRow[];
  total: number;
  hasNext: boolean;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={i <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'} />
      ))}
    </span>
  );
}

export default function ReviewsPage() {
  const [search, setSearch] = useState('');
  const [rating, setRating] = useState('');
  const [hidden, setHidden] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-reviews', search, rating, hidden, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (rating) params.set('rating', rating);
      if (hidden) params.set('hidden', hidden);
      const { data: res } = await api.get<ApiSuccess<ListResult>>(`/api/admin/reviews?${params}`);
      return res.data;
    },
  });

  const toggleVisibility = async (r: ReviewRow) => {
    setMsg(null);
    await api.patch(`/api/admin/reviews/${r.id}`, { isVisible: !r.isVisible });
    setMsg(!r.isVisible ? 'Yorum görünür yapıldı, puan yeniden hesaplandı' : 'Yorum gizlendi, puan yeniden hesaplandı');
    void refetch();
  };

  const deleteReview = async (r: ReviewRow) => {
    if (!window.confirm(`${r.business.name} işletmesine yapılan bu yorum KALICI silinecek. Emin misin?`)) return;
    setMsg(null);
    await api.delete(`/api/admin/reviews/${r.id}`);
    setMsg('Yorum silindi, puan yeniden hesaplandı');
    void refetch();
  };

  return (
    <div>
      <Header title="Yorumlar" subtitle={`${data?.total ?? 0} yorum — gizle/göster puanı anında yeniden hesaplar`} />

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          placeholder="Yorum / işletme / müşteri ara..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="w-64 rounded-lg border px-3 py-2 text-sm"
        />
        <select value={rating} onChange={(e) => { setRating(e.target.value); setPage(1); }}
          className="rounded-lg border px-3 py-2 text-sm">
          <option value="">Tüm puanlar</option>
          {[1, 2, 3, 4, 5].map((r) => (
            <option key={r} value={r}>{r} yıldız</option>
          ))}
        </select>
        <select value={hidden} onChange={(e) => { setHidden(e.target.value); setPage(1); }}
          className="rounded-lg border px-3 py-2 text-sm">
          <option value="">Hepsi</option>
          <option value="false">Görünür</option>
          <option value="true">Gizli</option>
        </select>
      </div>

      {msg && <p className="mb-3 text-sm font-medium text-emerald-600">{msg}</p>}

      {isLoading ? (
        <p className="text-slate-400">Yükleniyor...</p>
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="rounded-xl border bg-white p-10 text-center text-slate-400">Yorum bulunamadı</div>
      ) : (
        <div className="space-y-3">
          {data?.items.map((r) => (
            <div key={r.id} className={`rounded-xl border bg-white p-4 ${!r.isVisible ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Stars rating={r.rating} />
                    <span className="text-sm font-medium text-slate-800">{r.business.name}</span>
                    {!r.isVisible && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Gizli</span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{r.comment || <em className="text-slate-400">Yorum metni yok</em>}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {r.customer.firstName} {r.customer.lastName} ({r.customer.email}) ·{' '}
                    {new Date(r.createdAt).toLocaleString('tr-TR')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleVisibility(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    title={r.isVisible ? 'Gizle (puandan düşer)' : 'Göster (puana dahil olur)'}
                  >
                    {r.isVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                    {r.isVisible ? 'Gizle' : 'Göster'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteReview(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={13} />
                    Sil
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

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
