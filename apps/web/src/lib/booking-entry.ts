export type BookingEntryMode = 'fresh' | 'service';

export function getBookingEntryMode(serviceId: string | null): BookingEntryMode {
  if (serviceId) return 'service';
  return 'fresh';
}
