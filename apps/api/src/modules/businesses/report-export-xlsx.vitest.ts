import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  SHEET_STAFF,
  SHEET_SUMMARY,
  TL_FORMAT,
  buildReportWorkbook,
  staffFillColor,
  staffPayType,
  type PayTypeRule,
} from './report-export-xlsx.js';

const ALI = '11111111-1111-1111-1111-111111111111';
const AYSE = '22222222-2222-2222-2222-222222222222';

const RULES: PayTypeRule[] = [
  // Ali'ye ozel %15; Ayse icin kural yok -> ucretli.
  { staffId: ALI, serviceId: null, rateType: 'PERCENTAGE', rateValue: 15, isActive: true },
];

const INPUT = {
  businessName: 'Hatay Erkek Kuaförü',
  from: '2026-08-01',
  to: '2026-08-31',
  summary: {
    totalRevenue: 12500,
    totalAppointments: 42,
    cancelledAppointments: 3,
    avgRevenuePerAppointment: 297.62,
    newCustomers: 11,
  },
  dailyRevenue: [{ date: '2026-08-01', revenue: 500 }],
  byService: [{ name: 'Saç Kesimi', revenue: 4000, count: 20 }],
  byStaff: [
    {
      staffId: ALI, name: 'Ali Veli', revenue: 8000, count: 30, color: '#10b981',
      avgTicket: 267, uniqueCustomers: 12, repeatRate: 25, avgRating: 4.5, reviewCount: 4,
      services: [{ name: 'Saç Kesimi', revenue: 6000, count: 25 }, { name: 'Sakal', revenue: 2000, count: 5 }],
    },
    { staffId: AYSE, name: 'Ayşe Yılmaz', revenue: 4500, count: 12, color: null },
  ],
  commissionRules: RULES,
};

describe('staffPayType', () => {
  it('reads the staff-specific percentage rule', () => {
    expect(staffPayType(RULES, ALI)).toBe('Komisyon (%15)');
  });

  it('falls back to fixed salary when no rule targets the staff', () => {
    expect(staffPayType(RULES, AYSE)).toBe('Ücret');
  });

  it('treats a business-wide rule (staffId null) as commission for everyone', () => {
    const rules: PayTypeRule[] = [
      { staffId: null, serviceId: null, rateType: 'FIXED_AMOUNT', rateValue: 5000, isActive: true },
    ];
    // 5000 kurus = 50,00 TL — kurus/TL donusumu burada sabitlenir.
    expect(staffPayType(rules, AYSE)).toBe('Komisyon (50,00 TL)');
  });

  it('ignores inactive rules', () => {
    const rules: PayTypeRule[] = [
      { staffId: AYSE, serviceId: null, rateType: 'PERCENTAGE', rateValue: 20, isActive: false },
    ];
    expect(staffPayType(rules, AYSE)).toBe('Ücret');
  });

  it('prefers the unconditional SERVICE rule and flags tiered/threshold rules', () => {
    const rules: PayTypeRule[] = [
      { staffId: ALI, serviceId: null, rateType: 'PERCENTAGE', rateValue: 25, isActive: true, basis: 'SERVICE', thresholdAmount: 100_000 },
      { staffId: ALI, serviceId: null, rateType: 'PERCENTAGE', rateValue: 15, isActive: true, basis: 'SERVICE', thresholdAmount: null },
      { staffId: ALI, serviceId: null, rateType: 'PERCENTAGE', rateValue: 10, isActive: true, basis: 'PRODUCT', thresholdAmount: null },
    ];
    expect(staffPayType(rules, ALI)).toBe('Komisyon (%15, ciro eşiğine göre değişir)');
  });

  it('labels a product-only rule so it is not read as service commission', () => {
    const rules: PayTypeRule[] = [
      { staffId: null, serviceId: null, rateType: 'PERCENTAGE', rateValue: 10, isActive: true, basis: 'PRODUCT', thresholdAmount: null },
    ];
    expect(staffPayType(rules, ALI)).toBe('Komisyon (%10, ürün/paket primi)');
  });
});

describe('staffFillColor', () => {
  it('uses the staff color when present', () => {
    expect(staffFillColor(ALI, '#10b981')).toBe('10B981');
  });

  it('is stable for the same id when no color exists', () => {
    expect(staffFillColor(AYSE, null)).toBe(staffFillColor(AYSE, null));
    expect(staffFillColor(AYSE, null)).toMatch(/^[0-9A-F]{6}$/);
  });
});

describe('report workbook', () => {
  async function load() {
    const buffer = await buildReportWorkbook(INPUT);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    return wb;
  }

  it('has the summary and staff sheets', async () => {
    const wb = await load();
    expect(wb.worksheets.map((w) => w.name)).toEqual([SHEET_SUMMARY, SHEET_STAFF]);
  });

  it('writes the pay type column and colors staff rows', async () => {
    const wb = await load();
    const sheet = wb.getWorksheet(SHEET_STAFF)!;
    expect(sheet.getRow(1).getCell(2).value).toBe('Çalışma tipi');

    const ali = sheet.getRow(2);
    expect(ali.getCell(1).value).toBe('Ali Veli');
    expect(ali.getCell(2).value).toBe('Komisyon (%15)');
    expect(ali.getCell(4).value).toBe(8000);
    expect(ali.getCell(4).numFmt).toBe(TL_FORMAT);
    const fill = ali.getCell(1).fill as ExcelJS.FillPattern;
    expect(fill.fgColor?.argb).toBe('FF10B981');

    // Hizmet kirilimi personelin hemen altinda.
    expect(sheet.getRow(3).getCell(1).value).toBe('    Saç Kesimi');
    expect(sheet.getRow(3).getCell(4).value).toBe(6000);
    expect(sheet.getRow(4).getCell(1).value).toBe('    Sakal');

    const ayse = sheet.getRow(5);
    expect(ayse.getCell(1).value).toBe('Ayşe Yılmaz');
    expect(ayse.getCell(2).value).toBe('Ücret');
  });

  it('keeps money cells numeric in the summary sheet', async () => {
    const wb = await load();
    const sheet = wb.getWorksheet(SHEET_SUMMARY)!;
    const total = sheet.getRow(6);
    expect(total.getCell(1).value).toBe('Toplam gelir');
    expect(total.getCell(2).value).toBe(12500);
    expect(total.getCell(2).numFmt).toBe(TL_FORMAT);
  });
});
