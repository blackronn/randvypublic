'use client';
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils';
import { withAlpha } from '@/components/business/services/SectionRail';
import { ALL_SECTIONS_KEY, type SectionTab } from '@/lib/service-sections';

/**
 * SectionTabs — musteri tarafindaki bolum seridi.
 *
 *   [Tümü 21] [• Erkek Bölümü 12] [• Kadın Bölümü 9]
 *
 * Panel seridinin (SectionRail) sade akrabasi: surukle-birak hedefi yok,
 * "Gizli" rozeti yok, "Bölüm ekle" yok, dikey ray yok. Panel serdinin bes
 * zorunlu surukle-birak prop'u musteri tarafinda karsiliksiz oldugu icin o
 * bilesen dogrudan kullanilamaz; ortak olan tek parca renk tonu hesabidir
 * (`withAlpha`) ve o da oradan aynen cagrilir.
 *
 * Ayirt edicilik yalnizca RENKLE saglanir — bolumun kendi rengi chip'in
 * basindaki nokta olur, emoji ikon kullanilmaz.
 *
 * Serit yalnizca `buildSectionTabs` dolu bir dizi dondurdugunde cizilir; tek
 * kovali listelerde (ornegin hic bolumu olmayan isletmede) hic gorunmez.
 */

interface Props {
  tabs: SectionTab[];
  activeKey: string;
  onSelect: (key: string) => void;
  className?: string;
}

// Donus tipi ACIKCA yazilir: pnpm kurulumunda cikarilan React tipi
// tasinabilir degil (TS2742) ve tsc yeni bir hata daha uretirdi.
export function SectionTabs({ tabs, activeKey, onSelect, className }: Props): ReactElement | null {
  // Gizleme karari bilesenin icinde: cagiran taraf kosul yazmak zorunda kalmasin.
  if (tabs.length === 0) return null;

  return (
    // -mx-1 px-1: kaydirirken aktif chip'in halkasi karta yapisik kalmasin.
    <div
      className={cn('flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-2 mb-4', className)}
      role="tablist"
      aria-label="Bölüm filtresi"
    >
      {tabs.map((tab) => {
        const active = tab.key === activeKey;
        const tint = withAlpha(tab.color, 0.14);
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(tab.key)}
            style={active && tint ? { backgroundColor: tint, borderColor: tab.color ?? undefined } : undefined}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-full border px-3 h-9 text-xs font-medium',
              'transition-colors whitespace-nowrap',
              active
                ? 'border-primary bg-primary/10 text-ink'
                : 'border-border-soft bg-white text-ink-mid hover:border-primary/40',
            )}
          >
            {/* "Tümü" bir bolum degil: rengi de yoktur, nokta cizilmez. */}
            {tab.key !== ALL_SECTIONS_KEY && tab.color && (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: tab.color }}
                aria-hidden
              />
            )}
            <span className={cn('truncate', active && 'font-semibold')}>{tab.label}</span>
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                active ? 'bg-white/70 text-ink' : 'bg-surface-low text-ink-dim',
              )}
            >
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
