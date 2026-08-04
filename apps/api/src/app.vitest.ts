import { describe, expect, it } from 'vitest';
import {
  isAllowedIyzicoCallbackOrigin,
  isIyzicoCheckoutDocumentRequest,
} from './app.js';

describe('iyzico callback CORS policy', () => {
  it('accepts server callbacks and opaque browser form origins', () => {
    expect(isAllowedIyzicoCallbackOrigin(undefined)).toBe(true);
    expect(isAllowedIyzicoCallbackOrigin('null')).toBe(true);
    expect(isAllowedIyzicoCallbackOrigin('https://api.iyzipay.com')).toBe(true);
    expect(isAllowedIyzicoCallbackOrigin('https://sandbox-api.iyzipay.com')).toBe(true);
  });

  it('rejects unrelated browser origins', () => {
    expect(isAllowedIyzicoCallbackOrigin('https://attacker.example')).toBe(false);
  });
});

describe('iyzico checkout document CORS policy', () => {
  it('bypasses API CORS only for checkout document navigation and form submission', () => {
    expect(isIyzicoCheckoutDocumentRequest('GET', '/api/subscription-checkout/iyzico')).toBe(true);
    expect(isIyzicoCheckoutDocumentRequest('HEAD', '/api/subscription-checkout/iyzico')).toBe(true);
    expect(isIyzicoCheckoutDocumentRequest('POST', '/api/subscription-checkout/iyzico')).toBe(true);
  });

  it('does not bypass CORS for other methods or API routes', () => {
    expect(isIyzicoCheckoutDocumentRequest('PUT', '/api/subscription-checkout/iyzico')).toBe(false);
    expect(isIyzicoCheckoutDocumentRequest('POST', '/api/subscriptions')).toBe(false);
    expect(isIyzicoCheckoutDocumentRequest('POST', '/api/subscription-return/iyzico')).toBe(false);
  });
});
