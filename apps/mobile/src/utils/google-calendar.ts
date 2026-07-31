/**
 * Google Takvim Export Utility
 * expo-calendar kullanarak cihazın yerel takvimine randevu ekler.
 * Google Calendar, cihaza bağlıysa otomatik olarak sync eder.
 */
import * as Calendar from 'expo-calendar';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { PanelAppointment } from '@/types/business-panel';
import { appointmentDurationMinutes, appointmentServiceNames } from '@/utils/appointment-display';

const CALENDAR_NAME = 'Randvy';
const CALENDAR_COLOR = '#0c8a5c';
const DEFAULT_CALENDAR_KEY = 'randvy_default_calendar_id';
const SYSTEM_CALENDAR_PATTERN = /birthday|doğum|holiday|tatil|contact|kişi|task|görev|reminder|hatırlat/i;

export interface WritableCalendar {
  id: string;
  title: string;
  source: string; // hesap/kaynak adı (ör. Google hesabı, iCloud)
  color?: string;
}

/**
 * Cihazdaki YAZILABİLİR takvimleri döndürür (Google hesabı, iCloud/Apple, yerel...).
 * Kullanıcı hangi takvime ekleyeceğini seçebilsin diye. İzin daha önce alınmış olmalı.
 */
export async function getWritableCalendars(): Promise<WritableCalendar[]> {
  const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const candidates = all.filter((calendar) =>
    calendar.allowsModifications && !SYSTEM_CALENDAR_PATTERN.test(calendar.title),
  );
  const grouped = new Map<string, typeof candidates[number]>();
  for (const calendar of candidates) {
    const source = calendar.ownerAccount ?? calendar.source?.name ?? (Platform.OS === 'ios' ? 'Apple' : 'Android');
    const sourceType = String(calendar.source?.type ?? '').toLowerCase();
    const provider = /icloud|caldav/.test(`${source} ${sourceType}`)
      ? 'Apple/iCloud'
      : /google|gmail/.test(`${source} ${sourceType}`)
        ? 'Google Takvim'
        : 'Cihaz Takvimi';
    const key = `${provider}:${source}`.toLocaleLowerCase('tr-TR');
    const current = grouped.get(key);
    const score = Number(calendar.isPrimary) * 4 + Number(calendar.title === source) * 2 + Number(/calendar|takvim/i.test(calendar.title));
    const currentScore = current
      ? Number(current.isPrimary) * 4 + Number(current.title === source) * 2 + Number(/calendar|takvim/i.test(current.title))
      : -1;
    if (!current || score > currentScore) grouped.set(key, calendar);
  }
  return Array.from(grouped.values()).map((calendar) => {
    const source = calendar.ownerAccount ?? calendar.source?.name ?? (Platform.OS === 'ios' ? 'Apple' : 'Android');
    const sourceType = String(calendar.source?.type ?? '').toLowerCase();
    const title = /icloud|caldav/.test(`${source} ${sourceType}`)
      ? 'Apple/iCloud Takvim'
      : /google|gmail/.test(`${source} ${sourceType}`)
        ? 'Google Takvim'
        : calendar.title;
    return { id: calendar.id, title, source, color: calendar.color };
  });
}

export async function getSavedCalendar(calendars: WritableCalendar[]): Promise<WritableCalendar | null> {
  const savedId = await SecureStore.getItemAsync(DEFAULT_CALENDAR_KEY);
  if (!savedId) return null;
  const calendar = calendars.find((item) => item.id === savedId) ?? null;
  if (!calendar) await SecureStore.deleteItemAsync(DEFAULT_CALENDAR_KEY);
  return calendar;
}

export async function saveDefaultCalendar(calendarId: string): Promise<void> {
  await SecureStore.setItemAsync(DEFAULT_CALENDAR_KEY, calendarId);
}

export async function clearDefaultCalendar(): Promise<void> {
  await SecureStore.deleteItemAsync(DEFAULT_CALENDAR_KEY);
}

// ── Otomatik senkron ────────────────────────────────────────────────────────
const AUTO_SYNC_KEY = 'randvy_calendar_auto_sync';

export async function isAutoSyncEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(AUTO_SYNC_KEY)) === '1';
}

export async function setAutoSyncEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(AUTO_SYNC_KEY, '1');
  else await SecureStore.deleteItemAsync(AUTO_SYNC_KEY);
}

/**
 * Sessiz otomatik senkron: otomatik senkron KAPALI, izin verilmemiş ya da
 * varsayılan takvim seçilmemişse hiçbir şey yapmaz (prompt/alert açmaz).
 * exportAppointmentsToCalendar idempotent olduğundan var olan randevuları
 * tekrar eklemez — yalnızca yeni randevular hedef takvime eklenir.
 */
export async function autoSyncAppointments(
  appointments: PanelAppointment[],
  businessName: string,
): Promise<ExportResult | null> {
  if (appointments.length === 0) return null;
  if (!(await isAutoSyncEnabled())) return null;

  // İzin durumunu prompt AÇMADAN oku — arka planda kullanıcıyı rahatsız etmeyiz.
  const { status } = await Calendar.getCalendarPermissionsAsync();
  if (status !== 'granted') return null;

  const calendars = await getWritableCalendars();
  const saved = await getSavedCalendar(calendars);
  if (!saved) return null;

  return exportAppointmentsToCalendar(appointments, businessName, saved.id);
}

/** Cihazda "Randvy" adlı takvimi bul veya oluştur. */
export async function getOrCreateAppointlyCalendar(): Promise<string> {
  const allCalendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);

  // Zaten var mı?
  const existing = allCalendars.find(
    (c) => c.title === CALENDAR_NAME && c.allowsModifications,
  );
  if (existing) return existing.id;

  // iOS'ta kaynak takvimi bul (local veya iCloud)
  if (Platform.OS === 'ios') {
    const sources = await Calendar.getSourcesAsync();
    // Önce iCloud'u dene, yoksa local
    const iCloud = sources.find((s) => s.type === Calendar.SourceType.CALDAV);
    const local  = sources.find((s) => s.type === Calendar.SourceType.LOCAL);
    const source = iCloud ?? local;

    if (!source) throw new Error('Takvim kaynağı bulunamadı');

    return Calendar.createCalendarAsync({
      title: CALENDAR_NAME,
      color: CALENDAR_COLOR,
      entityType: Calendar.EntityTypes.EVENT,
      sourceId: source.id,
      source,
      name: CALENDAR_NAME,
      accessLevel: Calendar.CalendarAccessLevel.OWNER,
    });
  }

  // Android
  return Calendar.createCalendarAsync({
    title: CALENDAR_NAME,
    color: CALENDAR_COLOR,
    entityType: Calendar.EntityTypes.EVENT,
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
    ownerAccount: 'Randvy',
    name: CALENDAR_NAME,
  });
}

/** İzin iste. false dönerse kullanıcı reddetti. */
export async function requestCalendarPermission(): Promise<boolean> {
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  return status === 'granted';
}

export interface ExportResult {
  exported: number;
  skipped: number;
}

/**
 * Randevuları seçilen cihaz takvimine aktar.
 * @param calendarId Hedef takvim id'si (kullanıcının seçtiği Google/Apple/... takvimi).
 *                   Verilmezse "Randvy" adlı özel takvim kullanılır (geriye dönük uyumluluk).
 */
export async function exportAppointmentsToCalendar(
  appointments: PanelAppointment[],
  businessName: string,
  calendarId?: string,
): Promise<ExportResult> {
  const targetCalendarId = calendarId ?? (await getOrCreateAppointlyCalendar());

  // Mevcut olayları al (aynı randevuyu tekrar eklememek için)
  // Tüm tarihleri kapsa
  const sortedAppts = [...appointments].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );
  const rangeStart = sortedAppts.length ? new Date(sortedAppts[0].startTime) : new Date();
  const rangeEnd   = sortedAppts.length
    ? new Date(sortedAppts[sortedAppts.length - 1].endTime)
    : new Date();

  const existingEvents = await Calendar.getEventsAsync([targetCalendarId], rangeStart, rangeEnd);
  // Var olan event notlarındaki appointmentId'lerini topla
  const existingIds = new Set(
    existingEvents
      .map((e) => e.notes?.match(/apptId:([a-z0-9-]+)/i)?.[1])
      .filter(Boolean),
  );

  let exported = 0;
  let skipped = 0;

  for (const appt of appointments) {
    // İptal edilmişleri atla
    if (appt.status.startsWith('CANCELLED')) { skipped++; continue; }
    // Zaten eklenmiş mi?
    if (existingIds.has(appt.id)) { skipped++; continue; }

    const customerName = appt.customer
      ? `${appt.customer.firstName} ${appt.customer.lastName}`.trim()
      : appt.walkInName
        ? appt.walkInName
        : 'Kapıdan Müşteri';

    const staffName = `${appt.staff.firstName} ${appt.staff.lastName}`;

    const serviceNames = appointmentServiceNames(appt);
    const totalDuration = appointmentDurationMinutes(appt);
    const title = `${customerName} – ${serviceNames}`;
    const notes = [
      `İşletme: ${businessName}`,
      `Personel: ${staffName}`,
      `Hizmetler: ${serviceNames} (${totalDuration} dk)`,
      `Ücret: ₺${appt.totalPrice}`,
      `apptId:${appt.id}`,  // tekrar ekleme kontrolü için
    ].join('\n');

    await Calendar.createEventAsync(targetCalendarId, {
      title,
      startDate: new Date(appt.startTime),
      endDate: new Date(appt.endTime),
      notes,
      location: businessName,
      alarms: [{ relativeOffset: -30 }], // 30 dk önce hatırlat
    });

    exported++;
  }

  return { exported, skipped };
}
