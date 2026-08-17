import { describe, expect, it } from 'vitest';
import { splitPersonName } from './waitlist.service.js';

describe('bekleme listesinden musteri defterine ad ayirma', () => {
  it('tek kelimelik isimde soyadi bos birakir', () => {
    expect(splitPersonName('Ayşe')).toEqual({ firstName: 'Ayşe', lastName: null });
  });

  it('ilk kelimeyi ad, kalanini soyad kabul eder', () => {
    expect(splitPersonName('Ayşe Yılmaz')).toEqual({ firstName: 'Ayşe', lastName: 'Yılmaz' });
    expect(splitPersonName('Ayşe Nur Yılmaz')).toEqual({
      firstName: 'Ayşe',
      lastName: 'Nur Yılmaz',
    });
  });

  it('fazla bosluklari temizler', () => {
    expect(splitPersonName('  Ayşe   Yılmaz  ')).toEqual({
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
    });
  });

  // Bos ad, cagiran tarafta 422 tetikler: ManualCustomer.firstName zorunlu.
  it('bos girdide ad uretmez', () => {
    expect(splitPersonName('   ')).toEqual({ firstName: '', lastName: null });
  });
});
