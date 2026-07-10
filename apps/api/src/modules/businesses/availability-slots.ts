export const BOOKING_SLOT_INTERVAL_MINUTES = 15;

export interface OccupiedRange {
  startMinute: number;
  endMinute: number;
}

export interface AvailabilitySlotInput {
  openMinute: number;
  closeMinute: number;
  durationMinutes: number;
  occupiedRanges: OccupiedRange[];
  earliestStartMinute?: number;
}

export interface AvailabilitySlot {
  startTime: string;
  endTime: string;
  isAvailable: true;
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

    if (
      input.earliestStartMinute !== undefined &&
      startMinute <= input.earliestStartMinute
    ) {
      continue;
    }

    const overlaps = input.occupiedRanges.some(
      (range) => startMinute < range.endMinute && endMinute > range.startMinute,
    );
    if (overlaps) continue;

    slots.push({
      startTime: minutesToTime(startMinute),
      endTime: minutesToTime(endMinute),
      isAvailable: true,
    });
  }

  return slots;
}
