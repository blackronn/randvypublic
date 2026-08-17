/**
 * İşletme paneli finans ekranlarının ortak yardımcıları.
 *
 * Tutarlar API'de kuruş (tam sayı) tutulur; `money()` görüntüleme için ₺'ye
 * çevirir. Mobil taraftaki `constants/payment.ts` ve `utils/date-presets.ts`
 * ile birebir aynı davranışı verir ki iki panelde aynı rakamlar görünsün.
 */

/** Ödeme yöntemleri — API'deki CheckoutPaymentMethod ile birebir. */
export const PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'ONLINE', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Nakit',
  CARD: 'Kredi Kartı',
  TRANSFER: 'Havale',
  ONLINE: 'Online Ödeme',
  OTHER: 'Diğer',
};

/** Kuruşu ₺ olarak biçimlendirir. */
export function money(kurus: number | null | undefined): string {
  const value = (kurus ?? 0) / 100;
  return `₺${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Kullanıcının girdiği "12,50" / "12.50" metnini kuruşa çevirir. */
export function parseAmountToKurus(text: string): number {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100);
}

// ─── Tarih aralığı kısayolları ───────────────────────────────────────────────

export type DatePresetKey =
  | 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth';

export const DATE_PRESETS: Array<{ key: DatePresetKey; label: string }> = [
  { key: 'today', label: 'Bugün' },
  { key: 'yesterday', label: 'Dün' },
  { key: 'last7', label: 'Son 7 gün' },
  { key: 'last30', label: 'Son 30 gün' },
  { key: 'thisMonth', label: 'Bu ay' },
  { key: 'lastMonth', label: 'Geçen ay' },
];

export function isoDate(date: Date): string {
  // Yerel gün kaymasın diye öğle vaktinden formatlıyoruz.
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  return local.toISOString().slice(0, 10);
}

export function presetRange(key: DatePresetKey): { from: string; to: string } {
  const now = new Date();

  switch (key) {
    case 'today':
      return { from: isoDate(now), to: isoDate(now) };
    case 'yesterday': {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      return { from: isoDate(d), to: isoDate(d) };
    }
    case 'last7': {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { from: isoDate(d), to: isoDate(now) };
    }
    case 'last30': {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      return { from: isoDate(d), to: isoDate(now) };
    }
    case 'lastMonth': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: isoDate(start), to: isoDate(end) };
    }
    case 'thisMonth':
    default:
      return {
        from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: isoDate(now),
      };
  }
}

/** Tarihi "12.08.2026" biçiminde gösterir. */
export function formatDay(value: string | Date): string {
  return new Date(value).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
