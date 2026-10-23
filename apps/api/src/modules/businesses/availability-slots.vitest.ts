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

describe('generateAvailableSlots (includeUnavailable)', () => {
  it('keeps busy starts in the list with isAvailable:false and a reason', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(11),
      durationMinutes: 30,
      occupiedRanges: [
        { startMinute: at(10), endMinute: at(10, 30), reason: 'booked' },
        { startMinute: at(9), endMinute: at(9, 15), reason: 'time_off' },
      ],
      earliestStartMinute: at(8, 45),
      includeUnavailable: true,
    });

    // Calisma saatindeki TUM baslangiclar listede: 09:00..10:30 (15 dk adim, 30 dk sure)
    expect(slots.map((slot) => slot.startTime)).toEqual([
      '09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30',
    ]);
    expect(slots.find((slot) => slot.startTime === '09:00')).toMatchObject({ isAvailable: false, reason: 'time_off' });
    expect(slots.find((slot) => slot.startTime === '09:45')).toMatchObject({ isAvailable: false, reason: 'booked' });
    expect(slots.find((slot) => slot.startTime === '10:15')).toMatchObject({ isAvailable: false, reason: 'booked' });
    expect(slots.find((slot) => slot.startTime === '09:15')).toMatchObject({ isAvailable: true });
    expect(slots.find((slot) => slot.startTime === '09:15')?.reason).toBeUndefined();
    expect(slots.find((slot) => slot.startTime === '10:30')).toMatchObject({ isAvailable: true });
  });

  it('keeps current-day starts at or before the cutoff with isAvailable:false and reason past/booked', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(10),
      durationMinutes: 30,
      occupiedRanges: [{ startMinute: at(9), endMinute: at(9, 30) }],
      earliestStartMinute: at(9, 15),
      includeUnavailable: true,
    });

    // Gecmis saatler ve dolu saatler listede kalir (ustu cizili gosterilmek uzere):
    // 09:00 hem gecmis hem randevu -> 'booked'
    // 09:15 hem gecmis hem randevu sonuyla cakisiyor -> 'booked'
    // 09:30 gelecek ve bos -> true
    expect(slots.map((slot) => [slot.startTime, slot.isAvailable, slot.reason])).toEqual([
      ['09:00', false, 'booked'],
      ['09:15', false, 'booked'],
      ['09:30', true, undefined],
    ]);
  });

  it('marks unbooked past slots as reason: past when includeUnavailable is true', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(10),
      durationMinutes: 30,
      occupiedRanges: [],
      earliestStartMinute: at(9, 15),
      includeUnavailable: true,
    });

    // Randevu olmasa bile gecmis saatler isAvailable:false ve reason:'past' olarak kalir
    expect(slots.map((slot) => [slot.startTime, slot.isAvailable, slot.reason])).toEqual([
      ['09:00', false, 'past'],
      ['09:15', false, 'past'],
      ['09:30', true, undefined],
    ]);
  });

  it('generates slots based on custom slotIntervalMinutes (e.g. 45 mins)', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(12),
      durationMinutes: 45,
      slotIntervalMinutes: 45,
      occupiedRanges: [],
    });

    expect(slots.map((s) => [s.startTime, s.endTime])).toEqual([
      ['09:00', '09:45'],
      ['09:45', '10:30'],
      ['10:30', '11:15'],
      ['11:15', '12:00'],
    ]);
  });

  it('generates slots based on 30 min slotIntervalMinutes with 30 min duration', () => {
    const slots = generateAvailableSlots({
      openMinute: at(9),
      closeMinute: at(11),
      durationMinutes: 30,
      slotIntervalMinutes: 30,
      occupiedRanges: [],
    });

    expect(slots.map((s) => [s.startTime, s.endTime])).toEqual([
      ['09:00', '09:30'],
      ['09:30', '10:00'],
      ['10:00', '10:30'],
      ['10:30', '11:00'],
    ]);
  });
});
