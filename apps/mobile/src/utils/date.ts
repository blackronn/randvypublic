import { formatDistanceToNow, parseISO } from 'date-fns';
import { tr } from 'date-fns/locale';

/**
 * TUM MUTLAK ZAMANLAR ISTANBUL'A GORE GOSTERILIR.
 *
 * date-fns'in `format`'i cihazin saat dilimini kullanir. Randevular Turkiye'deki
 * isletmelerin duvar saatidir; telefonu baska dilimde olan kullanici (ornegin
 * UTC+2'de yasayan isletme sahibi) 10:00 randevusunu 09:00 olarak goruyordu —
 * ustelik ayni ekrandaki "HH:mm" metin alanlari kaymadigi icin tutarsiz bir
 * karisim olusuyordu. Bu yuzden gosterim tek yerden, Intl + Europe/Istanbul ile.
 */
const ISTANBUL = 'Europe/Istanbul';

function toDate(iso: string | Date): Date {
  return typeof iso === 'string' ? parseISO(iso) : iso;
}

/** Mutlak anin Istanbul duvar saati: "10:00". */
export function istanbulTime(iso: string | Date): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(toDate(iso));
}

/**
 * Istanbul gununun basindan gecen dakika. Takvim gridi gibi "gunun neresinde"
 * hesaplari icin: grid Istanbul duvar saatiyle cizilir, cihaz dilimiyle degil.
 */
export function istanbulMinutesOfDay(iso: string | Date): number {
  const [hour = '0', minute = '0'] = istanbulTime(iso).split(':');
  return Number(hour) * 60 + Number(minute);
}

/** Istanbul takvim gunu anahtari: "2026-08-27". Gun karsilastirmalari icin. */
export function istanbulDateKey(iso: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(toDate(iso));
}

function istanbulDayLabel(date: Date): string | null {
  const key = istanbulDateKey(date);
  const now = new Date();
  if (key === istanbulDateKey(now)) return 'Bugün';
  if (key === istanbulDateKey(new Date(now.getTime() + 24 * 60 * 60 * 1000))) return 'Yarın';
  return null;
}

export function getBusinessGreeting(date: Date): string {
  const hour = Number(new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date));

  if (hour < 6 || hour >= 22) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  if (hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export function formatAppointmentDate(iso: string | Date): string {
  const date = toDate(iso);
  const dayLabel = istanbulDayLabel(date);
  if (dayLabel) return `${dayLabel}, ${istanbulTime(date)}`;
  const dateStr = new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return `${dateStr}, ${istanbulTime(date)}`;
}

export function formatRelative(iso: string | Date): string {
  // Goreli sure ("3 saat once") mutlak an farkidir; saat diliminden etkilenmez.
  return formatDistanceToNow(toDate(iso), { addSuffix: true, locale: tr });
}

export function formatShortDate(iso: string | Date): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(toDate(iso));
}

/**
 * Cihaz-yerel bir secici Date'inin GORUNEN alanlarini (yil-ay-gun-saat-dakika)
 * Istanbul duvar saati olarak yorumlayip ISO uretir.
 *
 * Secici her zaman cihaz diliminde calisir; kullanicinin ekranda gordugu "10:00"
 * niyet olarak Turkiye saatidir. Dogrudan toISOString() cagirmak o niyeti cihaz
 * dilimine gore kaydirirdi (UTC+2 telefonda 1 saat).
 */
export function asIstanbulIso(local: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const wall = `${local.getFullYear()}-${p(local.getMonth() + 1)}-${p(local.getDate())}`
    + `T${p(local.getHours())}:${p(local.getMinutes())}:00+03:00`;
  return new Date(wall).toISOString();
}
