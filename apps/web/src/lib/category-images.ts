// Görseller same-origin proxy üzerinden sunulur. Bazı mobil ağlar r2.dev
// alan adını engellediği için tarayıcıyı doğrudan R2'ye bağlamıyoruz.
const CATEGORY_IMAGE_VERSION = '20260719';
const categoryProxy = (slug: string) => `/api/category-images/${slug}?v=${CATEGORY_IMAGE_VERSION}`;

export const CATEGORY_IMAGES: Record<string, string> = {
  // gerçek DB slug'ları
  kuafor: categoryProxy('kuafor'),
  'guzellik-merkezi': categoryProxy('guzellik-merkezi'),
  'masaj-spa': categoryProxy('masaj-spa'),
  'tirnak-bakimi': categoryProxy('tirnak-bakimi'),
  'erkek-berberi': categoryProxy('erkek-berberi'),
  disci: categoryProxy('disci'),
  kisiselantrenor: categoryProxy('kisiselantrenor'),
  petkuafor: categoryProxy('petkuafor'),
  // kısa alias'lar (eski tile slug'ları için emniyet)
  guzellik: categoryProxy('guzellik-merkezi'),
  masaj: categoryProxy('masaj-spa'),
  tirnak: categoryProxy('tirnak-bakimi'),
  spa: categoryProxy('spa'),
  berber: categoryProxy('erkek-berberi'),
};

export function categoryImage(slug?: string | null, iconUrl?: string | null): string | undefined {
  const adminImage = iconUrl?.trim();
  if (adminImage) return adminImage;
  if (!slug) return undefined;
  return CATEGORY_IMAGES[slug];
}
