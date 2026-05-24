import { format, formatDistanceToNow, isToday, isTomorrow, parseISO } from 'date-fns';
import { tr } from 'date-fns/locale';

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
