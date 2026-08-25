import { describe, expect, it } from 'vitest';
import { describeServiceDeleteBlockers, resolveServicePricing } from './services.service.js';

const NONE = {
  appointments: 0,
  appointmentServices: 0,
  packageTemplates: 0,
  customerPackages: 0,
};

describe('service delete blockers', () => {
  it('allows deletion when nothing references the service', () => {
    expect(describeServiceDeleteBlockers(NONE)).toBeNull();
  });

  it('blocks deletion for appointment history', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, appointments: 3 });
    expect(message).toContain('randevu geçmişi');
    expect(message).not.toContain('paket tanımı');
  });

  it('treats multi-service appointment rows as appointment history', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, appointmentServices: 1 });
    expect(message).toContain('randevu geçmişi');
  });

  it('blocks deletion for package definitions', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, packageTemplates: 2 });
    expect(message).toContain('paket tanımı');
    expect(message).not.toContain('randevu geçmişi');
  });

  it('blocks deletion for packages already sold to customers', () => {
    const message = describeServiceDeleteBlockers({ ...NONE, customerPackages: 1 });
    expect(message).toContain('paket tanımı');
  });

  it('lists both reasons without repeating them', () => {
    const message = describeServiceDeleteBlockers({
      appointments: 4,
      appointmentServices: 2,
      packageTemplates: 1,
      customerPackages: 5,
    });
    expect(message).toContain('randevu geçmişi ve paket tanımı');
    expect(message?.match(/randevu geçmişi/g)).toHaveLength(1);
  });

  it('always points the user to deactivation as the alternative', () => {
    expect(describeServiceDeleteBlockers({ ...NONE, appointments: 1 })).toContain(
      'pasifleştirebilirsiniz',
    );
  });
});

/**
 * "Fiyat belirtmek istemiyorum": fiyat gizliyken kolonda 0/null sabitlenir,
 * gizli degilken fiyat zorunludur. Musteri yuzeyleri gizli hizmette fiyat
 * alanini tamamen bos birakir; karma secimde toplam gosterilmez.
 */
describe('service pricing with hidden price option', () => {
  it('pins price to 0 and clears maxPrice when the price is hidden', () => {
    expect(resolveServicePricing({ isPriceHidden: true, price: 850, maxPrice: 1200 })).toEqual({
      price: 0,
      maxPrice: null,
      isPriceHidden: true,
    });
  });

  it('allows creating a hidden-price service without any price', () => {
    expect(resolveServicePricing({ isPriceHidden: true })).toEqual({
      price: 0,
      maxPrice: null,
      isPriceHidden: true,
    });
  });

  it('requires a price when the price is not hidden', () => {
    expect(() => resolveServicePricing({ isPriceHidden: false, price: null })).toThrow(
      /Fiyat girin/,
    );
  });

  it('keeps the given price range when the price is visible', () => {
    expect(resolveServicePricing({ isPriceHidden: false, price: 500, maxPrice: 800 })).toEqual({
      price: 500,
      maxPrice: 800,
      isPriceHidden: false,
    });
  });

  it('still rejects a reversed price range for visible prices', () => {
    expect(() => resolveServicePricing({ isPriceHidden: false, price: 800, maxPrice: 500 })).toThrow(
      /Maksimum fiyat/,
    );
  });
});
