'use client';
/**
 * Raporlar > Kasa Raporu
 *
 * Gelir YALNIZCA tahsilatlardan (checkout_payments) hesaplanır; adisyonun kendi
 * tutarından değil. Böylece veresiye satışta sadece tahsil edilen tutar, borç
 * tahsilatı ise tahsil edildiği tarihte kasaya yansır ve aynı para iki kez
 * sayılmaz. Tarih aralıkları sunucuda İstanbul saatine göre yorumlanır.
 *
 * Rapor işletme sahibine özeldir; uç `requireRole('BUSINESS_OWNER')` ile korunur.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { NoPermission } from '@/components/business/NoPermission';
import { DatePresetFilter } from '@/components/business/DatePresetFilter';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABEL,
  type DatePresetKey,
  type PaymentMethod,
  formatDay,
  money,
  presetRange,
} from '@/lib/panel-finance';

type Breakdown = Record<PaymentMethod, number> & { total: number };

interface CashReport {
  income: Breakdown;
  expense: Breakdown;
  summary: { totalIncome: number; totalExpense: number; totalRefund?: number; net: number };
  counts: { payments: number; expenses: number };
}

export default function CashReportPage() {
  const { data: business } = useOwnedBusiness();
  const { can, isLoading: permsLoading } = useMyPermissions();
  const businessId = business?.id;
  const canView = can(PERMISSIONS.CASH_REPORT_VIEW);
  // Gecmis gunler ayri anahtar: bugunku kasayi goren herkes dun'u gormez.
  const canSeeHistory = can(PERMISSIONS.CASH_REPORT_HISTORY);
  const [preset, setPreset] = useState<DatePresetKey>('today');
  const range = useMemo(() => presetRange(preset), [preset]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['biz-cash-report', businessId, range.from, range.to],
    queryFn: () =>
      api
        .get<{ data: CashReport }>(`/api/businesses/${businessId}/cash-report`, {
          params: { from: range.from, to: range.to },
        })
        .then(unwrap),
    enabled: !!businessId && canView,
  });

  if (!permsLoading && !canView) return <NoPermission />;

  const net = data?.summary.net ?? 0;

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader
        title="Kasa Raporu"
        subtitle="Ödeme yöntemine göre gelir, masraf ve net kasa"
      />

      <DatePresetFilter
        value={preset}
        onChange={setPreset}
        className="mb-5"
        allow={canSeeHistory ? undefined : ['today']}
      />

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <div className="grid sm:grid-cols-2 gap-4">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        </div>
      ) : isError || !data ? (
        <PanelErrorBox message="Kasa raporu yüklenemedi." onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-border-soft p-6">
            <p className="text-xs text-ink-dim">Net kasa</p>
            <p
              className={cn(
                'text-4xl font-bold mt-1',
                net >= 0 ? 'text-primary' : 'text-danger',
              )}
            >
              {money(net)}
            </p>
            <p className="text-sm text-ink-dim mt-2">
              {money(data.summary.totalIncome)} gelir
              {(data.summary.totalRefund ?? 0) > 0 && <> − {money(data.summary.totalRefund ?? 0)} iade</>}
              {' '}− {money(data.summary.totalExpense)} masraf
            </p>
            <p className="text-xs text-ink-dim mt-1">
              {formatDay(range.from)} – {formatDay(range.to)} · {data.counts.payments} tahsilat,{' '}
              {data.counts.expenses} masraf
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <BreakdownCard
              title="Gelirler"
              breakdown={data.income}
              accentClass="text-success"
            />
            <BreakdownCard
              title="Masraflar"
              breakdown={data.expense}
              accentClass="text-danger"
            />
          </div>

          <p className="text-xs text-ink-dim leading-relaxed">
            Gelir satırları yalnızca tahsil edilen tutarları içerir. Veresiye satışta adisyonun
            tamamı değil, o gün tahsil edilen kısım kasaya yazılır; kalan tutar sonradan tahsil
            edildiğinde tahsilat tarihine düşer. İptal edilen adisyon, tahsilat ve masraflar
            rapora girmez.
          </p>
        </div>
      )}
    </div>
  );
}

function BreakdownCard({
  title,
  breakdown,
  accentClass,
}: {
  title: string;
  breakdown: Breakdown;
  accentClass: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-border-soft p-5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-3">
        {title}
      </h3>
      <div className="divide-y divide-border-soft">
        {PAYMENT_METHODS.map((method) => (
          <div key={method} className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-ink-mid">{PAYMENT_METHOD_LABEL[method]}</span>
            <span className="font-medium">{money(breakdown[method] ?? 0)}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between pt-3 mt-1 border-t border-border-soft">
        <span className="text-sm font-semibold">Genel toplam</span>
        <span className={cn('text-lg font-bold', accentClass)}>{money(breakdown.total)}</span>
      </div>
    </div>
  );
}
