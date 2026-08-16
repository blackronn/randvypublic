'use client';
import { DATE_PRESETS, type DatePresetKey } from '@/lib/panel-finance';
import { cn } from '@/lib/utils';

/**
 * Rapor ekranlarının ortak tarih filtresi. Mobil paneldeki kısayollarla aynı
 * seçenekleri sunar; seçilen aralık API'ye YYYY-MM-DD olarak gider ve sunucu
 * tarafında İstanbul gün başı/sonu olarak yorumlanır.
 */
export function DatePresetFilter({
  value,
  onChange,
  className,
}: {
  value: DatePresetKey;
  onChange: (key: DatePresetKey) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)} role="group" aria-label="Tarih aralığı">
      {DATE_PRESETS.map((preset) => {
        const active = value === preset.key;
        return (
          <button
            key={preset.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(preset.key)}
            className={cn(
              'h-9 px-3.5 rounded-full border text-sm font-medium transition-colors',
              active
                ? 'border-primary bg-primary-100 text-primary'
                : 'border-border-soft bg-white text-ink-dim hover:text-ink',
            )}
          >
            {preset.label}
          </button>
        );
      })}
    </div>
  );
}
