/**
 * JSON-LD enjekte eden sunucu bileşeni (server component — 'use client' YOK).
 * Google için yapısal veri; tek obje veya dizi alır.
 *
 * GÜVENLİK: JSON-LD içeriği işletme adı/açıklaması gibi kullanıcı-kontrollü
 * alanlar içerir. `JSON.stringify` `<`, `>`, `&` karakterlerini kaçışlamaz;
 * ham `<script>` içine gömülünce `</script><script>...` ile breakout yapılıp
 * stored XSS oluşur. Bu yüzden bu karakterleri unicode escape'e çeviriyoruz.
 * (split/join + fromCharCode — kaynak kodda görünmez ASCII-dışı karakter yok.)
 */
function safeJsonLd(value: object): string {
  const lineSep = String.fromCharCode(0x2028);
  const paraSep = String.fromCharCode(0x2029);
  return JSON.stringify(value)
    .split('<').join('\\u003c')
    .split('>').join('\\u003e')
    .split('&').join('\\u0026')
    .split(lineSep).join('\\u2028')
    .split(paraSep).join('\\u2029');
}

export function JsonLd({ data }: { data: object | object[] }) {
  const items = Array.isArray(data) ? data : [data];
  return (
    <>
      {items.map((d, i) => (
        <script
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(d) }}
        />
      ))}
    </>
  );
}
