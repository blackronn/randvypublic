/**
 * Gelir raporunu Excel'de acilabilen CSV'ye cevirir.
 *
 * Neden CSV: xlsx uretimi icin ek bagimlilik gerekiyor ve Excel, asagidaki
 * bicimdeki CSV'yi sorunsuz aciyor:
 *  - UTF-8 BOM: Turkce karakterler bozulmasin.
 *  - Noktali virgul ayirici: Turkce Excel'de varsayilan liste ayiricisi bu;
 *    virgul kullanilirsa tum satir tek hucreye dusuyor.
 *  - Ondalik ayirici virgul.
 */
export interface ReportExportInput {
  businessName: string;
  from: string;
  to: string;
  summary: {
    totalRevenue: number;
    totalAppointments: number;
    cancelledAppointments: number;
    avgRevenuePerAppointment: number;
    newCustomers: number;
  };
  dailyRevenue: Array<{ date: string; revenue: number }>;
  byService: Array<{ name: string; revenue: number; count: number }>;
  /** Bolum tanimlamayan isletmede bos gelir; o zaman blok hic yazilmaz. */
  bySection?: Array<{ name: string; revenue: number; count: number }>;
  byStaff: Array<{ name: string; revenue: number; count: number }>;
}

const BOM = '﻿';
const SEP = ';';

/** Ayirici, tirnak veya satir sonu iceren degerleri Excel kurallarina gore kacisla sarar. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    // Excel Turkce yerelinde ondalik ayirici virgul.
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
  }
  const text = String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function row(...cells: Array<string | number | null | undefined>): string {
  return cells.map(csvCell).join(SEP);
}

export function buildReportCsv(input: ReportExportInput): string {
  const lines: string[] = [];

  lines.push(row('Gelir Raporu'));
  lines.push(row('İşletme', input.businessName));
  lines.push(row('Dönem', `${input.from} – ${input.to}`));
  lines.push('');

  lines.push(row('ÖZET'));
  lines.push(row('Toplam gelir (TL)', input.summary.totalRevenue));
  lines.push(row('Tamamlanan randevu', input.summary.totalAppointments));
  lines.push(row('İptal edilen randevu', input.summary.cancelledAppointments));
  lines.push(row('Randevu başına ortalama (TL)', input.summary.avgRevenuePerAppointment));
  lines.push(row('Yeni müşteri', input.summary.newCustomers));
  lines.push('');

  lines.push(row('GÜNLÜK GELİR'));
  lines.push(row('Tarih', 'Gelir (TL)'));
  for (const day of input.dailyRevenue) lines.push(row(day.date, day.revenue));
  lines.push('');

  if (input.bySection && input.bySection.length > 0) {
    lines.push(row('BÖLÜME GÖRE'));
    lines.push(row('Bölüm', 'Adet', 'Gelir (TL)'));
    for (const item of input.bySection) lines.push(row(item.name, item.count, item.revenue));
    lines.push('');
  }

  lines.push(row('HİZMETE GÖRE'));
  lines.push(row('Hizmet', 'Adet', 'Gelir (TL)'));
  for (const item of input.byService) lines.push(row(item.name, item.count, item.revenue));
  lines.push('');

  lines.push(row('PERSONELE GÖRE'));
  lines.push(row('Personel', 'Adet', 'Gelir (TL)'));
  for (const item of input.byStaff) lines.push(row(item.name, item.count, item.revenue));

  return BOM + lines.join('\r\n');
}

/** Dosya adi: bosluk ve Turkce karakterler indirme sirasinda sorun cikarmasin. */
export function reportFileName(businessName: string, from: string, to: string, ext: 'csv' | 'xlsx' = 'csv'): string {
  const slug = businessName
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'isletme';
  return `${slug}-gelir-raporu-${from}_${to}.${ext}`;
}
