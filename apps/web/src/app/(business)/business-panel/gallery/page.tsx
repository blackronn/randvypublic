'use client';
import { useQuery } from '@tanstack/react-query';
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
  const { data, isLoading } = useQuery({
    queryKey: ['gallery', business?.id],
    queryFn: () =>
      api.get<{ data: Image[] }>(`/api/businesses/${business!.id}/images`).then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Galeri"
        subtitle="İşletme fotoğraflarını düzenle"
        right={<Button size="sm"><Plus size={14} /> Fotoğraf Yükle</Button>}
      />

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
              <button className="absolute top-2 right-2 p-1.5 bg-white/95 rounded-md opacity-0 group-hover:opacity-100 transition-opacity">
                <Trash2 size={14} className="text-danger" />
              </button>
            </div>
          ))}
          {(data ?? []).length === 0 && (
            <div className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-border-soft">
              Henüz fotoğraf yok.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
