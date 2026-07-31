import { describe, expect, it } from 'vitest';
import { generateAvailableSlots } from './availability-slots.js';

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe('generateAvailableSlots', () => {
  it.each([
    { durationMinutes: 30, lastStart: '10:30' },
    { durationMinutes: 45, lastStart: '10:15' },
    { durationMinutes: 60, lastStart: '10:00' },
  ])('uses 15-minute starts for a $durationMinutes-minute service', ({ durationMinutes, lastStart }) => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(11),
      durationMinutes,
      occupiedRanges: [],
    });

    expect(slots.slice(0, 4).map((slot) => slot.startTime)).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '09:45',
    ]);
    expect(slots.at(-1)?.startTime).toBe(lastStart);
  });

  it('omits every start whose full service duration overlaps an appointment', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(11),
      durationMinutes: 30,
      occupiedRanges: [{ startMinute: at(10), endMinute: at(10, 30) }],
    });

    expect(slots.map((slot) => slot.startTime)).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '10:30',
    ]);
  });

  it('omits the current start when added services extend into another appointment', () => {
    const slots = generateAvailableSlots({
      openMinute: at(13),
      closeMinute: at(16),
      durationMinutes: 90,
      occupiedRanges: [{ startMinute: at(14), endMinute: at(14, 30) }],
    });

    expect(slots.map((slot) => slot.startTime)).not.toContain('13:00');
    expect(slots.map((slot) => slot.startTime)).toContain('14:30');
  });

  it('allows a service to touch an appointment boundary without overlap', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9, 30),
      closeMinute: at(11),
      durationMinutes: 30,
      occupiedRanges: [{ startMinute: at(10), endMinute: at(10, 30) }],
    });

    expect(slots.map((slot) => slot.startTime)).toContain('09:30');
    expect(slots.map((slot) => slot.startTime)).toContain('10:30');
  });

  it('omits starts whose service would finish after closing time', () => {
    const slots = generateAvailableSlots({
      openMinute: at(17),
      closeMinute: at(18),
      durationMinutes: 45,
      occupiedRanges: [],
    });

    expect(slots.map((slot) => slot.startTime)).toEqual(['17:00', '17:15']);
    expect(slots.at(-1)?.endTime).toBe('18:00');
  });

  it('omits current-day starts at or before the cutoff minute', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(11),
      durationMinutes: 30,
      occupiedRanges: [],
      earliestStartMinute: at(9, 30),
    });

    expect(slots[0]?.startTime).toBe('09:45');
  });
});
