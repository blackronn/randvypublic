const TURKISH_CHAR_ALTERNATIVES: Readonly<Record<string, string>> = {
  c: 'ç',
  ç: 'c',
  C: 'Ç',
  Ç: 'C',
  g: 'ğ',
  ğ: 'g',
  G: 'Ğ',
  Ğ: 'G',
  i: 'ı',
  ı: 'i',
  I: 'İ',
  İ: 'I',
  o: 'ö',
  ö: 'o',
  O: 'Ö',
  Ö: 'O',
  s: 'ş',
  ş: 's',
  S: 'Ş',
  Ş: 'S',
  u: 'ü',
  ü: 'u',
  U: 'Ü',
  Ü: 'U',
};

/**
 * PostgreSQL'in case-insensitive araması aksan/Türkçe harf farkını çözmez.
 * Kısa kullanıcı sorgularının makul sayıdaki Türkçe/ASCII yazım varyantlarını
 * üretir: "sac kesimi" sorgusu "saç kesimi" kaydını da bulabilir.
 */
export function turkishSearchVariants(input: string, maxVariants = 256): string[] {
  const source = input.trim().replace(/\s+/g, ' ');
  if (!source) return [];

  const replaceablePositions = Array.from(source)
    .map((character, index) => ({ index, alternative: TURKISH_CHAR_ALTERNATIVES[character] }))
    .filter((item): item is { index: number; alternative: string } => Boolean(item.alternative))
    .slice(0, Math.floor(Math.log2(Math.max(1, maxVariants))));

  const variants = new Set<string>();
  const combinationCount = Math.min(2 ** replaceablePositions.length, maxVariants);

  for (let mask = 0; mask < combinationCount; mask += 1) {
    const characters = Array.from(source);
    replaceablePositions.forEach((item, bit) => {
      if ((mask & (1 << bit)) !== 0) characters[item.index] = item.alternative;
    });
    variants.add(characters.join(''));
  }

  return [...variants];
}
