import { describe, expect, it } from 'vitest';
import { isConcurrencyConflict } from './errors.js';

/**
 * Adisyon kesimi Serializable transaction kullaniyor ve retry yok. Cakisma
 * hatasi AppError olmadigi icin genel 500 dalina dusuyor ve isletmeci kasada
 * "Sunucu hatasi" goruyordu — oysa yapmasi gereken tek sey tekrar denemek.
 */
describe('isConcurrencyConflict', () => {
  it('detects the Prisma write-conflict code', () => {
    const error = Object.assign(new Error('Transaction failed'), { code: 'P2034' });
    expect(isConcurrencyConflict(error)).toBe(true);
  });

  it('detects raw Postgres serialization and deadlock codes', () => {
    expect(isConcurrencyConflict(Object.assign(new Error('x'), { code: '40001' }))).toBe(true);
    expect(isConcurrencyConflict(Object.assign(new Error('x'), { code: '40P01' }))).toBe(true);
  });

  it('detects the conflict from the message when no code is attached', () => {
    // Prisma bazi yollarda kodu kaybedip yalnizca metni tasiyor.
    expect(
      isConcurrencyConflict(new Error('could not serialize access due to concurrent update')),
    ).toBe(true);
    expect(isConcurrencyConflict(new Error('deadlock detected'))).toBe(true);
  });

  it('does not swallow ordinary errors', () => {
    expect(isConcurrencyConflict(new Error('Musteri bulunamadi'))).toBe(false);
    // P2002 benzersizlik ihlali — tekrar denemek COZMEZ, 409'a cevrilmemeli.
    expect(isConcurrencyConflict(Object.assign(new Error('x'), { code: 'P2002' }))).toBe(false);
    expect(isConcurrencyConflict('metin')).toBe(false);
    expect(isConcurrencyConflict(null)).toBe(false);
  });
});
