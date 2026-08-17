import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

const COLUMNS = [
  ['Sıra', 'order', 8],
  ['Arama', 'query', 22],
  ['İşletme Adı', 'name', 32],
  ['Kategori', 'category', 22],
  ['Adres', 'address', 45],
  ['Telefon', 'phone', 18],
  ['Web Sitesi', 'website', 32],
  ['Instagram', 'instagram', 32],
  ['Randevu Platformu', 'appointmentPlatform', 24],
  ['Randevu Linki', 'appointmentUrl', 34],
  ['Puan', 'rating', 10],
  ['Yorum Sayısı', 'reviewCount', 14],
  ['Durum', 'status', 21],
  ['Çalışma Saatleri', 'openingHours', 36],
  ['Google Maps', 'googleMapsUrl', 34],
  ['Enlem', 'latitude', 14],
  ['Boylam', 'longitude', 14],
  ['Toplanma Tarihi', 'collectedAt', 20],
  ['Not', 'note', 36],
];

function hyperlink(value, label) {
  return value ? { text: label || value, hyperlink: value, tooltip: value } : null;
}

function applyLinkStyle(cell) {
  cell.font = { color: { argb: 'FF1565C0' }, underline: true };
}

export async function writeBusinessesWorkbook(businesses, options) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Randvy Google Maps İşletme Aktarıcı';
  workbook.created = options.generatedAt;
  workbook.modified = options.generatedAt;
  workbook.calcProperties.fullCalcOnLoad = true;

  const summary = workbook.addWorksheet('Özet', {
    views: [{ showGridLines: false }],
    properties: { defaultRowHeight: 22 },
  });
  const sheet = workbook.addWorksheet('İşletmeler', {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 3, showGridLines: false }],
    properties: { defaultRowHeight: 28 },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  summary.columns = [{ width: 34 }, { width: 54 }];
  summary.getCell('A1').value = 'Google Maps İşletme Aktarımı';
  summary.getCell('A1').font = { bold: true, size: 18, color: { argb: 'FFFFFFFF' } };
  summary.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };
  for (const address of ['A1', 'B1']) {
    summary.getCell(address).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF17324D' },
    };
  }
  summary.getRow(1).height = 38;

  const appointmentCount = businesses.filter((item) => item.appointmentUrl).length;
  const instagramCount = businesses.filter((item) => item.instagram).length;
  const websiteCount = businesses.filter((item) => item.website).length;
  const summaryRows = [
    ['Arama', options.query],
    ['Toplam işletme', businesses.length],
    ['Telefonu bulunan', businesses.filter((item) => item.phone).length],
    ['Web sitesi bulunan', websiteCount],
    ['Instagram bulunan', instagramCount],
    ['Randevu bağlantısı bulunan', appointmentCount],
    ['Oluşturulma zamanı', options.generatedAt],
    ['Kaynak', "Google Maps'te Chromium ile görüntülenen herkese açık işletme sayfaları"],
    [
      'Açıklama',
      'Boş alanlar, ilgili bilginin herkese açık sayfada bulunamadığını gösterir. Randevu platformu yalnızca doğrulanabilen bağlantı varsa yazılır.',
    ],
  ];
  summary.addRows(summaryRows);
  summary.getCell('B8').numFmt = 'yyyy-mm-dd hh:mm';
  for (let row = 2; row <= summary.rowCount; row += 1) {
    summary.getCell(row, 1).font = { bold: true, color: { argb: 'FF17324D' } };
    summary.getRow(row).alignment = { vertical: 'top', wrapText: true };
    if (row % 2 === 0) {
      summary.getRow(row).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF3F6F9' },
      };
    }
  }
  summary.getRow(summary.rowCount).height = 48;

  sheet.columns = COLUMNS.map(([header, key, width]) => ({ header, key, width }));
  const rows = businesses.map((business) => {
    const normalized = Object.fromEntries(
      Object.entries(business).map(([key, value]) => [key, value === '' ? null : value]),
    );
    return {
      ...normalized,
      website: hyperlink(business.website, business.website ? 'Web sitesi' : ''),
      instagram: hyperlink(business.instagram, business.instagram ? 'Instagram' : ''),
      appointmentUrl: hyperlink(
        business.appointmentUrl,
        business.appointmentUrl ? 'Randevu al' : '',
      ),
      googleMapsUrl: hyperlink(business.googleMapsUrl, "Google Maps'te aç"),
    };
  });
  sheet.addRows(rows);

  const header = sheet.getRow(1);
  header.height = 32;
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17324D' } };
  header.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  header.border = { bottom: { style: 'medium', color: { argb: 'FF47B5A5' } } };

  for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    row.alignment = { vertical: 'top', wrapText: true };
    if (rowIndex % 2 === 0) {
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7FA' } };
    }
    for (const columnNumber of [7, 8, 10, 15]) {
      if (row.getCell(columnNumber).value) applyLinkStyle(row.getCell(columnNumber));
    }
  }

  sheet.getColumn('rating').numFmt = '0.0';
  sheet.getColumn('reviewCount').numFmt = '#,##0';
  sheet.getColumn('latitude').numFmt = '0.000000';
  sheet.getColumn('longitude').numFmt = '0.000000';
  sheet.getColumn('collectedAt').numFmt = 'yyyy-mm-dd hh:mm';
  sheet.autoFilter = { from: 'A1', to: `S${Math.max(1, sheet.rowCount)}` };

  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  await workbook.xlsx.writeFile(options.outputPath);
  return options.outputPath;
}
