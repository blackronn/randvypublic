import { describe, expect, it } from 'vitest';
import {
  matchesSlot,
  minutesOfDay,
  pickWaitlistCandidate,
  type WaitlistCandidate,
} from './waitlist-policy.js';

// Testlerde yerel saat = sistem saati; gercek kodda Istanbul yardimcilari verilir.
const localMinutes = (date: Date) => date.getHours() * 60 + date.getMinutes();
const localDayStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const day = (d: number, h = 0, m = 0) => new Date(2026, 7, d, h, m);

function candidate(over: Partial<WaitlistCandidate> = {}): WaitlistCandidate {
  return {
    id: 'c1',
    serviceId: 'svc',
    staffId: null,
    fromDate: day(20),
    toDate: day(22),
    earliestTime: null,
    latestTime: null,
    priority: 0,
    createdAt: day(1),
    ...over,
  };
}

const slot = { staffId: 'staff-a', serviceId: 'svc', startTime: day(21, 14), endTime: day(21, 15) };

describe('minutesOfDay', () => {
  it('parses HH:mm', () => {
    expect(minutesOfDay('09:30')).toBe(570);
    expect(minutesOfDay('00:00')).toBe(0);
  });
});

describe('matchesSlot', () => {
  it('matches when everything is open', () => {
    expect(matchesSlot(candidate(), slot, localMinutes, localDayStart)).toBe(true);
  });

  it('rejects a different service', () => {
    expect(matchesSlot(candidate({ serviceId: 'baska' }), slot, localMinutes, localDayStart)).toBe(false);
  });

  it('respects a staff preference but ignores an empty one', () => {
    expect(matchesSlot(candidate({ staffId: 'staff-b' }), slot, localMinutes, localDayStart)).toBe(false);
    expect(matchesSlot(candidate({ staffId: 'staff-a' }), slot, localMinutes, localDayStart)).toBe(true);
    expect(matchesSlot(candidate({ staffId: null }), slot, localMinutes, localDayStart)).toBe(true);
  });

  it('includes both ends of the date range', () => {
    // 20 ve 22 dahil olmali; musteri "20-22 arasi olur" dediyse 22 de olur.
    const only21 = { ...slot, startTime: day(20, 14), endTime: day(20, 15) };
    expect(matchesSlot(candidate({ fromDate: day(20), toDate: day(20) }), only21, localMinutes, localDayStart)).toBe(true);
    const on22 = { ...slot, startTime: day(22, 14), endTime: day(22, 15) };
    expect(matchesSlot(candidate({ fromDate: day(20), toDate: day(22) }), on22, localMinutes, localDayStart)).toBe(true);
  });

  it('rejects a day outside the range', () => {
    const on23 = { ...slot, startTime: day(23, 14), endTime: day(23, 15) };
    expect(matchesSlot(candidate(), on23, localMinutes, localDayStart)).toBe(false);
  });

  it('honours the time-of-day window', () => {
    // "Sadece ogleden sonra" diyen kisiye sabah slotu teklif edilmemeli.
    const morning = { ...slot, startTime: day(21, 9), endTime: day(21, 10) };
    expect(matchesSlot(candidate({ earliestTime: '12:00' }), morning, localMinutes, localDayStart)).toBe(false);
    expect(matchesSlot(candidate({ earliestTime: '08:00' }), morning, localMinutes, localDayStart)).toBe(true);
  });

  it('rejects a slot that ends after the latest acceptable time', () => {
    // 17:30'da isi olan kisiye 17:00-18:00 slotu verilmemeli.
    const late = { ...slot, startTime: day(21, 17), endTime: day(21, 18) };
    expect(matchesSlot(candidate({ latestTime: '17:30' }), late, localMinutes, localDayStart)).toBe(false);
  });
});

describe('pickWaitlistCandidate', () => {
  it('returns null when nobody matches', () => {
    const picked = pickWaitlistCandidate(
      [candidate({ serviceId: 'baska' })], slot, localMinutes, localDayStart,
    );
    expect(picked).toBeNull();
  });

  it('prefers lower priority number first', () => {
    const picked = pickWaitlistCandidate([
      candidate({ id: 'sonra', priority: 5 }),
      candidate({ id: 'once', priority: 1 }),
    ], slot, localMinutes, localDayStart);
    expect(picked?.id).toBe('once');
  });

  it('prefers the candidate who asked for this exact staff member', () => {
    // Bos slot tam da bekledigi personelin slotu; baskasina verilirse ayni
    // firsat bir daha gelmeyebilir.
    const picked = pickWaitlistCandidate([
      candidate({ id: 'farketmez', staffId: null, createdAt: day(1) }),
      candidate({ id: 'bu-personeli-istiyor', staffId: 'staff-a', createdAt: day(5) }),
    ], slot, localMinutes, localDayStart);
    expect(picked?.id).toBe('bu-personeli-istiyor');
  });

  it('falls back to first-come first-served', () => {
    const picked = pickWaitlistCandidate([
      candidate({ id: 'gec', createdAt: day(10) }),
      candidate({ id: 'erken', createdAt: day(2) }),
    ], slot, localMinutes, localDayStart);
    expect(picked?.id).toBe('erken');
  });

  it('lets priority beat the staff preference', () => {
    // Isletme birini elle one aldiysa o kazanir.
    const picked = pickWaitlistCandidate([
      candidate({ id: 'elle-one-alinan', priority: -1, staffId: null }),
      candidate({ id: 'personel-tercihli', priority: 0, staffId: 'staff-a' }),
    ], slot, localMinutes, localDayStart);
    expect(picked?.id).toBe('elle-one-alinan');
  });
});
