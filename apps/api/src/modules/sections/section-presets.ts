/**
 * Isletme panelindeki "Hazir Bolumler" katalogu.
 *
 * Statik veri — SERVICE_PRESET_GROUPS ile ayni gelenek: DB'de tutulmaz,
 * isletme secene kadar bir kaydi yoktur. Amac ilk kurulumda bos bir ekran
 * yerine tek dokunusla baslanabilir bir liste sunmak.
 *
 * Bolum bir ORGANIZASYON siniridir, muhasebe siniri degil. Bu yuzden katalog
 * "salonun icindeki alanlar" etrafinda kurulu (Erkek Bolumu, Spa) — hizmet
 * kategorileri (Sac, Tirnak) degil. Kategori zaten bir alt kat.
 *
 * IKON YOK. Emoji ikonlar panelde yapay duruyordu ve isletme sahibi her
 * kategori/bolum eklerken bir emoji secmeye zorlaniyordu. Ayirt edicilik
 * renkle saglaniyor: renk seritte ve takvimde islevsel bir isaret, emoji
 * ise yalnizca susleme idi.
 */

export interface SectionPreset {
  name: string;
  /** Bolum seridinde ve takvimde kullanilan renk. */
  color: string;
}

export const SECTION_PRESETS: SectionPreset[] = [
  { name: 'Erkek Bölümü', color: '#2F6FB0' },
  { name: 'Kadın Bölümü', color: '#C0568C' },
  { name: 'Çocuk Bölümü', color: '#E08A2E' },
  { name: 'Güzellik & Bakım', color: '#8E6BC4' },
  { name: 'Tırnak Stüdyosu', color: '#D2555F' },
  { name: 'Spa & Masaj', color: '#2E8B72' },
  { name: 'Epilasyon', color: '#B8863B' },
  { name: 'Cilt Bakımı', color: '#4A93A8' },
];

/** Isletmenin mevcut bolum adlariyla cakisanlari eler. */
export function availableSectionPresets(existingNames: string[]): SectionPreset[] {
  // Turkce buyuk/kucuk harf tuzagi ('i' -> 'İ') katalog eslemesini bozar;
  // karsilastirma yalnizca bosluk ve harf buyuklugu icin normalize edilir.
  const taken = new Set(existingNames.map((n) => n.trim().toLocaleLowerCase('tr')));
  return SECTION_PRESETS.filter((p) => !taken.has(p.name.trim().toLocaleLowerCase('tr')));
}
