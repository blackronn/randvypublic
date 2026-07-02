// Kategori kapak görselleri (Unsplash — ücretsiz, hotlink'e izinli).
// Slug → görsel. Admin'den iconUrl gelene kadar buradan beslenir.
const U = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=600&q=80&auto=format&fit=crop`;

export const CATEGORY_IMAGES: Record<string, string> = {
  // gerçek DB slug'ları
  kuafor: U('1560066984-138dadb4c035'), // kuaför / saç salonu
  'guzellik-merkezi': U('1487412947147-5cebf100ffc2'), // makyaj / güzellik
  'masaj-spa': U('1540555700478-4be289fbecef'), // masaj / spa
  'tirnak-bakimi': U('1604654894610-df63bc536371'), // tırnak / manikür
  'erkek-berberi': U('1599351431202-1e0f0137899a'), // erkek berberi
  disci: U('1606811841689-23dfddce3e95'), // dişçi / diş kliniği
  kisiselantrenor: U('1571019613454-1cb2f99b2d8b'), // kişisel antrenör / spor salonu
  petkuafor: U('1516734212186-a967f81ad0d7'), // pet kuaför / köpek yıkama
  // kısa alias'lar (eski tile slug'ları için emniyet)
  guzellik: U('1487412947147-5cebf100ffc2'),
  masaj: U('1540555700478-4be289fbecef'),
  tirnak: U('1604654894610-df63bc536371'),
  spa: U('1600334089648-b0d9d3028eb2'),
  berber: U('1599351431202-1e0f0137899a'),
};

export function categoryImage(slug?: string | null): string | undefined {
  if (!slug) return undefined;
  return CATEGORY_IMAGES[slug];
}
