'use client';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { formatPrice } from '@/lib/utils';

export default function CheckoutPage() {
  const { data: business } = useOwnedBusiness();
  const { data, isLoading } = useQuery({
    queryKey: ['checkouts', business?.id],
    queryFn: () => api.get<{ data: any[] }>(`/api/businesses/${business!.id}/checkouts`).then(unwrap),
    enabled: !!business,
  });

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader title="Checkout & Satışlar" subtitle="Gelir takibi, tip ve ödeme raporları" />

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="bg-white rounded-xl border border-border-soft overflow-hidden">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-ink-dim bg-surface-low">
              <tr>
                <th className="text-left p-3">Tarih</th>
                <th className="text-left p-3">Müşteri</th>
                <th className="text-left p-3">Ödeme</th>
                <th className="text-right p-3">Tutar</th>
                <th className="text-right p-3">Tip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {(data ?? []).map((c: any) => (
                <tr key={c.id}>
                  <td className="p-3">{new Date(c.createdAt).toLocaleDateString('tr-TR')}</td>
                  <td className="p-3">{c.customer?.firstName} {c.customer?.lastName}</td>
                  <td className="p-3"><Badge variant="neutral">{c.method ?? 'CASH'}</Badge></td>
                  <td className="p-3 text-right font-medium">{formatPrice(c.totalAmount ?? 0)}</td>
                  <td className="p-3 text-right text-success">{formatPrice(c.tip ?? 0)}</td>
                </tr>
              ))}
              {(data ?? []).length === 0 && (
                <tr><td colSpan={5} className="p-12 text-center text-ink-dim">Henüz işlem yok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
