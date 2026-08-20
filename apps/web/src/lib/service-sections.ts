/**
 * MUSTERI TARAFINDA BOLUM VE KATEGORI GRUPLAMASI (web)
 * ----------------------------------------------------
 * Panelde kurulan hiyerarsi musteriye de aynen yansimali:
 *
 *   Bolum (Erkek / Kadin) -> Kategori (Sac Kesim) -> Hizmet
 *
 * Bolum bir FILTRE, kategori bir BASLIKTIR. Bolum secmek listeyi daraltir;
 * kategori listeyi ikiye bolmez, yalnizca gruplar.
 *
 * Sunucu her ikisini de zaten gonderiyor (`GET /api/businesses/:slug` ->
 * `sections` ve her hizmette `sectionId` + `category`); web randevu akisi
 * bunlari okumadigi icin isletmenin kurdugu yapi musteriye hic ulasmiyordu.
 *
 * NEDEN AYRI DOSYA: ayni kurallar hem isletme sayfasinda (ServiceAccordion)
 * hem randevu akisinda (/book/[slug]) gerekiyor. Kurallar iki ekranda ayri
 * yazilirsa zamanla ayrisir ve "salonda gorunen hizmet randevuda gorunmuyor"
 * turu sessiz hatalar dogar. Mobil tarafin `apps/mobile/src/lib/service-sections.ts`
 * dosyasinin birebir web ikizidir — davranis farki OLMAMALI.
 */

/** "Tumu" sekmesi: bir bolum degil, filtreyi kapatma. */
export const ALL_SECTIONS_KEY = '__all__';
/** Hicbir boluma atanmamis hizmetlerin sekmesi. */
export const NO_SECTION_KEY = '__general__';

/** Kategorisiz hizmetlerin grup anahtari. */
const UNCATEGORIZED_KEY = '__other__';

/**
 * Public uctan gelen bolum ozeti (yalnizca aktif bolumler doner).
 * `BusinessSection` bu sekle yapisal olarak uyar; tip bagimliligi kurmamak
 * icin burada asgari alanlarla tanimlanir.
 */
export interface PublicSection {
  id: string;
  name: string;
  color?: string | null;
}

/** Gruplamanin okudugu asgari hizmet alanlari. */
export interface GroupableService {
  id: string;
  sectionId?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
}

export interface SectionTab {
  key: string;
  label: string;
  color: string | null;
  count: number;
}

export interface CategoryGroup<T> {
  key: string;
  name: string;
  items: T[];
}

export interface SectionGroup<T> {
  /** Bolum kimligi ya da bolumsuzler icin NO_SECTION_KEY. */
  key: string;
  name: string;
  color: string | null;
  items: T[];
}

/**
 * Hizmetin MUSTERIYE GORUNEN bolumu.
 *
 * Bolum gizlenmis olabilir: public uc yalnizca aktif bolumleri dondurur ama
 * hizmetin `sectionId`'si o gorunmez kimlige isaret etmeye devam eder. Boyle
 * bir hizmet listeden DUSMEMELI — "Genel"e alinir. Aksi halde isletme bir
 * bolumu gizlediginde altindaki hizmetler musteri icin sessizce yok olur ve
 * alinabilecek randevu alinmaz.
 */
function visibleSectionId(service: GroupableService, known: Set<string>): string | null {
  const id = service.sectionId ?? null;
  return id && known.has(id) ? id : null;
}

/**
 * Bolum sekmeleri. BOS DIZI = serit hic gosterilmez.
 *
 * Serit yalnizca AYRIM VARSA bilgi tasir: tek kovaya dusen bir liste icin
 * "Tumu / Erkek Bolumu" gostermek kullaniciya secim gibi gorunen ama hicbir
 * seyi degistirmeyen bir kontrol koymaktir. Bu yuzden dolu kova sayisi ikiden
 * azsa serit yoktur — bolum tanimlamamis isletmelerde de ekran eskisi gibi
 * kalir.
 */
export function buildSectionTabs(
  sections: PublicSection[],
  services: GroupableService[],
): SectionTab[] {
  const known = new Set(sections.map((s) => s.id));
  const counts = new Map<string, number>();
  let generalCount = 0;

  services.forEach((service) => {
    const id = visibleSectionId(service, known);
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    else generalCount += 1;
  });

  // Bos bolum sekmesi acilmaz: musteri dokununca bos liste gormemeli.
  const filled = sections.filter((s) => (counts.get(s.id) ?? 0) > 0);
  const buckets = filled.length + (generalCount > 0 ? 1 : 0);
  if (buckets < 2) return [];

  const tabs: SectionTab[] = [
    { key: ALL_SECTIONS_KEY, label: 'Tümü', color: null, count: services.length },
    ...filled.map((s) => ({
      key: s.id,
      label: s.name,
      color: s.color ?? null,
      count: counts.get(s.id) ?? 0,
    })),
  ];

  if (generalCount > 0) {
    tabs.push({ key: NO_SECTION_KEY, label: 'Genel', color: null, count: generalCount });
  }

  return tabs;
}

/** Secili sekmeye gore hizmetleri suzer. */
export function filterBySection<T extends GroupableService>(
  services: T[],
  sections: PublicSection[],
  key: string,
): T[] {
  if (key === ALL_SECTIONS_KEY) return services;
  const known = new Set(sections.map((s) => s.id));
  if (key === NO_SECTION_KEY) {
    return services.filter((s) => visibleSectionId(s, known) === null);
  }
  return services.filter((s) => visibleSectionId(s, known) === key);
}

/**
 * "Tumu" gorunumu icin hizmetleri BOLUME gore gruplar.
 *
 * NEDEN GEREKLI: kategori bolume aittir, yani ayni ad iki bolumde birden
 * bulunabilir ("Sac Kesim" hem Erkek hem Kadin altinda). Bunlar ayri
 * kayitlar oldugu icin "Tumu"de yan yana IKI "Sac Kesim" basligi cikar ve
 * musteri hangisinin hangi bolum oldugunu anlayamaz. Bolum akordeonu bu
 * belirsizligi kaldirir: kategori her zaman bir bolumun ICINDE gorunur.
 *
 * BOS DIZI = bolum ayrimi yok; cagiran dogrudan kategoriye gecmeli. Olcut
 * `buildSectionTabs` ile ayni: dolu kova sayisi ikiden azsa ayrim yoktur.
 */
export function groupBySection<T extends GroupableService>(
  sections: PublicSection[],
  services: T[],
): SectionGroup<T>[] {
  const known = new Set(sections.map((s) => s.id));
  const buckets = new Map<string, T[]>();
  const general: T[] = [];

  services.forEach((service) => {
    const id = visibleSectionId(service, known);
    if (!id) {
      general.push(service);
      return;
    }
    const list = buckets.get(id);
    if (list) list.push(service);
    else buckets.set(id, [service]);
  });

  // Bolum sirasi sunucudan gelir (sortOrder); bos bolum listelenmez.
  const groups: SectionGroup<T>[] = sections
    .filter((s) => (buckets.get(s.id)?.length ?? 0) > 0)
    .map((s) => ({
      key: s.id,
      name: s.name,
      color: s.color ?? null,
      items: buckets.get(s.id) ?? [],
    }));

  if (general.length > 0) {
    groups.push({ key: NO_SECTION_KEY, name: 'Genel', color: null, items: general });
  }

  return groups.length < 2 ? [] : groups;
}

/**
 * Kategoriye gore gruplar. Grup sirasi hizmet sirasindan gelir (sunucu ada
 * gore siraliyor); yalnizca kategorisizler SONA alinir — "Diğer" bir kategori
 * degil, artiktir ve listenin basinda durmasi menuyu bozar.
 */
export function groupByCategory<T extends GroupableService>(services: T[]): CategoryGroup<T>[] {
  const map = new Map<string, CategoryGroup<T>>();

  services.forEach((service) => {
    const key = service.categoryId ?? UNCATEGORIZED_KEY;
    let group = map.get(key);
    if (!group) {
      group = { key, name: service.category?.name ?? 'Diğer', items: [] };
      map.set(key, group);
    }
    group.items.push(service);
  });

  // Array.prototype.sort kararli: 0 donen ciftler ekleme sirasini korur.
  return Array.from(map.values()).sort((a, b) => {
    if (a.key === UNCATEGORIZED_KEY) return 1;
    if (b.key === UNCATEGORIZED_KEY) return -1;
    return 0;
  });
}

/** Silinen/gizlenen bolum seciliyken sekme kaybolur; sessizce "Tumu"ye don. */
export function resolveActiveKey(tabs: SectionTab[], desired: string): string {
  return tabs.some((t) => t.key === desired) ? desired : ALL_SECTIONS_KEY;
}
