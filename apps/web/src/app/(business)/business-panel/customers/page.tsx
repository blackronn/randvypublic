'use client';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Phone, Mail } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice } from '@/lib/utils';

interface Customer {
  id: string;
  firstName: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  totalAppointments?: number;
  appointmentCount?: number;
  totalSpent?: number;
  lastAppointmentAt?: string | null;
  lastVisitAt?: string | null;
  linkedUser?: { avatarUrl?: string | null; email?: string | null };
}

interface CustomersResponse {
  customers: Customer[];
  total: number;
}

// Stable hash-based avatar color
const AVATAR_COLORS = [
  'bg-violet-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500',
  'bg-blue-500', 'bg-pink-500', 'bg-teal-500', 'bg-orange-500',
];

function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function initials(c: Customer): string {
  const first = c.firstName?.[0] ?? '';
  const last = c.lastName?.[0] ?? '';
  return `${first}${last}`.toUpperCase() || '?';
}

export default function CustomersPage() {
  const { data: business } = useOwnedBusiness();
  const [query, setQuery] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['biz-customers', business?.id, query],
    queryFn: () =>
      api
        .get<{ data: CustomersResponse }>(`/api/businesses/${business!.id}/customers`, {
          params: { search: query.trim() || undefined },
        })
        .then(unwrap),
    enabled: !!business,
  });

  const customers = useMemo(() => data?.customers ?? [], [data]);
  const total = data?.total ?? customers.length;

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader title="Müşteriler" subtitle={`${total} kişi`} />

      <Input
        icon={<Search size={16} />}
        placeholder="İsim, telefon veya e-posta ara..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mb-6 max-w-md"
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : customers.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          {query ? 'Eşleşen müşteri bulunamadı.' : 'Henüz müşteri yok.'}
        </div>
      ) : (
        <div className="space-y-2">
          {customers.map((c) => {
            const lastVisit = c.lastAppointmentAt ?? c.lastVisitAt;
            const apptCount = c.totalAppointments ?? c.appointmentCount;
            const email = c.email ?? c.linkedUser?.email;
            const subtitle = c.phone ?? email;

            return (
              <div
                key={c.id}
                className="bg-white rounded-xl border border-border-soft p-4 flex items-center gap-4 hover:border-primary/30 hover:shadow-soft transition-all"
              >
                <div className={`w-11 h-11 rounded-full grid place-items-center text-white font-bold text-sm shrink-0 ${avatarColor(c.id)}`}>
                  {initials(c)}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">
                    {c.firstName} {c.lastName ?? ''}
                  </p>
                  {subtitle && (
                    <p className="text-xs text-ink-dim mt-0.5 truncate flex items-center gap-1">
                      {c.phone ? <Phone size={11} /> : <Mail size={11} />}
                      {subtitle}
                    </p>
                  )}
                  {lastVisit && (
                    <p className="text-[11px] text-ink-dim mt-0.5">
                      Son randevu: {new Date(lastVisit).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  {apptCount !== undefined && apptCount > 0 && (
                    <p className="text-xs text-ink-dim">{apptCount} randevu</p>
                  )}
                  {c.totalSpent !== undefined && c.totalSpent > 0 && (
                    <p className="text-sm font-semibold text-primary mt-0.5">
                      {formatPrice(c.totalSpent)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
