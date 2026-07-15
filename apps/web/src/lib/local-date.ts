function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

const ISTANBUL_TIME_ZONE = 'Europe/Istanbul';

function getIstanbulParts(date: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  return {
    year: parts.find((part) => part.type === 'year')?.value ?? String(date.getUTCFullYear()),
    month: parts.find((part) => part.type === 'month')?.value ?? pad2(date.getUTCMonth() + 1),
    day: parts.find((part) => part.type === 'day')?.value ?? pad2(date.getUTCDate()),
    hour: parts.find((part) => part.type === 'hour')?.value ?? pad2(date.getUTCHours()),
    minute: parts.find((part) => part.type === 'minute')?.value ?? pad2(date.getUTCMinutes()),
  };
}

export function formatLocalDate(date: Date): string {
  const { year, month, day } = getIstanbulParts(date);
  return `${year}-${month}-${day}`;
}

export function combineIstanbulDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00+03:00`).toISOString();
}

export function formatIstanbulDate(
  date: Date | string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL_TIME_ZONE,
    ...options,
  }).format(typeof date === 'string' ? new Date(date) : date);
}

export function formatIstanbulTime(
  date: Date | string,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL_TIME_ZONE,
    ...options,
  }).format(typeof date === 'string' ? new Date(date) : date);
}

export function getIstanbulHour(date: Date | string): number {
  const parts = getIstanbulParts(typeof date === 'string' ? new Date(date) : date);
  return Number(parts.hour);
}

export function getIstanbulMinutes(date: Date | string): number {
  const parts = getIstanbulParts(typeof date === 'string' ? new Date(date) : date);
  return Number(parts.hour) * 60 + Number(parts.minute);
}

export function isSameIstanbulDay(left: Date | string, right: Date | string): boolean {
  return formatLocalDate(typeof left === 'string' ? new Date(left) : left) ===
    formatLocalDate(typeof right === 'string' ? new Date(right) : right);
}
