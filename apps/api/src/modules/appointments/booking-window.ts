export const PUBLIC_BOOKING_WINDOW_DAYS = 31;

function calendarDayNumberInIstanbul(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);

  return Date.UTC(value('year'), value('month') - 1, value('day')) / 86_400_000;
}

/**
 * Public customer flows expose today plus the following 30 calendar days.
 * Business-side manual appointments deliberately remain unrestricted.
 */
export function isWithinPublicBookingWindow(startTime: Date, now = new Date()): boolean {
  const dayDifference = calendarDayNumberInIstanbul(startTime) - calendarDayNumberInIstanbul(now);
  return dayDifference >= 0 && dayDifference < PUBLIC_BOOKING_WINDOW_DAYS;
}
