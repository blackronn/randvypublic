import { describe, expect, it } from 'vitest';
import {
  LEGAL_DOCUMENT_VERSIONS,
  registrationDocumentForRole,
  requireCurrentLegalAcceptance,
} from './legal-policy.js';

describe('legal acceptance policy', () => {
  it('uses role-specific registration agreements', () => {
    expect(registrationDocumentForRole('CUSTOMER')).toBe('TERMS_CUSTOMER');
    expect(registrationDocumentForRole('BUSINESS_OWNER')).toBe('BUSINESS_MEMBERSHIP');
  });

  it('accepts the current document version', () => {
    expect(
      requireCurrentLegalAcceptance({
        documentKey: 'BUSINESS_SUBSCRIPTION',
        accepted: true,
        version: LEGAL_DOCUMENT_VERSIONS.BUSINESS_SUBSCRIPTION,
      }),
    ).toEqual({
      documentKey: 'BUSINESS_SUBSCRIPTION',
      documentVersion: '2026-07-10',
    });
  });

  it.each([
    { accepted: false, version: '2026-07-10' },
    { accepted: true, version: '' },
    { accepted: true, version: '2026-06-06' },
  ])('rejects missing, false, or stale acceptance: %o', ({ accepted, version }) => {
    expect(() =>
      requireCurrentLegalAcceptance({
        documentKey: 'BUSINESS_SUBSCRIPTION',
        accepted,
        version,
      }),
    ).toThrow(/Güncel sözleşme/);
  });
});
