'use client';
import { useQuery } from '@tanstack/react-query';
import { Heart } from '@/components/icons';
import Link from 'next/link';
import { api } from '@/lib/api';
import { BusinessCard } from '@/components/business/BusinessCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import type { BusinessListItem } from '@/types';

export default function FavoritesPage(): React.JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ['favorites'],
    queryFn: () =>
      api
        .get('/api/favorites')
        .then((r) => {
          const d = (r.data?.data ?? r.data) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as BusinessListItem[];
        })
        .catch(() => [] as BusinessListItem[]),
  });

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Favorilerim</h1>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="aspect-[16/10]" />)}
        </div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Heart size={32} className="mx-auto text-ink-dim mb-3" />
          <h3 className="font-semibold mb-1">Henüz favori yok</h3>
          <p className="text-sm text-ink-dim mb-4">Beğendiğin işletmeleri favorilere ekle.</p>
          <Link href="/search"><Button>İşletme Bul</Button></Link>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {data!.map((b) => <BusinessCard key={b.id} business={b} />)}
        </div>
      )}
    </div>
  );
}
