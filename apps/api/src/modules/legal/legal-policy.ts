export const LEGAL_DOCUMENT_VERSIONS = {
  TERMS_CUSTOMER: '2026-07-10',
  BUSINESS_MEMBERSHIP: '2026-07-10',
  BUSINESS_SUBSCRIPTION: '2026-07-10',
} as const;

export type LegalDocumentKey = keyof typeof LEGAL_DOCUMENT_VERSIONS;

export function registrationDocumentForRole(
  role: string | undefined,
): 'TERMS_CUSTOMER' | 'BUSINESS_MEMBERSHIP' {
  return role === 'BUSINESS_OWNER' ? 'BUSINESS_MEMBERSHIP' : 'TERMS_CUSTOMER';
}

export function requireCurrentLegalAcceptance(input: {
  documentKey: LegalDocumentKey;
  accepted: boolean;
  version: string;
}): { documentKey: LegalDocumentKey; documentVersion: string } {
  const currentVersion = LEGAL_DOCUMENT_VERSIONS[input.documentKey];
  if (!input.accepted || input.version !== currentVersion) {
    throw new Error('Güncel sözleşmenin kabul edilmesi zorunludur');
  }

  return {
    documentKey: input.documentKey,
    documentVersion: currentVersion,
  };
}
