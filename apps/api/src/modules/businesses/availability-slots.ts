export const BOOKING_SLOT_INTERVAL_MINUTES = 15;

// Dolu slotun NEDEN dolu oldugu; istemci "Dolu" etiketini bununla zenginlestirebilir.
// 'past' API'den artik donmuyor (gecmis saat dolu randevu degildir, listeye girmez);
// yayindaki istemciler reason==='past' kontrolu yaptigi icin tipte tutuluyor.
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

  for (
    let startMinute = input.openMinute;
    startMinute + input.durationMinutes <= input.closeMinute;
    startMinute += BOOKING_SLOT_INTERVAL_MINUTES
  ) {
    const endMinute = startMinute + input.durationMinutes;
    const startTime = minutesToTime(startMinute);
    const endTime = minutesToTime(endMinute);

    // Bugunun gecmis saatleri includeUnavailable olsa bile listeye GIRMEZ: gecmis saat
    // "dolu" degildir; "Dolu" etiketiyle gosterilirse musteri isletmeyi dolu sanir ve
    // mesai sonrasi bugune bakinca "tum saatler dolu" gibi yanlis bir not cikar.
    if (
      input.earliestStartMinute !== undefined &&
      startMinute <= input.earliestStartMinute
    ) {
      continue;
    }

    // Oncelik: izin > randevu (ikisi de cakisiyorsa izin daha aciklayici).
    let reason: SlotUnavailableReason | undefined;
    const overlapping = input.occupiedRanges.filter(
      (range) => startMinute < range.endMinute && endMinute > range.startMinute,
    );
    if (overlapping.length > 0) {
      reason = overlapping.some((range) => range.reason === 'time_off') ? 'time_off' : 'booked';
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
