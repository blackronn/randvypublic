import { describe, expect, it } from 'vitest';
import { buildReportCsv, csvCell, reportFileName } from './report-export.js';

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
  byService: [{ name: 'Saç Kesimi; Sakal', revenue: 4000, count: 20 }],
  byStaff: [{ name: 'Ali Veli', revenue: 8000, count: 30 }],
};

describe('report csv cells', () => {
  it('keeps plain text as-is', () => {
    expect(csvCell('Saç Kesimi')).toBe('Saç Kesimi');
  });

  it('quotes values containing the separator so they stay in one cell', () => {
    expect(csvCell('Saç Kesimi; Sakal')).toBe('"Saç Kesimi; Sakal"');
  });

  it('escapes embedded quotes by doubling them', () => {
    expect(csvCell('12" ekran')).toBe('"12"" ekran"');
  });

  it('writes decimals with a comma for Turkish Excel', () => {
    expect(csvCell(297.62)).toBe('297,62');
  });

  it('leaves integers without a decimal part', () => {
    expect(csvCell(12500)).toBe('12500');
  });

  it('renders null and undefined as empty cells', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });
});

describe('report csv document', () => {
  const csv = buildReportCsv(INPUT);

  it('starts with a BOM so Excel detects UTF-8', () => {
    expect(csv.startsWith('﻿')).toBe(true);
  });

  it('uses CRLF line endings', () => {
    expect(csv).toContain('\r\n');
  });

  it('carries every section', () => {
    for (const section of ['ÖZET', 'GÜNLÜK GELİR', 'HİZMETE GÖRE', 'PERSONELE GÖRE']) {
      expect(csv).toContain(section);
    }
  });

  it('protects a service name that contains the separator', () => {
    expect(csv).toContain('"Saç Kesimi; Sakal"');
  });
});

describe('report file name', () => {
  it('transliterates Turkish characters and spaces', () => {
    expect(reportFileName('Hatay Erkek Kuaförü', '2026-08-01', '2026-08-31'))
      .toBe('hatay-erkek-kuaforu-gelir-raporu-2026-08-01_2026-08-31.csv');
  });

  it('falls back when the name has no usable characters', () => {
    expect(reportFileName('!!!', '2026-08-01', '2026-08-31'))
      .toBe('isletme-gelir-raporu-2026-08-01_2026-08-31.csv');
  });
});
