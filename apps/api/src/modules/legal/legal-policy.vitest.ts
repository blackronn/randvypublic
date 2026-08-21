import { describe, expect, it } from 'vitest';
import {
  LEGAL_DOCUMENT_PREVIOUS_VERSIONS,
  LEGAL_DOCUMENT_VERSIONS,
  isAcceptedLegalVersion,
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
      documentVersion: '2026-08-14',
    });
  });

  // Web (legal-info.ts) 14 Agustos'tan beri bu tarihi gonderiyor; API bunu
  // reddederse iyzico checkout "Guncel sozlesmenin kabul edilmesi zorunludur" ile duser.
  it('matches the version the web app sends for business documents', () => {
    expect(LEGAL_DOCUMENT_VERSIONS.BUSINESS_SUBSCRIPTION).toBe('2026-08-14');
    expect(LEGAL_DOCUMENT_VERSIONS.BUSINESS_MEMBERSHIP).toBe('2026-08-14');
  });

  it('keeps accepting the previous version during the mobile OTA transition and records it as-is', () => {
    expect(LEGAL_DOCUMENT_PREVIOUS_VERSIONS.BUSINESS_SUBSCRIPTION).toContain('2026-07-10');
    expect(
      requireCurrentLegalAcceptance({
        documentKey: 'BUSINESS_SUBSCRIPTION',
        accepted: true,
        version: '2026-07-10',
      }),
    ).toEqual({ documentKey: 'BUSINESS_SUBSCRIPTION', documentVersion: '2026-07-10' });
    expect(isAcceptedLegalVersion('TERMS_CUSTOMER', '2026-08-14')).toBe(false);
  });

  it.each([
    { accepted: false, version: '2026-08-14' },
    { accepted: true, version: '' },
    { accepted: true, version: '2026-06-06' },
    { accepted: true, version: undefined as unknown as string },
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
