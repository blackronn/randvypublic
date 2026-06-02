'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus, Pencil } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import type { BusinessStaff } from '@/types';

export default function StaffPage() {
  const { data: business } = useOwnedBusiness();
  const { data, isLoading } = useQuery({
    queryKey: ['staff', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessStaff[] }>(`/api/businesses/${business!.id}/staff`)
        .then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Personel"
        subtitle="Personel ekle, düzenle ve izinleri yönet"
        right={<Button size="sm"><Plus size={14} /> Personel Ekle</Button>}
      />

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-40" />)}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(data ?? []).map((s) => (
            <div key={s.id} className="bg-white rounded-xl border border-border-soft p-4 text-center">
              <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={72} className="mx-auto" />
              <p className="font-semibold mt-3">{s.firstName} {s.lastName}</p>
              {s.bio && <p className="text-xs text-ink-dim mt-1 line-clamp-2">{s.bio}</p>}
              <Button variant="outline" size="sm" className="mt-3 w-full">
                <Pencil size={12} /> Düzenle
              </Button>
            </div>
          ))}
          {(data ?? []).length === 0 && (
            <div className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-border-soft">
              Henüz personel yok.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
