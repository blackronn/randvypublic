/**
 * XML/SVG icine gomulecek metni kacislar.
 *
 * NEDEN VAR: kategori yedek gorseli (api/category-images) etiketi SVG'ye ham
 * gomuyordu. "Masaj & Spa" adindaki ciplak "&" tum SVG'yi gecersiz XML yapti;
 * tarayicilar SVG'yi HTML gibi hosgorulu DEGIL, XML olarak kati parse eder ve
 * gorsel her yerde kirik cikti. SVG'ye giren HER dinamik metin buradan gecmeli.
 *
 * Sira onemli: '&' ILK kacislanmali, yoksa digerlerinin urettigi '&amp;' gibi
 * diziler ikinci kez kacislanir.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
