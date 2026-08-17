import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { writeBusinessesWorkbook } from '../src/workbook.mjs';

test('iki sayfalı ve filtreli Excel çıktısı oluşturur', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maps-exporter-'));
  const outputPath = path.join(tempDir, 'ornek.xlsx');
  const generatedAt = new Date('2026-08-09T12:00:00Z');
  await writeBusinessesWorkbook(
    [
      {
        order: 1,
        query: 'maltepe berber',
        name: 'Örnek Berber',
        category: 'Berber',
        address: 'Maltepe, İstanbul',
        phone: '0216 123 45 67',
        website: 'https://example.com',
        instagram: 'https://instagram.com/ornek',
        appointmentPlatform: 'Fresha',
        appointmentUrl: 'https://fresha.com/a/ornek',
        rating: 4.8,
        reviewCount: 125,
        status: 'Açık/aktif',
        openingHours: 'Pazartesi 09:00-19:00',
        googleMapsUrl: 'https://google.com/maps/place/ornek/@40.9,29.1,15z',
        latitude: 40.9,
        longitude: 29.1,
        collectedAt: generatedAt,
        note: '',
      },
    ],
    { query: 'maltepe berber', outputPath, generatedAt },
  );

  const stats = await fs.stat(outputPath);
  assert.ok(stats.size > 1_000);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(outputPath);
  assert.deepEqual(
    workbook.worksheets.map((sheet) => sheet.name),
    ['Özet', 'İşletmeler'],
  );
  assert.equal(workbook.getWorksheet('İşletmeler').getCell('C2').value, 'Örnek Berber');
  assert.equal(workbook.getWorksheet('İşletmeler').getCell('S2').value, null);
  assert.equal(workbook.getWorksheet('İşletmeler').autoFilter, 'A1:S2');
});
