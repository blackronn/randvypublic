import { BadgeCheck, CreditCard } from '@/components/icons';

export function PaymentTrustBar({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={[
        'rounded-xl border border-border-soft bg-surface-low',
        compact ? 'px-3 py-2.5' : 'px-4 py-3',
        className,
      ].join(' ')}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-mid">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <BadgeCheck size={14} className="text-primary" />
            Güvenli ödeme
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BadgeCheck size={14} className="text-primary" />
            256-bit SSL sertifikası
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CreditCard size={14} className="text-primary" />
            Visa ve Mastercard
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-ink">
          <img
            src="/payment/iyzico-pay.svg"
            alt="iyzico ile öde"
            className="h-7 w-auto"
          />
          <img src="/payment/visa.svg" alt="Visa" className="h-6 w-auto" />
          <img src="/payment/mastercard.svg" alt="Mastercard" className="h-6 w-auto" />
        </div>
      </div>
    </div>
  );
}
