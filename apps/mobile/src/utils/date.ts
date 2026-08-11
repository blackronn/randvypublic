import { format, formatDistanceToNow, isToday, isTomorrow, parseISO } from 'date-fns';
import { tr } from 'date-fns/locale';

export function getBusinessGreeting(date: Date): string {
  const hour = Number(new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date));

  if (hour < 6 || hour >= 22) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  if (hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export function formatAppointmentDate(iso: string | Date): string {
  const date = typeof iso === 'string' ? parseISO(iso) : iso;
  if (isToday(date)) return `Bugün, ${format(date, 'HH:mm', { locale: tr })}`;
  if (isTomorrow(date)) return `Yarın, ${format(date, 'HH:mm', { locale: tr })}`;
  return format(date, "d MMMM yyyy, HH:mm", { locale: tr });
}

export function formatRelative(iso: string | Date): string {
  const date = typeof iso === 'string' ? parseISO(iso) : iso;
  return formatDistanceToNow(date, { addSuffix: true, locale: tr });
}

export function formatShortDate(iso: string | Date): string {
  const date = typeof iso === 'string' ? parseISO(iso) : iso;
  return format(date, 'd MMM yyyy', { locale: tr });
}
