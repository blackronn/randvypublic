import test from 'node:test';
import assert from 'node:assert/strict';
import { __testables } from '../src/google-maps.mjs';

test("Google Maps URL'sinden koordinatları ayırır", () => {
  assert.deepEqual(
    __testables.parseCoordinates('https://google.com/maps/place/X/@40.9251,29.1302,15z'),
    {
      latitude: 40.9251,
      longitude: 29.1302,
    },
  );
  assert.deepEqual(
    __testables.parseCoordinates(
      'https://google.com/maps/place/X/data=!8m2!3d40.9435!4d29.1409!16sabc',
    ),
    { latitude: 40.9435, longitude: 29.1409 },
  );
});

test('Türkçe sayı biçimlerini okur', () => {
  assert.equal(__testables.parseNumber('4,7'), 4.7);
  assert.equal(__testables.parseNumber('(1.234 yorum)'), 1234);
});

test('adres ve telefon etiketlerini temizler', () => {
  assert.equal(__testables.cleanLabel('Adres: Maltepe, İstanbul', ['Adres']), 'Maltepe, İstanbul');
  assert.equal(__testables.cleanLabel('Telefon: 0216 123 45 67', ['Telefon']), '0216 123 45 67');
});
