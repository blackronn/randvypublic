import { create } from 'zustand';

/**
 * Durum çubuğunun (saat / çekim / pil) görünümü.
 *
 * `background` çubuğun arkasına boyanan renk, `style` ikonların rengi. İkisi
 * birlikte bildirilir; ayrı ayrı yönetilince "beyaz zemin + açık ikon" gibi
 * okunmaz kombinasyonlar oluşuyordu.
 */
export type StatusBarAppearance = {
  background: string;
  /** 'dark' = koyu (siyah) ikonlar, 'light' = açık (beyaz) ikonlar. */
  style: 'light' | 'dark';
};

/**
 * Uygulamanın geneli açık zeminli (beyaz kart / #f4f7f5 arka plan), bu yüzden
 * varsayılan beyaz şerit + koyu ikon. Ekranların çoğu hiçbir şey bildirmez ve
 * bunu kullanır; yalnızca üstü KOYU olan ekranlar kendi görünümünü bildirir.
 */
export const DEFAULT_STATUS_BAR_APPEARANCE: StatusBarAppearance = {
  background: '#FFFFFF',
  style: 'dark',
};

type Entry = { id: string; appearance: StatusBarAppearance };

interface StatusBarState {
  /**
   * Bildirim yığını. En SONA eklenen kazanır.
   *
   * Yığın, eskiden her ekranın kendi `<StatusBar>`'ını render etmesinden doğan
   * kararsızlığı çözüyor: o kurguda hangi bildirimin kazandığı mount sırasına
   * göre değişiyordu. Burada giriş/çıkış id ile yapıldığı için bir ekranın
   * kapanması başka bir ekranın bildirimini bozamaz.
   */
  stack: Entry[];
  declare: (id: string, appearance: StatusBarAppearance) => void;
  withdraw: (id: string) => void;
}

export const useStatusBarStore = create<StatusBarState>((set) => ({
  stack: [],
  declare: (id, appearance) =>
    set((s) => ({ stack: [...s.stack.filter((e) => e.id !== id), { id, appearance }] })),
  withdraw: (id) => set((s) => ({ stack: s.stack.filter((e) => e.id !== id) })),
}));

/** Şu an geçerli görünüm: yığının tepesi, yığın boşsa varsayılan. */
export function useCurrentStatusBarAppearance(): StatusBarAppearance {
  const top = useStatusBarStore((s) => s.stack[s.stack.length - 1]?.appearance);
  return top ?? DEFAULT_STATUS_BAR_APPEARANCE;
}
