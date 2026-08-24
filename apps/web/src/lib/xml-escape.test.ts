import { describe, expect, it } from 'vitest';
import { escapeXml } from './xml-escape';

/**
 * Yasanan hata: "Masaj & Spa" etiketi kategori yedek SVG'sine kacissiz
 * gomuldu, SVG gecersiz XML oldu ve gorsel her tarayicida kirik cikti.
 * Kirilan tek kategori buydu — adinda "&" olan tek kategori.
 */
describe('escapeXml', () => {
  it('escapes the ampersand that broke the Masaj & Spa category image', () => {
    expect(escapeXml('Masaj & Spa')).toBe('Masaj &amp; Spa');
  });

  it('escapes every XML special character', () => {
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;',
    );
  });

  it('does not double-escape: & is replaced first', () => {
    // '&' sonra kacislansaydi '<' -> '&lt;' ciktisindaki '&' tekrar
    // kacislanip '&amp;lt;' olurdu.
    expect(escapeXml('<')).toBe('&lt;');
  });

  it('leaves no bare ampersand behind for any category label', () => {
    // Rota dosyasindaki etiket listesinin davranissal karsiligi: SVG'ye ne
    // gomulurse gomulsun ciplak '&' kalmamali.
    const labels = ['Kuafor', 'Guzellik', 'Masaj & Spa', 'Tirnak', 'Berber', 'Pet Kuafor'];
    for (const label of labels) {
      expect(escapeXml(label)).not.toMatch(/&(?!(amp|lt|gt|quot|apos);)/);
    }
  });
});
