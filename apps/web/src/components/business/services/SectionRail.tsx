'use client';
import { Plus } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { BusinessSection } from '@/types';

/**
 * Bolum seridi: hizmet ekraninin BAGLAM secicisi.
 *
 * Bolum bir alan degil bir baglamdir — kullanici bir bolumun "icine girer" ve
 * orada calisir. Bu yuzden serit her zaman gorunur, hem filtre hem de
 * surukle-birak hedefidir.
 *
 * Genis ekranda sol rayda dikey, dar ekranda ustte yatay serit olarak cizilir;
 * markup tek, farki yalnizca flex yonu.
 */

/** Serit anahtarlari. Bolum kimlikleri UUID oldugu icin cakisma olmaz. */
export const ALL_KEY = 'all';
export const GENERAL_KEY = 'general';

export interface RailItem {
  key: string;
  label: string;
  /** Bolumu ayirt eden tek gorsel isaret; emoji kullanilmaz. */
  color?: string | null;
  count: number;
  section: BusinessSection | null;
  /** "Tumu" bir baglam degil filtredir; uzerine hizmet birakilamaz. */
  droppable: boolean;
  /** Gizlenmis (pasif) bolum. */
  hidden?: boolean;
}

interface Props {
  items: RailItem[];
  activeKey: string;
  /** Suruklemenin su an ustunde durdugu cip. */
  dropKey: string | null;
  /** Bir surukleme suruyor — serit "birakma bolgesi" gorunumune gecer. */
  dragging: boolean;
  /** Secim modunda cipe dokunmak "buraya tasi" demektir. */
  moveMode: boolean;
  onSelect: (key: string) => void;
  /** Bolum ekleme yetkisi yoksa gecilmez; serit yalnizca filtre olarak kalir. */
  onAdd?: () => void;
  onHoverTarget: (key: string | null) => void;
  onDropServices: (key: string) => void;
}

/** Bolum rengini arka plan tonuna cevirir; hex disi degerde stil uygulanmaz. */
export function withAlpha(hex: string | null | undefined, alpha: number): string | undefined {
  if (!hex) return undefined;
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return undefined;
  const value = parseInt(match[1], 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export function SectionRail({
  items,
  activeKey,
  dropKey,
  dragging,
  moveMode,
  onSelect,
  onAdd,
  onHoverTarget,
  onDropServices,
}: Props) {
  return (
    <div
      className={cn(
        'rounded-xl transition-colors',
        dragging && 'bg-primary/5 ring-1 ring-primary/20 p-2 -m-2',
      )}
    >
      <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-x-visible lg:pb-0">
        {items.map((item) => {
          const active = item.key === activeKey;
          const isDropTarget = item.droppable && dropKey === item.key;
          const tint = withAlpha(item.color, active ? 0.14 : 0.08);

          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(item.key)}
              onDragOver={(e) => {
                if (!item.droppable) return;
                // preventDefault olmadan tarayici birakmaya izin vermez.
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                onHoverTarget(item.key);
              }}
              onDragLeave={() => {
                if (!item.droppable) return;
                onHoverTarget(null);
              }}
              onDrop={(e) => {
                if (!item.droppable) return;
                e.preventDefault();
                onDropServices(item.key);
              }}
              style={
                active && tint
                  ? { backgroundColor: tint, borderColor: item.color ?? undefined }
                  : undefined
              }
              className={cn(
                'group flex shrink-0 items-center gap-2 rounded-full border px-3 h-9 text-xs font-medium',
                'transition-colors whitespace-nowrap',
                'lg:w-full lg:shrink lg:rounded-lg lg:h-10 lg:px-3 lg:text-sm',
                active
                  ? 'border-primary bg-primary/10 text-ink'
                  : 'border-border-soft bg-white text-ink-mid hover:border-primary/40',
                isDropTarget && 'border-dashed border-primary ring-2 ring-primary/30 bg-primary/10',
                moveMode && item.droppable && !isDropTarget && 'border-primary/50',
              )}
            >
              {/* pointer-events-none: cocuk ogeler dragleave'i titretmesin. */}
              <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
                {item.color && (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden
                  />
                )}
                <span className={cn('truncate', active && 'font-semibold')}>{item.label}</span>
                {item.hidden && (
                  <span className="rounded-full bg-surface-low px-1.5 py-0.5 text-[10px] text-ink-dim">
                    Gizli
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'pointer-events-none rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                  active ? 'bg-white/70 text-ink' : 'bg-surface-low text-ink-dim',
                )}
              >
                {item.count}
              </span>
            </button>
          );
        })}

        {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          title="Bölüm ekle"
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-border-soft',
            'px-3 h-9 text-xs font-medium text-ink-dim hover:border-primary hover:text-primary',
            'transition-colors lg:w-full lg:shrink lg:rounded-lg lg:h-10 lg:text-sm',
          )}
        >
          <Plus size={14} /> Bölüm ekle
        </button>
        )}
      </div>

      {dragging && (
        <p className="mt-2 text-center text-[11px] text-primary lg:text-left">
          Taşımak için bir bölümün üzerine bırak.
        </p>
      )}
      {!dragging && moveMode && (
        <p className="mt-2 text-center text-[11px] text-primary lg:text-left">
          Seçilenleri taşımak için bir bölüme dokun.
        </p>
      )}
    </div>
  );
}
