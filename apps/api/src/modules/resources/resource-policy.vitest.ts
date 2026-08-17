import { describe, expect, it } from 'vitest';
import { allocateResource, overlaps } from './resource-policy.js';

const at = (hour: number, minute = 0) => new Date(2026, 7, 20, hour, minute);
const room = (id: string, capacity = 1) => ({ id, name: `Oda ${id}`, capacity });

describe('overlaps', () => {
  it('treats touching ranges as free', () => {
    // 10:00-11:00 biterken 11:00-12:00 baslar; ayni odada arka arkaya randevu
    // verilebilmeli, aksi halde gunun yarisi bosa giderdi.
    expect(overlaps(
      { startTime: at(10), endTime: at(11) },
      { startTime: at(11), endTime: at(12) },
    )).toBe(false);
  });

  it('detects partial overlap from either side', () => {
    expect(overlaps(
      { startTime: at(10), endTime: at(11) },
      { startTime: at(10, 30), endTime: at(11, 30) },
    )).toBe(true);
    expect(overlaps(
      { startTime: at(10, 30), endTime: at(11, 30) },
      { startTime: at(10), endTime: at(11) },
    )).toBe(true);
  });
});

describe('allocateResource', () => {
  const range = { startTime: at(10), endTime: at(11) };

  it('does not require a resource when the service defines none', () => {
    // Bugunku davranis: kaynak tanimlamamis isletmede hicbir sey degismez.
    const result = allocateResource({ range, candidates: [], allocations: [], blackouts: [] });
    expect(result).toEqual({ kind: 'NOT_REQUIRED' });
  });

  it('picks the first free candidate, honouring the business ordering', () => {
    const result = allocateResource({
      range,
      candidates: [room('a'), room('b')],
      allocations: [],
      blackouts: [],
    });
    expect(result).toEqual({ kind: 'ALLOCATED', resourceId: 'a' });
  });

  it('skips a candidate that is already taken', () => {
    const result = allocateResource({
      range,
      candidates: [room('a'), room('b')],
      allocations: [{ resourceId: 'a', startTime: at(10, 30), endTime: at(11, 30) }],
      blackouts: [],
    });
    expect(result).toEqual({ kind: 'ALLOCATED', resourceId: 'b' });
  });

  it('allows a second booking in a room with capacity 2', () => {
    const result = allocateResource({
      range,
      candidates: [room('a', 2)],
      allocations: [{ resourceId: 'a', startTime: at(10), endTime: at(11) }],
      blackouts: [],
    });
    expect(result).toEqual({ kind: 'ALLOCATED', resourceId: 'a' });
  });

  it('refuses when capacity is exhausted', () => {
    const result = allocateResource({
      range,
      candidates: [room('a', 2)],
      allocations: [
        { resourceId: 'a', startTime: at(10), endTime: at(11) },
        { resourceId: 'a', startTime: at(10), endTime: at(11) },
      ],
      blackouts: [],
    });
    expect(result.kind).toBe('UNAVAILABLE');
  });

  it('skips a candidate that is under maintenance', () => {
    const result = allocateResource({
      range,
      candidates: [room('a'), room('b')],
      allocations: [],
      blackouts: [{ resourceId: 'a', startsAt: at(9), endsAt: at(18) }],
    });
    expect(result).toEqual({ kind: 'ALLOCATED', resourceId: 'b' });
  });

  it('says maintenance when every candidate is under maintenance', () => {
    // "Hepsi bakimda" ile "hepsi dolu" isletmeci icin farkli iki durum;
    // mesaj ayirt etmeli ki ne yapacagini bilsin.
    const result = allocateResource({
      range,
      candidates: [room('a')],
      allocations: [],
      blackouts: [{ resourceId: 'a', startsAt: at(9), endsAt: at(18) }],
    });
    expect(result.kind).toBe('UNAVAILABLE');
    if (result.kind === 'UNAVAILABLE') expect(result.reason).toContain('bakımda');
  });

  it('says busy when candidates are booked rather than under maintenance', () => {
    const result = allocateResource({
      range,
      candidates: [room('a')],
      allocations: [{ resourceId: 'a', startTime: at(10), endTime: at(11) }],
      blackouts: [],
    });
    expect(result.kind).toBe('UNAVAILABLE');
    if (result.kind === 'UNAVAILABLE') expect(result.reason).not.toContain('bakımda');
  });

  it('ignores allocations that do not overlap the requested range', () => {
    const result = allocateResource({
      range,
      candidates: [room('a')],
      allocations: [{ resourceId: 'a', startTime: at(8), endTime: at(9) }],
      blackouts: [],
    });
    expect(result).toEqual({ kind: 'ALLOCATED', resourceId: 'a' });
  });
});
