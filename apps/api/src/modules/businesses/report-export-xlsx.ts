/**
 * Gelir raporunu gercek Excel calisma kitabina (xlsx) cevirir.
 *
 * CSV surumu (report-export.ts) korunuyor; xlsx'in var olma sebebi CSV'nin
 * tasiyamadigi seyler: personel satirinin o personelin rengine boyanmasi,
 * sayi hucrelerinin TL bicimiyle gercek sayi olmasi (toplam alinabilsin) ve
 * birden fazla sayfa.
 *
 * TUTARLAR: getReports ciroyu TL olarak dondurur (Decimal totalPrice toplami);
 * kurus donusumu YOK. Prim kurallari ise KURUS tutar: FIXED_AMOUNT rateValue
 * 100'e bolunerek TL'ye cevrilir, PERCENTAGE rateValue 1-100 yuzde oldugundan
 * oldugu gibi yazilir.
 */
import ExcelJS from 'exceljs';
import type { ReportExportInput } from './report-export.js';

/** Calisma tipi icin gereken en kucuk kural bilgisi (StaffCommissionRule alt kumesi). */
export interface PayTypeRule {
  staffId: string | null;
  serviceId: string | null;
  rateType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  rateValue: number;
  isActive: boolean;
  /** Kuralin matrahi (hizmet/urun/paket). Bos = bilinmiyor, hepsi sayilir. */
  basis?: 'SERVICE' | 'PRODUCT' | 'PACKAGE' | null;
  /** Donem ciro esigi (kurus). Bos = esiksiz. */
  thresholdAmount?: number | null;
}

/**
 * Personelin calisma tipi.
 *
 * Kural: isletmenin aktif prim kurallarinda staffId bu personel olan YA DA
 * staffId bos (tum personel) olan en az bir kural varsa personel komisyonlu;
 * hic kural yoksa prim dogmaz (commission-policy pickRule null doner), yani
 * sabit ucretli sayilir. Metinde en ozgul kural gosterilir: personele ozel
 * ve hizmete bagli olmayan kural > personele ozel > isletme geneli.
 *
 * Gelir raporu hizmet cirosu oldugundan oran, varsa HIZMET matrahli ve
 * ESIKSIZ kuraldan okunur (pickRule'un basis/threshold suzgeciyle uyumlu);
 * yalnizca esikli/baska matrahli kural varsa bu, etikette belirtilir ki tek
 * oran okuyucuyu yaniltmasin.
 */
export function staffPayType(rules: PayTypeRule[], staffId: string): string {
  const applicable = rules
    .filter((r) => r.isActive && (!r.staffId || r.staffId === staffId))
    .sort((a, b) => {
      const score = (r: PayTypeRule) =>
        (r.staffId ? 4 : 0) + (r.serviceId ? 0 : 2) + (r.thresholdAmount ? 0 : 1);
      return score(b) - score(a);
    });
  if (applicable.length === 0) return 'Ücret';

  const serviceBased = applicable.filter((r) => !r.basis || r.basis === 'SERVICE');
  const rule = (serviceBased[0] ?? applicable[0])!;
  const rate = rule.rateType === 'PERCENTAGE'
    ? `%${rule.rateValue}`
    : `${(rule.rateValue / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`;
  const notes: string[] = [];
  // Hizmete ozel kurallar da varsa tek oran yaniltir; belirtilir.
  if (applicable.some((r) => r.serviceId)) notes.push('hizmete göre değişir');
  // Kademeli (esikli) kural varsa oran ciroya gore degisir.
  if (applicable.some((r) => r.thresholdAmount)) notes.push('ciro eşiğine göre değişir');
  // Secilen kural hizmet disi (urun/paket) matrahliysa gelirle dogrudan iliskili degil.
  if (rule.basis && rule.basis !== 'SERVICE') notes.push('ürün/paket primi');
  return notes.length > 0 ? `Komisyon (${rate}, ${notes.join(', ')})` : `Komisyon (${rate})`;
}

/**
 * Personel rengi yoksa id'den kararli bir renk. Ayni personel her indirmede
 * ayni rengi alsin diye rastgele degil, id'nin hash'i ile secilir.
 */
const FALLBACK_PALETTE = [
  'F4B6C2', 'B6D7F4', 'C9E4C5', 'FFE0A3', 'D9C2F0', 'F9D5B5', 'B2E5E0', 'E6D3B3',
];
export function staffFillColor(staffId: string, color: string | null | undefined): string {
  const hex = (color ?? '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return hex.toUpperCase();
  let h = 0;
  for (const ch of staffId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK_PALETTE[h % FALLBACK_PALETTE.length]!;
}

/** Koyu dolgu ustunde beyaz, acik dolgu ustunde siyah yazi (okunabilirlik). */
function textColorFor(hex: string): string {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '000000' : 'FFFFFF';
}

/** Acik ton: renkli personel satirinin altindaki hizmet satirlari. */
function lighten(hex: string, amount = 0.7): string {
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0');
  return (
    mix(parseInt(hex.slice(0, 2), 16)) +
    mix(parseInt(hex.slice(2, 4), 16)) +
    mix(parseInt(hex.slice(4, 6), 16))
  ).toUpperCase();
}

export const TL_FORMAT = '#,##0.00 "TL"';

export interface ReportXlsxStaff {
  staffId: string;
  name: string;
  revenue: number;
  count: number;
  color: string | null;
  uniqueCustomers?: number;
  repeatRate?: number;
  avgTicket?: number;
  avgRating?: number | null;
  reviewCount?: number;
  services?: Array<{ name: string; revenue: number; count: number }>;
}

export interface ReportXlsxInput extends Omit<ReportExportInput, 'byStaff'> {
  byStaff: ReportXlsxStaff[];
  commissionRules: PayTypeRule[];
}

export const SHEET_SUMMARY = 'Özet';
export const SHEET_STAFF = 'Personele Göre';

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } };

function headerRow(sheet: ExcelJS.Worksheet, cells: string[]) {
  const row = sheet.addRow(cells);
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
  });
  return row;
}

function moneyCells(row: ExcelJS.Row, columns: number[]) {
  for (const c of columns) row.getCell(c).numFmt = TL_FORMAT;
}

export async function buildReportWorkbook(input: ReportXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Randvy';
  wb.created = new Date();

  // ---- Ozet ----
  const summary = wb.addWorksheet(SHEET_SUMMARY);
  summary.columns = [{ width: 34 }, { width: 18 }, { width: 14 }];
  summary.addRow(['Gelir Raporu']).font = { bold: true, size: 14 };
  summary.addRow(['İşletme', input.businessName]);
  summary.addRow(['Dönem', `${input.from} – ${input.to}`]);
  summary.addRow([]);

  headerRow(summary, ['ÖZET', 'Değer']);
  moneyCells(summary.addRow(['Toplam gelir', input.summary.totalRevenue]), [2]);
  summary.addRow(['Tamamlanan randevu', input.summary.totalAppointments]);
  summary.addRow(['İptal edilen randevu', input.summary.cancelledAppointments]);
  moneyCells(summary.addRow(['Randevu başına ortalama', input.summary.avgRevenuePerAppointment]), [2]);
  summary.addRow(['Yeni müşteri', input.summary.newCustomers]);
  summary.addRow([]);

  headerRow(summary, ['GÜNLÜK GELİR', 'Gelir']);
  for (const day of input.dailyRevenue) moneyCells(summary.addRow([day.date, day.revenue]), [2]);
  summary.addRow([]);

  if (input.bySection && input.bySection.length > 0) {
    headerRow(summary, ['BÖLÜME GÖRE', 'Gelir', 'Adet']);
    for (const s of input.bySection) moneyCells(summary.addRow([s.name, s.revenue, s.count]), [2]);
    summary.addRow([]);
  }

  headerRow(summary, ['HİZMETE GÖRE', 'Gelir', 'Adet']);
  for (const s of input.byService) moneyCells(summary.addRow([s.name, s.revenue, s.count]), [2]);

  // ---- Personele Gore ----
  const staff = wb.addWorksheet(SHEET_STAFF);
  staff.columns = [
    { width: 28 }, // Personel / hizmet
    { width: 30 }, // Calisma tipi
    { width: 10 }, // Adet
    { width: 16 }, // Gelir
    { width: 14 }, // Ort. fis
    { width: 14 }, // Tekil musteri
    { width: 10 }, // Tekrar %
    { width: 10 }, // Puan
    { width: 10 }, // Yorum
  ];
  headerRow(staff, [
    'Personel', 'Çalışma tipi', 'Adet', 'Gelir', 'Ort. fiş',
    'Tekil müşteri', 'Tekrar %', 'Puan', 'Yorum',
  ]);
  staff.views = [{ state: 'frozen', ySplit: 1 }];

  for (const s of input.byStaff) {
    const fill = staffFillColor(s.staffId, s.color);
    const row = staff.addRow([
      s.name,
      staffPayType(input.commissionRules, s.staffId),
      s.count,
      s.revenue,
      s.avgTicket ?? (s.count > 0 ? Math.round(s.revenue / s.count) : 0),
      s.uniqueCustomers ?? null,
      s.repeatRate !== undefined ? s.repeatRate / 100 : null,
      s.avgRating ?? null,
      s.reviewCount ?? null,
    ]);
    // Tum satir personelin rengine boyanir; renk yoksa id'ye gore palet.
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fill}` } };
      cell.font = { bold: true, color: { argb: `FF${textColorFor(fill)}` } };
    });
    moneyCells(row, [4, 5]);
    row.getCell(7).numFmt = '0%';

    // Hizmet kirilimi: personel satirinin altina, acik tonda girintili satirlar.
    const light = lighten(fill);
    for (const svc of s.services ?? []) {
      const sub = staff.addRow([`    ${svc.name}`, '', svc.count, svc.revenue]);
      sub.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${light}` } };
      });
      moneyCells(sub, [4]);
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
