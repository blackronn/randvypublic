'use client';
import { useEffect, useState } from 'react';
import { Check, Plus } from '@/components/icons';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { withAlpha } from './SectionRail';
import type { SectionPreset } from '@/types';

/**
 * "Hazir Bolumler" katalogu: iki tiklik kurulum.
 *
 * Isletmede zaten var olan adlar GIZLENMEZ, "Eklendi" olarak isaretlenir —
 * kullanici neyi eklediğini gormeli. Sunucu ayni adi zaten sessizce atlar.
 */

export interface CustomSectionInput {
  name: string;
  color: string;
}

interface Props {
  open: boolean;
  presets: SectionPreset[];
  /** Isletmede halihazirda tanimli bolum adlari. */
  existingNames: string[];
  saving: boolean;
  error: string;
  onClose: () => void;
  onSave: (names: string[], custom: CustomSectionInput | null) => void;
}

/** Ozel bolum icin hazir renkler — katalogla ayni paletten. */
const COLORS = ['#2F6FB0', '#C0568C', '#E08A2E', '#8E6BC4', '#D2555F', '#2E8B72', '#B8863B', '#4A93A8'];

/** Turkce buyuk/kucuk harf tuzagi ('i' -> 'İ') ad eslemesini bozar. */
const norm = (value: string) => value.trim().toLocaleLowerCase('tr');

export function SectionPresetPicker({
  open,
  presets,
  existingNames,
  saving,
  error,
  onClose,
  onSave,
}: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customColor, setCustomColor] = useState(COLORS[0]);
  const [localError, setLocalError] = useState('');

  // Modal her acilista temiz baslar; yarim kalan secim bir sonraki turu kirletmesin.
  useEffect(() => {
    if (!open) return;
    setSelected([]);
    setCustomOpen(false);
    setCustomName('');
    setCustomColor(COLORS[0]);
    setLocalError('');
  }, [open]);

  const taken = new Set(existingNames.map(norm));

  const toggle = (name: string) =>
    setSelected((cur) => (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]));

  const handleSave = () => {
    const custom = customOpen && customName.trim()
      ? { name: customName.trim(), color: customColor }
      : null;

    if (selected.length === 0 && !custom) {
      setLocalError('En az bir bölüm seç ya da kendi bölümünü yaz.');
      return;
    }
    if (custom && taken.has(norm(custom.name))) {
      setLocalError('Bu adda bir bölüm zaten var.');
      return;
    }
    setLocalError('');
    onSave(selected, custom);
  };

  return (
    <Modal open={open} onClose={onClose} title="Bölüm Ekle" size="md">
      <div className="space-y-5">
        <p className="text-sm text-ink-mid">
          Bölüm, hizmetlerin üstündeki organizasyon katıdır: Erkek Bölümü, Kadın Bölümü gibi.
          Kasa, müşteri defteri ve raporlar tek kalır.
        </p>

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-dim">
            Hazır bölümler
          </h4>
          {presets.length === 0 ? (
            <p className="text-sm text-ink-dim">Katalog yüklenemedi.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {presets.map((preset) => {
                const added = taken.has(norm(preset.name));
                const isSelected = selected.includes(preset.name);
                return (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={added}
                    onClick={() => toggle(preset.name)}
                    style={
                      isSelected
                        ? { backgroundColor: withAlpha(preset.color, 0.14), borderColor: preset.color }
                        : undefined
                    }
                    className={cn(
                      'relative flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors',
                      added
                        ? 'cursor-not-allowed border-border-soft bg-surface-low opacity-70'
                        : isSelected
                          ? 'border-primary'
                          : 'border-border-soft bg-white hover:border-primary/40',
                    )}
                  >
                    {/* Karti ayirt eden tek isaret renk: emoji yok. */}
                    <span
                      className="h-1.5 w-8 rounded-full"
                      style={{ backgroundColor: preset.color }}
                      aria-hidden
                    />
                    <span className="text-sm font-medium leading-tight">{preset.name}</span>
                    {added && <span className="text-[11px] text-ink-dim">Eklendi</span>}
                    {isSelected && !added && (
                      <span
                        className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: preset.color }}
                      >
                        <Check size={12} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border-soft p-3">
          {!customOpen ? (
            <button
              type="button"
              onClick={() => setCustomOpen(true)}
              className="flex items-center gap-1.5 text-sm font-medium text-primary"
            >
              <Plus size={14} /> Kendi bölümüm
            </button>
          ) : (
            <div className="space-y-3">
              <Input
                label="Bölüm Adı"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Erkek Bölümü"
              />
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-mid">Renk</label>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setCustomColor(color)}
                      aria-label={`Renk ${color}`}
                      className={cn(
                        'h-7 w-7 rounded-full border-2 transition-transform',
                        customColor === color ? 'scale-110 border-ink' : 'border-transparent',
                      )}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {(localError || error) && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{localError || error}</p>
        )}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">İptal</Button>
          <Button onClick={handleSave} loading={saving} className="flex-1">Ekle</Button>
        </div>
      </div>
    </Modal>
  );
}
