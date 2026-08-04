import { describe, expect, it } from 'vitest';
import {
  isValidInvoiceIdentity,
  renderIyzicoInvoiceOptions,
} from './subscription-checkout.routes.js';

describe('iyzico checkout invoice identity', () => {
  it('accepts the supported TCKN and VKN shapes', () => {
    expect(isValidInvoiceIdentity('TCKN', '12345678901')).toBe(true);
    expect(isValidInvoiceIdentity('VKN', '0123456789')).toBe(true);
  });

  it('rejects wrong types, lengths and a TCKN starting with zero', () => {
    expect(isValidInvoiceIdentity('TCKN', '01234567890')).toBe(false);
    expect(isValidInvoiceIdentity('TCKN', '1234567890')).toBe(false);
    expect(isValidInvoiceIdentity('VKN', '12345678901')).toBe(false);
    expect(isValidInvoiceIdentity('OTHER', '12345678901')).toBe(false);
  });

  it('renders the optional fields closed and escapes the signed state', () => {
    const html = renderIyzicoInvoiceOptions('signed-token\" onfocus=\"alert(1)');

    expect(html).toContain('Fatura için TCKN veya VKN kullanmak istiyorum');
    expect(html).toContain('id="invoice-fields" class="fields" hidden');
    expect(html).toContain('signed-token&quot; onfocus=&quot;alert(1)');
    expect(html).not.toContain('signed-token" onfocus=');
    expect(html).not.toContain('value="signed-token" onfocus="alert(1)"');
  });
});
