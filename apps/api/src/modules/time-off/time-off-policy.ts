import { combineIstanbulDateTime, getIstanbulDateRange } from '../../utils/time.js';

export interface TimeOffRangeInput {
  startDate: string;
  endDate: string;
  isAllDay?: boolean;
  startTime?: string;
  endTime?: string;
}

/** 'YYYY-MM-DD' iki tarih arasindaki gunleri (ikisi dahil) sirayla verir. */
export function eachDateInRange(startDate: string, endDate: string): string[] {
  const days: string[] = [];
  // Saat dilimi kaymasi olmasin diye gun ortasindan ilerliyoruz.
  const cursor = new Date(`${startDate}T12:00:00`);
  const last = new Date(`${endDate}T12:00:00`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return [startDate];

  // Kotu girdide sonsuz donguye girmemek icin ust sinir.
  for (let guard = 0; cursor <= last && guard < 400; guard += 1) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days.length > 0 ? days : [startDate];
}

/**
 * Iznin kapsadigi zaman araliklari.
 *
 * Tam gun izin tek bir kesintisiz aralik. Saatlik izin ise HER GUN icin ayri
 * bir araliktir: "17-23 Agustos 09:00-12:00" istegi, 17'sinin 09:00'indan
 * 23'unun 12:00'ine kadar tek blok DEGILDIR — aksi halde aradaki tum gunler
 * bastan sona kapanir.
 */
export function timeOffAppointmentRanges(input: TimeOffRangeInput): Array<{
  start: Date;
  end: Date;
}> {
  const { startDate, endDate, isAllDay = true, startTime, endTime } = input;

  if (isAllDay || !startTime || !endTime) {
    return [{
      start: getIstanbulDateRange(startDate).start,
      end: getIstanbulDateRange(endDate).end,
    }];
  }

  return eachDateInRange(startDate, endDate).map((day) => ({
    start: combineIstanbulDateTime(day, startTime),
    end: combineIstanbulDateTime(day, endTime),
  }));
}

/** Tek aralik gerektiren yerler icin: listenin ilki. */
export function timeOffAppointmentRange(input: TimeOffRangeInput): {
  start: Date;
  end: Date;
} {
  return timeOffAppointmentRanges(input)[0];
}

export function timeOffCancellationReason(reason?: string | null): string {
  const suffix = reason?.trim() ? ` (${reason.trim()})` : '';
  return `İşletmenin izin veya tatil gününde olması${suffix}`;
}
