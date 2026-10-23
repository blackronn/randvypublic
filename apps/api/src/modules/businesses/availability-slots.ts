export const BOOKING_SLOT_INTERVAL_MINUTES = 15;

// Dolu slotun NEDEN dolu oldugu; istemci "Dolu" veya "Gecti" etiketini bununla zenginlestirebilir.
// 'booked': randevu cakismasi, 'time_off': personel/isletme izni, 'past': gun icinde gecmis saat.
export type SlotUnavailableReason = 'booked' | 'time_off' | 'past';

export interface OccupiedRange {
  startMinute: number;
  endMinute: number;
  // Opsiyonel: verilmezse randevu cakismasi kabul edilir (eski cagiranlar bozulmasin).
  reason?: Exclude<SlotUnavailableReason, 'past'>;
}

export interface AvailabilitySlotInput {
  openMinute: number;
  closeMinute: number;
  durationMinutes: number;
  slotIntervalMinutes?: number;
  occupiedRanges: OccupiedRange[];
  earliestStartMinute?: number;
  // true ise dolu slotlar da `isAvailable:false` + `reason` ile listeye girer.
  // Varsayilan false: mevcut cagiranlar ve testler yalnizca bos slot bekliyor.
  includeUnavailable?: boolean;
}

export interface AvailabilitySlot {
  startTime: string;
  endTime: string;
  isAvailable: boolean;
  // Yalnizca isAvailable=false iken dolu.
  reason?: SlotUnavailableReason;
}

function minutesToTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function generateAvailableSlots(input: AvailabilitySlotInput): AvailabilitySlot[] {
  const slots: AvailabilitySlot[] = [];
  const step =
    input.slotIntervalMinutes !== undefined && input.slotIntervalMinutes > 0
      ? input.slotIntervalMinutes
      : BOOKING_SLOT_INTERVAL_MINUTES;

  for (
    let startMinute = input.openMinute;
    startMinute + input.durationMinutes <= input.closeMinute;
    startMinute += step
  ) {
    const endMinute = startMinute + input.durationMinutes;
    const startTime = minutesToTime(startMinute);
    const endTime = minutesToTime(endMinute);

    const isPast =
      input.earliestStartMinute !== undefined &&
      startMinute <= input.earliestStartMinute;

    // includeUnavailable verilmediyse eski saatler hic listelenmez (yalnizca musait slotlar istenir).
    if (isPast && !input.includeUnavailable) {
      continue;
    }

    // Oncelik: izin > randevu > gecmis saat (hepsi isAvailable:false olur).
    let reason: SlotUnavailableReason | undefined;
    const overlapping = input.occupiedRanges.filter(
      (range) => startMinute < range.endMinute && endMinute > range.startMinute,
    );
    if (overlapping.length > 0) {
      reason = overlapping.some((range) => range.reason === 'time_off') ? 'time_off' : 'booked';
    } else if (isPast) {
      reason = 'past';
    }

    if (reason) {
      if (input.includeUnavailable) {
        slots.push({ startTime, endTime, isAvailable: false, reason });
      }
      continue;
    }

    slots.push({ startTime, endTime, isAvailable: true });
  }

  return slots;
}
