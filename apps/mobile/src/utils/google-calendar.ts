/**
 * Google Takvim Export Utility
 * expo-calendar kullanarak cihazın yerel takvimine randevu ekler.
 * Google Calendar, cihaza bağlıysa otomatik olarak sync eder.
 */
import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';
import type { PanelAppointment } from '@/types/business-panel';

const CALENDAR_NAME = 'Randvy';
const CALENDAR_COLOR = '#0c8a5c';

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
  return all
    .filter((c) => c.allowsModifications)
    .map((c) => ({
      id: c.id,
      title: c.title,
      source: c.source?.name ?? (Platform.OS === 'ios' ? 'iOS' : 'Android'),
      color: c.color,
    }));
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

    const title = `${customerName} – ${appt.service.name}`;
    const notes = [
      `İşletme: ${businessName}`,
      `Personel: ${staffName}`,
      `Hizmet: ${appt.service.name} (${appt.service.durationMinutes} dk)`,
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
