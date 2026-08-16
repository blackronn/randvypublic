/**
 * Rapor ekranlarinda ortak kullanilan tarih araligi kisayollari.
 * Tarihler YYYY-MM-DD; API tarafi Istanbul gun basi/sonu olarak yorumluyor.
 */
export type DatePresetKey = 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth';

export const DATE_PRESETS: Array<{ key: DatePresetKey; label: string }> = [
  { key: 'today', label: 'Bugün' },
  { key: 'yesterday', label: 'Dün' },
  { key: 'last7', label: 'Son 7 gün' },
  { key: 'last30', label: 'Son 30 gün' },
  { key: 'thisMonth', label: 'Bu ay' },
  { key: 'lastMonth', label: 'Geçen ay' },
];

export function iso(date: Date): string {
  // Yerel gun kaymasin diye ogle vaktinden formatliyoruz.
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  return local.toISOString().slice(0, 10);
}

/**
 * "YYYY-MM-DD" -> Date. Saat ogleye sabitlenir; boylece tarih secicide ileri
 * geri gidilirken saat dilimi kaymasi gun atlatmaz.
 */
export function fromIso(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function presetRange(key: DatePresetKey): { from: string; to: string } {
  const now = new Date();

  switch (key) {
    case 'today':
      return { from: iso(now), to: iso(now) };
    case 'yesterday': {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      return { from: iso(d), to: iso(d) };
    }
    case 'last7': {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { from: iso(d), to: iso(now) };
    }
    case 'last30': {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      return { from: iso(d), to: iso(now) };
    }
    case 'lastMonth': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: iso(start), to: iso(end) };
    }
    case 'thisMonth':
    default:
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
  }
}
