'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, CreditCard } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

export default function SubscriptionPage() {
  const { data: business } = useOwnedBusiness();

  const { data: current, isLoading: loadingCur } = useQuery({
    queryKey: ['subscription', business?.id],
    queryFn: () =>
      api.get<{ data: any }>(`/api/businesses/${business!.id}/subscription`).then(unwrap),
    enabled: !!business,
  });

  const { data: plansResp } = useQuery({
    queryKey: ['subscription-plans', business?.id],
    queryFn: () =>
      api.get<{ data: { plans: Plan[]; provider: string } }>(
        `/api/businesses/${business!.id}/subscription/plans`,
      ).then(unwrap),
    enabled: !!business,
  });

  const plans = plansResp?.plans ?? [];

  const checkout = async (plan: string) => {
    if (!business) return;
    const res = await api.post<{ data: { checkoutUrl: string } }>(
      `/api/businesses/${business.id}/subscription/checkout`,
      {
        plan,
        successUrl: `${window.location.origin}/business-panel/subscription?success=1`,
        cancelUrl: `${window.location.origin}/business-panel/subscription?cancelled=1`,
      },
    );
    window.location.href = res.data.data.checkoutUrl;
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader title="Abonelik" subtitle="Plan detayları ve ödeme geçmişi" />

      {loadingCur ? (
        <Skeleton className="h-32 mb-6" />
      ) : current ? (
        <div className="bg-white rounded-xl border border-border-soft p-5 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <Badge variant={current.status === 'ACTIVE' ? 'success' : 'warning'}>
                {current.status}
              </Badge>
              <h3 className="font-semibold mt-2 text-lg">{current.plan}</h3>
              <p className="text-sm text-ink-dim">
                Bitiş: {new Date(current.endDate).toLocaleDateString('tr-TR')}
              </p>
            </div>
            <CreditCard size={32} className="text-primary" />
          </div>
        </div>
      ) : null}

      <h3 className="font-semibold mb-3">Planlar</h3>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {plans.map((p) => (
          <div key={p.key} className="bg-white rounded-xl border border-border-soft p-5 flex flex-col">
            <h4 className="font-semibold">{p.label}</h4>
            <p className="text-3xl font-bold text-primary mt-2">
              ₺{(p.amountKurus / 100).toLocaleString('tr-TR')}
            </p>
            <p className="text-xs text-ink-dim">/ {p.months} ay</p>
            <ul className="mt-4 space-y-1.5 text-sm flex-1">
              <li className="flex gap-2"><Check size={14} className="text-success" /> Sınırsız randevu</li>
              <li className="flex gap-2"><Check size={14} className="text-success" /> Tüm raporlar</li>
              <li className="flex gap-2"><Check size={14} className="text-success" /> Personel yönetimi</li>
            </ul>
            <Button onClick={() => checkout(p.key)} className="mt-4" fullWidth>
              Satın Al
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
