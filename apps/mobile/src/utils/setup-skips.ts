import { getSecureItem, setSecureItem } from '@/utils/secure-storage';

/**
 * "Isletmeni tamamla" kartinda ATLANAN adimlar.
 *
 * Cihazda tutulur, sunucuya yazilmaz: tek kisilik salonun "personel
 * eklemeyecegim" demesi bir tercih, isletme verisi degil. Anahtar isletme
 * id'siyle — ayni cihazda baska bir isletmeye girilirse tercih karismaz.
 *
 * Deger bir anahtar listesi (ornegin ["staff"]); okunamazsa bos liste doner
 * ve kart adimi yeniden bekleyen gosterir, hic bir sey kirilmaz.
 */
const storageKeyFor = (businessId: string) => `business_setup_skipped_${businessId}`;

export async function loadSkippedSetupSteps(businessId: string): Promise<string[]> {
  try {
    const raw = await getSecureItem(storageKeyFor(businessId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveSkippedSetupSteps(businessId: string, keys: string[]): Promise<void> {
  try {
    await setSecureItem(storageKeyFor(businessId), JSON.stringify(keys));
  } catch {
    // Depolama yazilamadiysa tercih yalnizca bu oturumda kalir; kart yine calisir.
  }
}
