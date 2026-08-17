import test from 'node:test';
import assert from 'node:assert/strict';
import { __testables } from '../src/website-scanner.mjs';

test('randevu platformlarını alan adından tanır', () => {
  assert.equal(__testables.platformFor(new URL('https://www.fresha.com/a/example')), 'Fresha');
  assert.equal(
    __testables.platformFor(new URL('https://salon.example/randevu')),
    'İşletmenin kendi randevu sayfası',
  );
});

test('HTML içindeki göreli ve mutlak bağlantıları çıkarır', () => {
  const html =
    '<a href="/iletisim">İletişim</a><a href="https://instagram.com/ornek">Instagram</a>';
  const urls = __testables.extractUrls(html, 'https://example.com').map(String);
  assert.deepEqual(urls, ['https://example.com/iletisim', 'https://instagram.com/ornek']);
});

test('yerel adresleri site taramasına almaz', () => {
  assert.equal(__testables.safeUrl('http://localhost/admin'), null);
  assert.equal(__testables.safeUrl('javascript:alert(1)', 'https://example.com'), null);
});
