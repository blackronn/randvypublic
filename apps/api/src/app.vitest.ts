import { describe, expect, it } from 'vitest';
import { isAllowedIyzicoCallbackOrigin } from './app.js';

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
