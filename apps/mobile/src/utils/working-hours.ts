import type { StaffWorkHour } from '@/types/business-panel';

/** Hazır randevu aralığı seçenekleri (dk). Bunların dışındaki değer "Özel"dir. */
export const PRESET_SLOT_INTERVALS: readonly number[] = [15, 30, 45, 60];

/** Sunucu doğrulayıcısı (staff.validators) ile aynı sınırlar. */
export const MIN_SLOT_INTERVAL = 5;
export const MAX_SLOT_INTERVAL = 240;

const DEFAULT_OPEN = '09:00';
const DEFAULT_CLOSE = '18:00';

/**
 * Saat editörünün başlangıç değeri.
 *
 * Her gün için sırayla: kişinin kendi satırı → işletmenin o günkü satırı →
 * sabit varsayılan. Kişinin hiç özel satırı yoksa (kalıtılmış durum) editör
 * işletme saatleriyle açılır; kaydetmeden çıkmak hiçbir şeyi değiştirmez.
 *
 * İşletme sorgusu yüklenemese de (`null`/`undefined`) çalışır: sabit
 * varsayılana düşer, böylece editör boş kalmaz.
 */
export function resolveEditableHours(
  dayOrder: readonly number[],
  personal: readonly StaffWorkHour[] | null | undefined,
  business: readonly StaffWorkHour[] | null | undefined,
): StaffWorkHour[] {
  return dayOrder.map(
    (day) =>
      personal?.find((h) => h.dayOfWeek === day) ??
      business?.find((h) => h.dayOfWeek === day) ?? {
        dayOfWeek: day,
        openTime: DEFAULT_OPEN,
        closeTime: DEFAULT_CLOSE,
        isClosed: day === 0,
      },
  );
}

/**
 * "Özel" aralık girişini doğrular. Geçerliyse dakika, değilse `null`.
 * Yalnızca tam sayı kabul edilir (40 ve 50 gibi), 5–240 arası.
 */
export function parseCustomInterval(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value)) return null;
  if (value < MIN_SLOT_INTERVAL || value > MAX_SLOT_INTERVAL) return null;
  return value;
}

/** Kayıtlı aralık hazır seçeneklerden biri değilse "Özel" aktif görünür. */
export function isCustomInterval(minutes: number | null | undefined): boolean {
  return minutes != null && !PRESET_SLOT_INTERVALS.includes(minutes);
}
