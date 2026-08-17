'use client';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { resolveImageUrl } from '@/lib/resolve-url';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

interface Image { id: string; url: string }
interface PortfolioImage { id: string; url: string; caption?: string | null }

export default function GalleryPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();
  // Salon galerisi ile yapilan isler portfolyosu ayri anahtarlar.
  const canManageGallery = can(PERMISSIONS.GALLERY_MANAGE);
  const canManagePortfolio = can(PERMISSIONS.PORTFOLIO_MANAGE);
  const fileRef = useRef<HTMLInputElement>(null);
  const portfolioFileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingPortfolio, setUploadingPortfolio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['gallery', business?.id],
    queryFn: () =>
      api.get<{ data: Image[] }>(`/api/businesses/${business!.id}/images`).then(unwrap),
    enabled: !!business,
  });

  const { data: portfolio, isLoading: portfolioLoading } = useQuery({
    queryKey: ['portfolio', business?.id],
    queryFn: () =>
      api.get<{ data: PortfolioImage[] }>(`/api/businesses/${business!.id}/portfolio`).then(unwrap),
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

  const onPortfolioFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length || !business) return;
    const currentCount = portfolio?.length ?? 0;
    const availableSlots = Math.max(0, 10 - currentCount);
    if (availableSlots === 0) {
      setError('Portfolyo limiti dolu. En fazla 10 fotoğraf ekleyebilirsin.');
      return;
    }
    setError(null);
    setUploadingPortfolio(true);
    try {
      for (const file of files.slice(0, availableSlots)) {
        const fd = new FormData();
        fd.append('image', file);
        const up = await api.post('/api/upload/image?type=portfolio', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const url = ((up.data?.data ?? up.data) as { url?: string })?.url;
        if (url) await api.post(`/api/businesses/${business.id}/portfolio`, { url });
      }
      await qc.invalidateQueries({ queryKey: ['portfolio', business.id] });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ??
          err?.response?.data?.error ??
          'Portfolyo fotoğrafı yüklenemedi. Dosya türünü/boyutunu kontrol edip tekrar dene.',
      );
    } finally {
      setUploadingPortfolio(false);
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

  const onPortfolioDelete = async (imageId: string) => {
    if (!business) return;
    if (!window.confirm('Bu portfolyo fotoğrafını silmek istediğine emin misin?')) return;
    try {
      await api.delete(`/api/businesses/${business.id}/portfolio/${imageId}`);
      await qc.invalidateQueries({ queryKey: ['portfolio', business.id] });
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'Portfolyo fotoğrafı silinemedi.');
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Galeri"
        subtitle="İşletme fotoğraflarını düzenle"
        right={
          canManageGallery ? (
            <Button size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
              <Plus size={14} /> Fotoğraf Yükle
            </Button>
          ) : undefined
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
      <input
        ref={portfolioFileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={onPortfolioFiles}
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
              {canManageGallery && (
                <button
                  onClick={() => onDelete(img.id)}
                  aria-label="Fotoğrafı sil"
                  className="absolute top-2 right-2 p-1.5 bg-white/95 rounded-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white"
                >
                  <Trash2 size={14} className="text-danger" />
                </button>
              )}
            </div>
          ))}
          {(data ?? []).length === 0 && (
            canManageGallery ? (
              <button
                onClick={() => fileRef.current?.click()}
                className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-dashed border-border-soft hover:border-primary/40 transition-colors"
              >
                Henüz fotoğraf yok. <span className="text-primary font-medium">Fotoğraf yüklemek için tıkla.</span>
              </button>
            ) : (
              <p className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-dashed border-border-soft">
                Henüz fotoğraf yok.
              </p>
            )
          )}
        </div>
      )}

      <div className="mt-10">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-semibold">Portfolyo</h2>
            <p className="text-sm text-ink-dim mt-1">
              İşletme fotoğraflarından ayrı, yapılan işleri sergilemek için en fazla 10 fotoğraf yükle.
            </p>
          </div>
          {canManagePortfolio && (
            <Button
              size="sm"
              variant="outline"
              loading={uploadingPortfolio}
              disabled={(portfolio?.length ?? 0) >= 10}
              onClick={() => portfolioFileRef.current?.click()}
            >
              <Plus size={14} /> Portfolyo Ekle ({portfolio?.length ?? 0}/10)
            </Button>
          )}
        </div>

        {portfolioLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[...Array(5)].map((_, i) => <Skeleton key={i} className="aspect-square" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {(portfolio ?? []).map((img) => (
              <div key={img.id} className="relative group aspect-square rounded-lg overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={resolveImageUrl(img.url)} alt="" className="w-full h-full object-cover" />
                {canManagePortfolio && (
                  <button
                    onClick={() => onPortfolioDelete(img.id)}
                    aria-label="Portfolyo fotoğrafını sil"
                    className="absolute top-2 right-2 p-1.5 bg-white/95 rounded-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white"
                  >
                    <Trash2 size={14} className="text-danger" />
                  </button>
                )}
              </div>
            ))}
            {(portfolio ?? []).length === 0 && (
              canManagePortfolio ? (
                <button
                  onClick={() => portfolioFileRef.current?.click()}
                  className="col-span-full p-10 text-center text-ink-dim bg-white rounded-xl border border-dashed border-border-soft hover:border-primary/40 transition-colors"
                >
                  Henüz portfolyo yok. <span className="text-primary font-medium">İlk işi yüklemek için tıkla.</span>
                </button>
              ) : (
                <p className="col-span-full p-10 text-center text-ink-dim bg-white rounded-xl border border-dashed border-border-soft">
                  Henüz portfolyo yok.
                </p>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
