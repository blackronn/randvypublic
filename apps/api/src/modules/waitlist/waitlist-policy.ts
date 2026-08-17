/**
 * Bekleme listesi eslestirme karari.
 *
 * Saf modul: veritabanina dokunmaz. Bosalan bir slot icin siradaki adayi
 * secer. Kimin once teklif alacagi para ve musteri memnuniyeti meselesi
 * oldugu icin kural burada tek yerde ve test altinda tutulur.
 */

export interface WaitlistCandidate {
  id: string;
  serviceId: string;
  /** Tercih edilen personel; bos = fark etmez. */
  staffId: string | null;
  /** Aranan tarih araligi (dahil). */
  fromDate: Date;
  toDate: Date;
  /** Gun ici tercih penceresi "HH:mm"; bos = gun boyu. */
  earliestTime: string | null;
  latestTime: string | null;
  /** Kucuk once gelir. */
  priority: number;
  createdAt: Date;
}

export interface OpenSlot {
  staffId: string;
  serviceId: string;
  startTime: Date;
  endTime: Date;
}

/** "HH:mm" -> gun basindan itibaren dakika. */
export function minutesOfDay(value: string): number {
  const [hour = '0', minute = '0'] = value.split(':');
  return Number(hour) * 60 + Number(minute);
}

/**
 * Aday bu slota uygun mu?
 *
 * Tarih karsilastirmasi GUN bazinda yapilir: fromDate/toDate takvim gunu
 * ifade ediyor, saat bilgisi tasimiyorlar.
 */
export function matchesSlot(
  candidate: WaitlistCandidate,
  slot: OpenSlot,
  localMinutes: (date: Date) => number,
  localDayStart: (date: Date) => Date,
): boolean {
  if (candidate.serviceId !== slot.serviceId) return false;

  // Personel tercihi varsa tutmali; yoksa her personel kabul.
  if (candidate.staffId && candidate.staffId !== slot.staffId) return false;

  const slotDay = localDayStart(slot.startTime).getTime();
  if (slotDay < localDayStart(candidate.fromDate).getTime()) return false;
  if (slotDay > localDayStart(candidate.toDate).getTime()) return false;

  const startMin = localMinutes(slot.startTime);
  const endMin = localMinutes(slot.endTime);
  if (candidate.earliestTime && startMin < minutesOfDay(candidate.earliestTime)) return false;
  if (candidate.latestTime && endMin > minutesOfDay(candidate.latestTime)) return false;

  return true;
}

/**
 * Slota teklif edilecek adayi secer.
 *
 * Sira: once oncelik (kucuk once), sonra kayit zamani (once gelen once).
 * Personel tercihi OLAN aday, tercihi olmayana gore ONCELIKLIDIR: bos slot
 * tam da onun bekledigi personelin slotu ve baskasina verilirse bir daha
 * ayni firsat gelmeyebilir.
 */
export function pickWaitlistCandidate(
  candidates: WaitlistCandidate[],
  slot: OpenSlot,
  localMinutes: (date: Date) => number,
  localDayStart: (date: Date) => Date,
): WaitlistCandidate | null {
  const eligible = candidates.filter((candidate) =>
    matchesSlot(candidate, slot, localMinutes, localDayStart),
  );
  if (eligible.length === 0) return null;

  return eligible.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aPrefers = a.staffId ? 0 : 1;
    const bPrefers = b.staffId ? 0 : 1;
    if (aPrefers !== bPrefers) return aPrefers - bPrefers;
    return a.createdAt.getTime() - b.createdAt.getTime();
  })[0]!;
}
