export type BookingEntryMode = 'fresh' | 'service' | 'resume';

export function getBookingEntryMode(serviceId: string | null, fresh: string | null): BookingEntryMode {
  if (fresh === '1') return 'fresh';
  if (serviceId) return 'service';
  return 'resume';
}
