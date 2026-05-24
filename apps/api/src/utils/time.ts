export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function getLocalDayOfWeek(date: Date): number {
  return date.getDay();
}

export function getLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getLocalMinutesFromDate(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}
