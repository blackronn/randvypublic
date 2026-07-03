// Kategori kapak görselleri — kendi R2 bucket'ımızdan (Unsplash hotlink kaldırıldı).
// Slug → görsel. Admin'den iconUrl gelene kadar buradan beslenir.
const R2 = (slug: string) =>
  `https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev/categories/${slug}.jpg`;

export const CATEGORY_IMAGES: Record<string, string> = {
  // gerçek DB slug'ları
  kuafor: R2('kuafor'),
  'guzellik-merkezi': R2('guzellik-merkezi'),
  'masaj-spa': R2('masaj-spa'),
  'tirnak-bakimi': R2('tirnak-bakimi'),
  'erkek-berberi': R2('erkek-berberi'),
  disci: R2('disci'),
  kisiselantrenor: R2('kisiselantrenor'),
  petkuafor: R2('petkuafor'),
  // kısa alias'lar (eski tile slug'ları için emniyet)
  guzellik: R2('guzellik-merkezi'),
  masaj: R2('masaj-spa'),
  tirnak: R2('tirnak-bakimi'),
  spa: R2('spa'),
  berber: R2('erkek-berberi'),
};

export function categoryImage(slug?: string | null): string | undefined {
  if (!slug) return undefined;
  return CATEGORY_IMAGES[slug];
}
