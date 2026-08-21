export const LEGAL_DOCUMENT_VERSIONS = {
  TERMS_CUSTOMER: '2026-07-10',
  // 14 Agustos 2026: KVKK 2026/347 uyumu icin isletme sozlesme metinleri degisti
  // (web legal-info.ts ile ayni deger olmali; web bu tarihi gonderiyor).
  BUSINESS_MEMBERSHIP: '2026-08-14',
  BUSINESS_SUBSCRIPTION: '2026-08-14',
} as const;

export type LegalDocumentKey = keyof typeof LEGAL_DOCUMENT_VERSIONS;

/**
 * Gecis donemi icin hala kabul edilen ESKI surumler. Mobil uygulama sozlesme
 * surumunu sabit olarak tasidigindan yeni OTA yayinlanana kadar eski tarihi
 * gondermeye devam eder; bu liste olmadan mobil odeme/kayit kirilir.
 * Mobil OTA cikip eski surum yayinda kalmayinca buradan kaldirilmali.
 */
export const LEGAL_DOCUMENT_PREVIOUS_VERSIONS: Record<LegalDocumentKey, readonly string[]> = {
  TERMS_CUSTOMER: [],
  BUSINESS_MEMBERSHIP: ['2026-07-10'],
  BUSINESS_SUBSCRIPTION: ['2026-07-10'],
};

export function registrationDocumentForRole(
  role: string | undefined,
): 'TERMS_CUSTOMER' | 'BUSINESS_MEMBERSHIP' {
  return role === 'BUSINESS_OWNER' ? 'BUSINESS_MEMBERSHIP' : 'TERMS_CUSTOMER';
}

export function isAcceptedLegalVersion(documentKey: LegalDocumentKey, version: string): boolean {
  return (
    version === LEGAL_DOCUMENT_VERSIONS[documentKey] ||
    LEGAL_DOCUMENT_PREVIOUS_VERSIONS[documentKey].includes(version)
  );
}

export function requireCurrentLegalAcceptance(input: {
  documentKey: LegalDocumentKey;
  accepted: boolean;
  version: string;
}): { documentKey: LegalDocumentKey; documentVersion: string } {
  if (!input.accepted || typeof input.version !== 'string' || !isAcceptedLegalVersion(input.documentKey, input.version)) {
    throw new Error('Güncel sözleşmenin kabul edilmesi zorunludur');
  }

  return {
    documentKey: input.documentKey,
    // Kayda kullanicinin gercekten onayladigi surum yazilir; gecis doneminde
    // eski surumu onaylayan mobil kullaniciya yeni surumu onaylamis gibi
    // davranmamak icin sabit "guncel" degeri yazilmaz.
    documentVersion: input.version,
  };
}
