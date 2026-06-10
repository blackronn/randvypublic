'use client';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { resolveImageUrl } from '@/lib/resolve-url';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface Image { id: string; url: string }

export default function GalleryPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['gallery', business?.id],
    queryFn: () =>
      api.get<{ data: Image[] }>(`/api/businesses/${business!.id}/images`).then(unwrap),
    enabled: !!business,
  });

  const onFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // aynı dosyayı tekrar seçebilmek için sıfırla
    if (!files.length || !business) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('image', file);
        // 1) Dosyayı GCS'e yükle (webp'e çevrilir) → url
        const up = await api.post('/api/upload/image?type=gallery', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const url = ((up.data?.data ?? up.data) as { url?: string })?.url;
        // 2) url'i galeriye ekle
        if (url) await api.post(`/api/businesses/${business.id}/images`, { url });
      }
      await qc.invalidateQueries({ queryKey: ['gallery', business.id] });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ??
          err?.response?.data?.error ??
          'Fotoğraf yüklenemedi. Dosya türünü/boyutunu kontrol edip tekrar dene.',
      );
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (imageId: string) => {
    if (!business) return;
    if (!window.confirm('Bu fotoğrafı silmek istediğine emin misin?')) return;
    try {
      await api.delete(`/api/businesses/${business.id}/images/${imageId}`);
      await qc.invalidateQueries({ queryKey: ['gallery', business.id] });
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'Fotoğraf silinemedi.');
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Galeri"
        subtitle="İşletme fotoğraflarını düzenle"
        right={
          <Button size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
            <Plus size={14} /> Fotoğraf Yükle
          </Button>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={onFiles}
      />

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {[...Array(8)].map((_, i) => <Skeleton key={i} className="aspect-square" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {(data ?? []).map((img) => (
            <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveImageUrl(img.url)} alt="" className="w-full h-full object-cover" />
              <button
                onClick={() => onDelete(img.id)}
                aria-label="Fotoğrafı sil"
                className="absolute top-2 right-2 p-1.5 bg-white/95 rounded-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white"
              >
                <Trash2 size={14} className="text-danger" />
              </button>
            </div>
          ))}
          {(data ?? []).length === 0 && (
            <button
              onClick={() => fileRef.current?.click()}
              className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-dashed border-border-soft hover:border-primary/40 transition-colors"
            >
              Henüz fotoğraf yok. <span className="text-primary font-medium">Fotoğraf yüklemek için tıkla.</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
