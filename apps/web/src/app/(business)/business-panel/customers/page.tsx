'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Phone, Mail } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Input } from '@/components/ui/Input';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  appointmentCount?: number;
  totalSpent?: number;
  lastVisitAt?: string;
}

export default function CustomersPage() {
  const { data: business } = useOwnedBusiness();
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['customers', business?.id, search],
    queryFn: () =>
      api
        .get<{ data: Customer[] }>(`/api/businesses/${business!.id}/customers`, {
          params: { search: search || undefined },
        })
        .then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader title="Müşteriler" subtitle={`${data?.length ?? 0} müşteri`} />

      <Input
        icon={<Search size={16} />}
        placeholder="İsim, e-posta veya telefon ara..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-6 max-w-md"
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          Henüz müşteri yok.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {data!.map((c) => (
            <div key={c.id} className="p-4 flex items-center gap-4">
              <Avatar src={c.avatarUrl} name={`${c.firstName} ${c.lastName}`} size={44} />
              <div className="flex-1 min-w-0">
                <p className="font-medium">{c.firstName} {c.lastName}</p>
                <div className="flex flex-wrap gap-3 text-xs text-ink-dim mt-0.5">
                  {c.email && <span className="flex items-center gap-1"><Mail size={11} />{c.email}</span>}
                  {c.phone && <span className="flex items-center gap-1"><Phone size={11} />{c.phone}</span>}
                </div>
              </div>
              <div className="text-right text-xs text-ink-dim hidden sm:block">
                <p>{c.appointmentCount ?? 0} randevu</p>
                {c.lastVisitAt && <p>Son: {new Date(c.lastVisitAt).toLocaleDateString('tr-TR')}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
