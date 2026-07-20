export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const ISTANBUL_TIME_ZONE = 'Europe/Istanbul';

function getIstanbulDate(date: Date): Date {
  return new Date(date.getTime() + ISTANBUL_OFFSET_MS);
}

export function getLocalDayOfWeek(date: Date): number {
  return getIstanbulDate(date).getUTCDay();
}

export function getLocalDateString(date: Date): string {
  const istanbulDate = getIstanbulDate(date);
  return `${istanbulDate.getUTCFullYear()}-${String(istanbulDate.getUTCMonth() + 1).padStart(2, '0')}-${String(istanbulDate.getUTCDate()).padStart(2, '0')}`;
}

export function getLocalMinutesFromDate(date: Date): number {
  const istanbulDate = getIstanbulDate(date);
  return istanbulDate.getUTCHours() * 60 + istanbulDate.getUTCMinutes();
}

export function combineIstanbulDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+03:00`);
}

export function getIstanbulDateRange(date: string): { start: Date; end: Date } {
  const start = new Date(`${date}T00:00:00+03:00`);
  const end = new Date(`${date}T23:59:59.999+03:00`);
  return { start, end };
}

/** PostgreSQL `date` kolonları için saat diliminden etkilenmeyen tarih değeri. */
export function parseDateOnlyUtc(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function formatIstanbulDateTR(
  date: Date,
  options: Intl.DateTimeFormatOptions,
): string {
  return date.toLocaleDateString('tr-TR', {
    timeZone: ISTANBUL_TIME_ZONE,
    ...options,
  });
}

export function formatIstanbulTimeTR(
  date: Date,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  return date.toLocaleTimeString('tr-TR', {
    timeZone: ISTANBUL_TIME_ZONE,
    ...options,
  });
}

export function formatIstanbulDateTimeTR(date: Date): string {
  return date.toLocaleString('tr-TR', {
    timeZone: ISTANBUL_TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
