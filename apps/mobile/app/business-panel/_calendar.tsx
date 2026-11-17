import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
// Sheet icinde React Native'in TouchableOpacity'si ilk dokunusu yutuyor;
// gorhom'un kendi sarmalayicisi gesture handler agacina bagli oldugu icin gerekli.
import { TouchableOpacity as SheetTouchableOpacity } from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  isToday,
  startOfMonth,
} from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERM } from '@/constants/permissions';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/services/api';
import { Badge, Button, LoadingSpinner } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import {
  exportAppointmentsToCalendar,
  getSavedCalendar,
  getWritableCalendars,
  requestCalendarPermission,
  saveDefaultCalendar,
  autoSyncAppointments,
  isAutoSyncEnabled,
  setAutoSyncEnabled,
  type WritableCalendar,
} from '@/utils/google-calendar';
import { getSecureItem, setSecureItem } from '@/utils/secure-storage';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { getApiError } from '@/utils/api-error';
import { istanbulMinutesOfDay, istanbulTime } from '@/utils/date';
import type { PanelAppointment, PanelService, PanelStaff } from '@/types/business-panel';
import {
  appointmentDisplayName,
  appointmentDurationMinutes,
  appointmentServiceNames,
  appointmentServiceSummary,
} from '@/utils/appointment-display';

// ─── Grid Constants & View Types ───────────────────────────────────────────────
const START_HOUR = 7;
const END_HOUR = 22;
const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60; // 900 min

export type CalendarInterval = 15 | 30 | 45 | 60;
export type CalendarGridSize = 'compact' | 'normal' | 'spacious';

export const GRID_SCALE_MAP: Record<CalendarGridSize, number> = {
  compact: 1.2,
  normal: 1.6,
  spacious: 2.1,
};

const CALENDAR_SETTINGS_KEY = 'randvy_calendar_view_settings';

/** Sunucu dogrulayicisi (createManualAppointmentValidator) ile ayni tavan. */
const MAX_MANUAL_SERVICES = 5;
const TIME_GUTTER_W = 56;
const STAFF_HEADER_H = 76;
const COLUMN_W = 130;
const DAY_CELL_TOTAL_W = 50;

const STAFF_PALETTE = [
  '#6C47FF', '#10b981', '#f59e0b', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
  '#8b5cf6', '#06b6d4',
];

// ─── Helpers ───────────────────────────────────────────────────────────────────
function minutesToY(relMin: number, pxPerMin: number = 1.6): number {
  return Math.max(0, relMin * pxPerMin);
}

function apptTopY(startTime: string, pxPerMin: number = 1.6): number {
  // Istanbul dakikasi: grid Turkiye duvar saatiyle cizilir. Cihaz dilimi
  // kullanilsaydi UTC+2 telefonda tum kartlar 1 saat yukari kayardi.
  return minutesToY(istanbulMinutesOfDay(startTime) - START_HOUR * 60, pxPerMin);
}

function apptHeight(startTime: string, endTime: string, pxPerMin: number = 1.6): number {
  const dur = (new Date(endTime).getTime() - new Date(startTime).getTime()) / 60000;
  return Math.max(dur * pxPerMin, 24);
}

function nowRelativeY(pxPerMin: number = 1.6): number {
  return minutesToY(istanbulMinutesOfDay(new Date()) - START_HOUR * 60, pxPerMin);
}

function timeToPickerDate(time: string): Date {
  const [hRaw, mRaw] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(Number.isFinite(hRaw) ? hRaw : 9, Number.isFinite(mRaw) ? mRaw : 0, 0, 0);
  return d;
}

function dateToTimeValue(date: Date): string {
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}

function statusVariant(status: PanelAppointment['status']): 'warning' | 'success' | 'neutral' | 'error' {
  if (status === 'PENDING') return 'warning';
  if (status === 'CONFIRMED') return 'success';
  if (status.startsWith('CANCELLED')) return 'error';
  return 'neutral';
}

function statusLabel(status: PanelAppointment['status']): string {
  switch (status) {
    case 'PENDING': return 'Bekliyor';
    case 'CONFIRMED': return 'Onaylı';
    case 'COMPLETED': return 'Tamamlandı';
    case 'NO_SHOW': return 'Katılmadı';
    case 'CANCELLED_BY_CUSTOMER': return 'İptal (Müşteri)';
    case 'CANCELLED_BY_BUSINESS': return 'İptal (İşletme)';
    default: return status;
  }
}

function staffInitials(s: PanelStaff): string {
  return `${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`.toUpperCase();
}

// ─── Per-column overlap layout ─────────────────────────────────────────────────
interface PositionedAppt {
  appt: PanelAppointment;
  leftPct: number;
  widthPct: number;
}

function positionAppointments(appointments: PanelAppointment[]): PositionedAppt[] {
  if (appointments.length === 0) return [];
  const sorted = [...appointments].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );
  const colEnds: Date[] = [];
  const apptCols: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = new Date(sorted[i].startTime);
    const end = new Date(sorted[i].endTime);
    let col = colEnds.findIndex((e) => e <= start);
    if (col === -1) { col = colEnds.length; colEnds.push(end); }
    else { colEnds[col] = end; }
    apptCols[i] = col;
  }
  return sorted.map((appt, i) => {
    const start = new Date(appt.startTime);
    const end = new Date(appt.endTime);
    let maxCol = 0;
    sorted.forEach((other, j) => {
      const oStart = new Date(other.startTime);
      const oEnd = new Date(other.endTime);
      if (oStart < end && oEnd > start) maxCol = Math.max(maxCol, apptCols[j]);
    });
    const colCount = maxCol + 1;
    return { appt, leftPct: apptCols[i] / colCount, widthPct: 1 / colCount };
  });
}

// ─── Appointment Card ──────────────────────────────────────────────────────────
const CANCELLED_STATUSES = ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS'];

function AppointmentCard({
  positioned,
  staffColor,
  onPress,
  colWidth,
  pxPerMin = 1.6,
}: {
  positioned: PositionedAppt;
  staffColor: string;
  onPress: (appt: PanelAppointment) => void;
  colWidth: number;
  pxPerMin?: number;
}) {
  const { appt, leftPct, widthPct } = positioned;
  const top = apptTopY(appt.startTime, pxPerMin);
  const height = apptHeight(appt.startTime, appt.endTime, pxPerMin);
  const name = appointmentDisplayName(appt);
  const startStr = istanbulTime(appt.startTime);
  const endStr = istanbulTime(appt.endTime);
  const showService = height >= 32;
  const showTime = height >= 46;
  const isCancelled = CANCELLED_STATUSES.includes(appt.status);
  const isCompleted = appt.status === 'COMPLETED' || appt.status === 'CHECKED_OUT';
  const isNoShow = appt.status === 'NO_SHOW';
  const cancelledBy = appt.status === 'CANCELLED_BY_CUSTOMER' ? 'Müşteri iptal' : 'İşletme iptal';
  // Notun kendisi karta sigmaz; karta yalnizca "not var" isareti konur,
  // metin detay sheet'inde okunur.
  const hasNote = !!appt.notes?.trim();

  const leftPx = colWidth * leftPct + 4;
  const widthPx = colWidth * widthPct - 8;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => !isCancelled && onPress(appt)}
      style={[
        styles.apptCard,
        {
          top,
          height,
          left: leftPx,
          width: widthPx,
          backgroundColor: isCancelled
            ? colors.border + '30'
            : isCompleted
              ? '#10b98115' // hafif yeşil zemin
              : isNoShow
                ? '#fee2e2' // hafif kırmızı zemin
                : staffColor + '20',
          borderLeftColor: isCancelled
            ? colors.border
            : isCompleted
              ? '#10b981'
              : isNoShow
                ? '#dc2626'
                : staffColor,
          opacity: isCancelled ? 0.5 : isCompleted ? 0.85 : 1,
          zIndex: isCancelled || isCompleted ? 0 : 1,
        },
      ]}
    >
      {isCancelled && (
        <Text style={styles.apptCardCancelled} numberOfLines={1}>✕ {cancelledBy}</Text>
      )}

      {/* Tamamlandı işareti — sağ üst köşede yeşil tik */}
      {isCompleted && (
        <View style={styles.apptCardCompletedBadge}>
          <Feather name="check" size={9} color={colors.white} />
        </View>
      )}

      {/* No-show — sağ üst kırmızı X */}
      {isNoShow && (
        <View style={[styles.apptCardCompletedBadge, { backgroundColor: '#dc2626' }]}>
          <Feather name="x" size={9} color={colors.white} />
        </View>
      )}

      {/* Not işareti — durum rozeti varsa onun soluna kayar, üst üste binmesin */}
      {hasNote && !isCancelled && (
        <View
          style={[
            styles.apptCardNoteBadge,
            (isCompleted || isNoShow) && { right: 20 },
          ]}
        >
          <Feather name="message-square" size={8} color={colors.white} />
        </View>
      )}

      <Text
        style={[
          styles.apptCardName,
          {
            color: isCancelled
              ? colors.textTertiary
              : isCompleted
                ? '#065f46'
                : isNoShow
                  ? '#991b1b'
                  : staffColor,
            textDecorationLine: isCompleted ? 'line-through' : 'none',
          },
        ]}
        numberOfLines={1}
      >
        {name}
      </Text>
      {showService && !isCancelled && (
        <Text style={styles.apptCardService} numberOfLines={1}>
          {appointmentServiceNames(appt, ' + ')}
        </Text>
      )}
      {showTime && !isCancelled && (
        <Text style={styles.apptCardTime}>
          {startStr}–{endStr}
        </Text>
      )}
    </TouchableOpacity>
  );
}

// ─── Main Screen ───────────────────────────────────────────────────────────────
export default function BusinessCalendarScreen({
  focusAt,
  focusNonce,
  createNonce,
}: {
  /** Odaklanilacak randevunun ISO zamani (Bugun ekranindaki "Siradaki" karti). */
  focusAt?: string;
  /** Ayni randevuya tekrar basildiginda da odaklansin diye her dokunusta degisir. */
  focusNonce?: string;
  /**
   * Bugun ekranindaki "+ Yeni" dugmesi bos randevu formunu burada aciyor.
   * Form bu ekranin icinde yasiyor (openManualSheet); her dokunusta degisen
   * nonce sayesinde ikinci kez basildiginda da acilir.
   */
  createNonce?: string;
} = {}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { businessId, business, staffId, isOwner } = useOwnedBusiness();
  const currentUserId = useAuthStore((s) => s.user?.id);
  // Randevu ACMA ayri bir yetki: takvimi gorebilen herkes randevu yazamaz.
  const perm = useMyPermissions();
  const canViewAll = isOwner || perm.has(PERM.APPOINTMENTS_VIEW_ALL);
  const canCreateAppointment = perm.has(PERM.APPOINTMENTS_CREATE_OWN);
  const canCreateForOthers = isOwner || perm.has(PERM.APPOINTMENTS_CREATE_ALL);
  // Randevuyu BASKA personele aktarmak ayri bir anahtar: erteleme yetkisi olan
  // herkes ciroyu bir baskasinin uzerine tasiyamamali (sunucudaki kuralin
  // aynisi, bkz. appointments.service.ts reschedule).
  const canTransfer = perm.has(PERM.APPOINTMENTS_TRANSFER);
  // Dolu saate zorla randevu yazmak da ayri bir anahtar. Sunucu zaten
  // istiyordu; arayuzde YALNIZCA 409 sonrasi cikan onayin arkasinda gizliydi,
  // yani ozellik "hata" gibi gorunuyordu. Artik acikca secilebiliyor.
  const canOverlap = perm.has(PERM.APPOINTMENTS_OVERLAP);
  const insets = useSafeAreaInsets();

  const manualSheetRef = useRef<GorhomBottomSheet>(null);
  const detailSheetRef = useRef<GorhomBottomSheet>(null);
  const rescheduleSheetRef = useRef<GorhomBottomSheet>(null);
  const calendarSheetRef = useRef<GorhomBottomSheet>(null);
  const vScrollRef = useRef<ScrollView>(null);
  const dayStripRef = useRef<ScrollView>(null);

  // Takvime ekle: hangi cihaz takvimine (Google/Apple/...) ekleneceği seçilir
  const [calendarChoices, setCalendarChoices] = useState<WritableCalendar[]>([]);
  const [pendingAppts, setPendingAppts] = useState<PanelAppointment[]>([]);

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [staffFilter, setStaffFilter] = useState<string | 'ALL'>('ALL');

  useEffect(() => {
    if (!canViewAll && staffId) {
      setStaffFilter(staffId);
    }
  }, [canViewAll, staffId]);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [autoSyncOn, setAutoSyncOn] = useState(false);
  const [selectedAppt, setSelectedAppt] = useState<PanelAppointment | null>(null);

  // ── Grid & View Settings ───────────────────────────────────────────────────
  const [slotInterval, setSlotInterval] = useState<CalendarInterval>(30);
  const [gridSize, setGridSize] = useState<CalendarGridSize>('normal');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [tempInterval, setTempInterval] = useState<CalendarInterval>(30);
  const [tempGridSize, setTempGridSize] = useState<CalendarGridSize>('normal');

  useEffect(() => {
    void getSecureItem(CALENDAR_SETTINGS_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (parsed.slotInterval && [15, 30, 45, 60].includes(parsed.slotInterval)) {
          setSlotInterval(parsed.slotInterval);
        }
        if (parsed.gridSize && ['compact', 'normal', 'spacious'].includes(parsed.gridSize)) {
          setGridSize(parsed.gridSize);
        }
      } catch {
        /* yoksay */
      }
    });
  }, []);

  const pxPerMin = GRID_SCALE_MAP[gridSize] ?? 1.6;
  const totalHeight = TOTAL_MINUTES * pxPerMin;

  const openSettingsModal = useCallback(() => {
    setTempInterval(slotInterval);
    setTempGridSize(gridSize);
    setSettingsModalOpen(true);
  }, [slotInterval, gridSize]);

  const handleSaveSettings = useCallback(async () => {
    setSlotInterval(tempInterval);
    setGridSize(tempGridSize);
    setSettingsModalOpen(false);
    try {
      await setSecureItem(
        CALENDAR_SETTINGS_KEY,
        JSON.stringify({ slotInterval: tempInterval, gridSize: tempGridSize }),
      );
      Toast.show({ type: 'success', text1: 'Takvim ayarları kaydedildi' });
    } catch {
      /* yoksay */
    }
  }, [tempInterval, tempGridSize]);

  // ── Now indicator ──────────────────────────────────────────────────────────
  const [nowY, setNowY] = useState(() => nowRelativeY(pxPerMin));
  useEffect(() => {
    const tick = () => setNowY(nowRelativeY(pxPerMin));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [pxPerMin]);

  // ── Auto-scroll to now ─────────────────────────────────────────────────────
  const scrollToNow = useCallback(() => {
    const y = nowRelativeY(pxPerMin) + STAFF_HEADER_H;
    vScrollRef.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
  }, [pxPerMin]);

  /** Belirli bir saate kaydirir (randevuya odaklanmak icin). */
  const scrollToTime = useCallback((target: Date) => {
    const relMin = istanbulMinutesOfDay(target) - START_HOUR * 60;
    const y = minutesToY(relMin, pxPerMin) + STAFF_HEADER_H;
    vScrollRef.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
  }, [pxPerMin]);

  // Randevuya odaklanma istegi varken "simdi"ye kaydirma devreye girmemeli;
  // ikisi ayni anda calisirsa saat cizgisi randevunun onune geciyor.
  const focusPendingRef = useRef(false);

  useEffect(() => {
    if (!isToday(selectedDate)) return;
    if (focusPendingRef.current) return;
    const t = setTimeout(scrollToNow, 500);
    return () => clearTimeout(t);
  }, [selectedDate, scrollToNow]);

  /**
   * Bugun ekranindaki "Siradaki" kartindan gelinince o randevunun gunune gecip
   * saatine kaydirir. `focusNonce` her dokunusta degistigi icin ayni randevuya
   * tekrar basildiginda da calisir.
   */
  useEffect(() => {
    if (!focusAt) return;
    const target = new Date(focusAt);
    if (Number.isNaN(target.getTime())) return;

    focusPendingRef.current = true;
    setSelectedDate(target);
    const stripTimer = setTimeout(() => scrollDayStripToDate(target, true), 80);
    const scrollTimer = setTimeout(() => {
      scrollToTime(target);
      focusPendingRef.current = false;
    }, 400);

    return () => {
      clearTimeout(stripTimer);
      clearTimeout(scrollTimer);
    };
    // scrollDayStripToDate asagida tanimlaniyor; bagimliliga alinirsa dongu olur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusAt, focusNonce, scrollToTime]);

  // ── Manual form state ──────────────────────────────────────────────────────
  const [manualStaffId, setManualStaffId] = useState('');
  /**
   * Secilen hizmetler, secim SIRASINDA. Ilki birincil hizmet olur (sunucu
   * serviceId olarak onu bekliyor), digerleri serviceIds ile gonderilir.
   */
  const [manualServiceIds, setManualServiceIds] = useState<string[]>([]);
  /** Hizmet secimi ayri bir modalda: sheet icindeki liste yanlislikla kayiyordu. */
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [manualTime, setManualTime] = useState('09:00');
  const [manualWalkInName, setManualWalkInName] = useState('');
  const [manualCustomerId, setManualCustomerId] = useState<string | null>(null);
  const [manualCustomerLabel, setManualCustomerLabel] = useState('');
  const [showManualTimePicker, setShowManualTimePicker] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [saving, setSaving] = useState(false);

  // ── Erteleme form state ────────────────────────────────────────────────────
  const [rescheduleAppt, setRescheduleAppt] = useState<PanelAppointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(new Date());
  const [rescheduleTime, setRescheduleTime] = useState('09:00');
  /**
   * "Cakismaya izin ver" anahtari. Acikken istek dogrudan allowOverlap ile
   * gider; kapaliyken sunucu 409 doner ve eski onay akisi calisir.
   * Sheet her acilista sifirlanir: bir kez izin verilmis olmasi sonraki
   * randevunun da sessizce ustune yazmasini saglamamali.
   */
  const [manualAllowOverlap, setManualAllowOverlap] = useState(false);
  const [rescheduleStaffId, setRescheduleStaffId] = useState('');
  /**
   * Ayni sheet iki isi goruyor.
   *  - 'reschedule': saat degisir, personel istege bagli.
   *  - 'transfer'  : saat AYNEN kalir, yalnizca personel degisir.
   * Aktarma ayri bir eylem olarak gorunmezse kimse onu "Ertele"nin icinde
   * aramiyor — yetki listesinde duran ozellik arayuzde yok saniliyordu.
   */
  const [rescheduleMode, setRescheduleMode] = useState<'reschedule' | 'transfer'>('reschedule');
  const [showRescheduleDatePicker, setShowRescheduleDatePicker] = useState(false);
  const [showRescheduleTimePicker, setShowRescheduleTimePicker] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const reschedulePickerOpen = showRescheduleDatePicker || showRescheduleTimePicker;

  // ── Date helpers ───────────────────────────────────────────────────────────
  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const dateStr = format(selectedDate, 'yyyy-MM-dd');
  const monthLabel = format(selectedDate, 'MMMM yyyy', { locale: tr });

  const scrollDayStripToDate = useCallback((targetDate: Date, animated = true) => {
    const targetMonthStart = startOfMonth(targetDate);
    const index = Math.max(0, Number(format(targetDate, 'd')) - 1);
    const sameMonthAsSelected = format(targetMonthStart, 'yyyy-MM') === format(monthStart, 'yyyy-MM');
    if (!sameMonthAsSelected) return;

    const x = index * DAY_CELL_TOTAL_W;
    dayStripRef.current?.scrollTo({ x, animated });
  }, [monthStart]);

  useEffect(() => {
    const today = new Date();
    if (!isSameDay(selectedDate, today)) return;
    const t = setTimeout(() => scrollDayStripToDate(today, false), 150);
    return () => clearTimeout(t);
  }, [scrollDayStripToDate, selectedDate]);

  // ── API ────────────────────────────────────────────────────────────────────
  const { data: appointments, isLoading, refetch } = useApiQuery<{ items: PanelAppointment[] }>(
    ['business-calendar', businessId, dateStr],
    `/api/businesses/${businessId}/appointments?date=${dateStr}&limit=200`,
    { enabled: !!businessId },
  );

  const { data: staffList } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  // PUBLIC uç: aktif hizmetler (auth gerektirmez). `/services/manage` owner-only olduğu için
  // STAFF'a 403 dönüyor ve hizmet listesi boş kalıyordu → personel randevu ekleyemiyordu.
  const { data: serviceList } = useApiQuery<PanelService[]>(
    ['business-services-active', businessId],
    `/api/businesses/${businessId}/services`,
    { enabled: !!businessId },
  );

  // İzinler (gün bazlı) — bu güne denk gelen izinli personeli takvimde işaretle.
  // Uç owner/admin'e açık; staff'ta 403 dönerse sessizce boş kalır (overlay gösterilmez).
  const { data: timeOffList } = useApiQuery<Array<{
    staffId: string | null;
    startDate: string;
    endDate: string;
    isAllDay?: boolean;
  }>>(
    ['business-timeoff', businessId, dateStr],
    `/api/businesses/${businessId}/time-off?from=${dateStr}&to=${dateStr}`,
    { enabled: !!businessId, retry: false },
  );

  // Müşteri arama — search yapıldığında veya dropdown açıkken çağrılır
  const { data: customersList } = useApiQuery<{ customers: { id: string; firstName: string; lastName?: string | null; phone?: string | null; linkedUser?: { id: string } | null }[] }>(
    ['biz-customers-search', businessId, customerSearch],
    `/api/businesses/${businessId}/customers${customerSearch.trim() ? `?search=${encodeURIComponent(customerSearch.trim())}` : '?limit=30'}`,
    { enabled: !!businessId && showCustomerDropdown },
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  // ── Google Takvim'e Aktar (SADECE KENDİ randevuları) ──────────────────────
  // Cihaz takvimine ekler. Cihaz Google hesabıyla sync ediliyorsa
  // (Android: gmail / iOS: Google hesabı eklenmiş) → Google Calendar'a da
  // otomatik akar. Tüm bu işi expo-calendar ve OS native sync arkaplanda yapar.
  //
  // Owner takvimde tüm dükkânı görür ama Google'a aktarma SADECE kendi staff
  // profili üstüne atanmış randevuları aktarır. Diğer staff'in randevuları
  // owner'ın kişisel Google Takvim'ine düşmesin.
  const handleGoogleSync = async (forceChoose = false) => {
    if (syncing) return;
    const allAppts = appointments?.items ?? [];
    if (allAppts.length === 0) {
      Alert.alert('Aktarılacak randevu yok', 'Önce takvimde randevu olması gerek.');
      return;
    }

    // Kullanıcının kendi staff profili — userId eşleşeni; bulunmazsa (eski API userId döndürmüyorsa) owner kaydına düş
    const list = staffList ?? [];
    const myStaff =
      list.find((s) => s.userId === currentUserId) ?? list.find((s) => s.isOwner);

    if (!myStaff) {
      Alert.alert(
        'Personel Profili Yok',
        'Sizin için bir personel profili tanımlı değil, bu yüzden aktarılacak kişisel randevunuz yok. Önce kendinizi personel olarak ekleyin.',
      );
      return;
    }

    // Sadece kendi randevuları
    const myAppts = allAppts.filter((a) => a.staff.id === myStaff.id);

    if (myAppts.length === 0) {
      Alert.alert(
        'Kendi randevunuz yok',
        `Bu görünümdeki ${allAppts.length} randevu başka personele atanmış. Kendinize atanmış randevu yok.`,
      );
      return;
    }

    // İzin al + cihazdaki yazılabilir takvimleri getir
    setSyncing(true);
    let permitted = false;
    let cals: WritableCalendar[] = [];
    try {
      permitted = await requestCalendarPermission();
      if (permitted) cals = await getWritableCalendars();
    } catch {
      /* yoksay — aşağıda izin kontrolü */
    } finally {
      setSyncing(false);
    }

    if (!permitted) {
      Alert.alert(
        'Takvim İzni Gerekli',
        'Takvime aktarabilmek için cihaz ayarlarından takvim iznini ver.',
      );
      return;
    }

    setPendingAppts(myAppts);
    const savedCalendar = forceChoose ? null : await getSavedCalendar(cals);
    if (savedCalendar) {
      await doExportToCalendar(savedCalendar.id, myAppts, false);
      return;
    }
    if (cals.length <= 1) {
      if (cals[0]) await saveDefaultCalendar(cals[0].id);
      await doExportToCalendar(cals[0]?.id, myAppts, false);
    } else {
      setCalendarChoices(cals);
      calendarSheetRef.current?.expand();
    }
  };

  // Seçilen cihaz takvimine (Google/Apple/...) randevuları aktar
  const doExportToCalendar = async (calendarId: string | undefined, appts?: PanelAppointment[], remember = true) => {
    const toExport = appts ?? pendingAppts;
    calendarSheetRef.current?.close();
    if (toExport.length === 0) return;
    setSyncing(true);
    try {
      if (calendarId && remember) await saveDefaultCalendar(calendarId);
      const result = await exportAppointmentsToCalendar(
        toExport,
        business?.name ?? 'Randvy',
        calendarId,
      );
      // İlk aktarımda otomatik senkronu aç — bundan sonra yeni randevular
      // seçili takvime kendiliğinden eklensin.
      let autoEnabledNow = false;
      if (calendarId && !autoSyncOn) {
        await setAutoSyncEnabled(true);
        setAutoSyncOn(true);
        autoEnabledNow = true;
      }
      Alert.alert(
        '✓ Takvime Eklendi',
        `${result.exported} kendi randevun eklendi${result.skipped > 0 ? `, ${result.skipped} zaten vardı` : ''}.\n\n` +
          (autoEnabledNow
            ? 'Otomatik senkron açıldı: uygulama açıkken veya açıldığında yeni randevular seçili takvime eklenecek.'
            : 'Seçtiğin takvim bir hesapla (Google/iCloud) senkronlanıyorsa uygulamasında da görünür.'),
      );
    } catch (e: any) {
      Alert.alert('Aktarım Başarısız', e?.message ?? 'Beklenmeyen bir hata oluştu.');
    } finally {
      setSyncing(false);
    }
  };

  // Otomatik senkron tercihi Entegrasyonlar ekranından değiştirilebildiği için
  // her odaklanmada yeniden okunur; bu ekran pager içinde mount kaldığından
  // yalnızca mount'ta okumak bayat değer bırakırdı.
  useFocusEffect(
    useCallback(() => {
      void isAutoSyncEnabled().then(setAutoSyncOn);
    }, []),
  );

  // ── Otomatik takvim senkronu ────────────────────────────────────────────────
  // Auto-sync açıkken, randevu listesi her değiştiğinde (yeni randevu geldiğinde)
  // KENDİ randevularını sessizce varsayılan takvime ekler. Export idempotent
  // olduğu için tekrar eklenmez; kullanıcıya alert/prompt gösterilmez.
  useEffect(() => {
    if (!autoSyncOn) return;
    const allAppts = appointments?.items ?? [];
    if (allAppts.length === 0) return;
    const list = staffList ?? [];
    const myStaff = list.find((s) => s.userId === currentUserId) ?? list.find((s) => s.isOwner);
    if (!myStaff) return;
    const myAppts = allAppts.filter((a) => a.staff.id === myStaff.id);
    if (myAppts.length === 0) return;
    void autoSyncAppointments(myAppts, business?.name ?? 'Randvy').catch(() => {
      /* sessiz — arka plan senkronunda kullanıcıyı rahatsız etme */
    });
  }, [autoSyncOn, appointments?.items, staffList, currentUserId, business?.name]);

  /**
   * Takvim senkronizasyon ayarları Entegrasyonlar ekranına taşındı — Google,
   * Apple/cihaz takvimi ve otomatik senkron tek yerden yönetiliyor. Buradaki
   * giriş yalnızca oraya yönlendirir.
   */
  const openCalendarSettings = useCallback(() => {
    router.push('/business-panel/entegrasyonlar');
  }, [router]);


  // ── Staff color map ────────────────────────────────────────────────────────
  const staffColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    (staffList ?? []).forEach((s, i) => {
      map[s.id] = s.color ?? STAFF_PALETTE[i % STAFF_PALETTE.length];
    });
    return map;
  }, [staffList]);

  // ── Appointments by staff ──────────────────────────────────────────────────
  const allAppointments = appointments?.items ?? [];
  const apptsByStaff = useMemo(() => {
    const map: Record<string, PanelAppointment[]> = {};
    allAppointments.forEach((appt) => {
      // İptal edilen randevular takvimde görünmesin — slot tekrar boşalır
      if (appt.status.startsWith('CANCELLED')) return;
      const sid = appt.staff.id;
      if (!map[sid]) map[sid] = [];
      map[sid].push(appt);
    });
    return map;
  }, [allAppointments]);

  // ── Visible staff columns ──────────────────────────────────────────────────
  const effectiveStaffFilter = canViewAll ? staffFilter : (staffId ?? 'ALL');

  const visibleStaff = useMemo(() => {
    const list = staffList ?? [];
    if (!canViewAll) {
      if (!staffId) return [];
      return list.filter((s) => s.id === staffId);
    }
    if (effectiveStaffFilter === 'ALL') return list;
    return list.filter((s) => s.id === effectiveStaffFilter);
  }, [staffList, effectiveStaffFilter, canViewAll, staffId]);

  const gridWidth = Math.max(visibleStaff.length * COLUMN_W, 240);

  /**
   * Seçili güne denk gelen izinler.
   *
   * Tam gün izinler personeli/işletmeyi bütün gün kapatır. Saatlik izinler ise
   * yalnızca kendi aralığını kapatmalı — eskiden isAllDay hiç bakılmadığı için
   * 13:00–15:00 izni de bütün günü kapatıyordu.
   */
  const { offStaff, businessClosed, partialBlocks } = useMemo(() => {
    const set = new Set<string>();
    let closed = false;
    const blocks: Array<{ staffId: string | null; top: number; height: number }> = [];

    for (const t of timeOffList ?? []) {
      const start = new Date(t.startDate);
      const end = new Date(t.endDate);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

      const s = (t.startDate ?? '').slice(0, 10);
      const e = (t.endDate ?? '').slice(0, 10);
      if (!s || !e || s > dateStr || dateStr > e) continue;

      if (t.isAllDay === false) {
        // Aralığı seçili günün ızgarasına kırp.
        const startMin = s === dateStr
          ? istanbulMinutesOfDay(start)
          : START_HOUR * 60;
        const endMin = e === dateStr
          ? istanbulMinutesOfDay(end)
          : END_HOUR * 60;

        const from = Math.max(startMin, START_HOUR * 60);
        const to = Math.min(endMin, END_HOUR * 60);
        if (to > from) {
          blocks.push({
            staffId: t.staffId,
            top: minutesToY(from - START_HOUR * 60, pxPerMin),
            height: (to - from) * pxPerMin,
          });
        }
        continue;
      }

      if (t.staffId) set.add(t.staffId);
      else closed = true;
    }

    return { offStaff: set, businessClosed: closed, partialBlocks: blocks };
  }, [timeOffList, dateStr, pxPerMin]);
  const isStaffOff = (id: string) => businessClosed || offStaff.has(id);
  /** Bir personel sütununa düşen saatlik izin bantları (null staffId = tüm işletme). */
  const staffPartialBlocks = (id: string) =>
    partialBlocks.filter((b) => b.staffId === null || b.staffId === id);

  // ── Handlers ──────────────────────────────────────────────────────────────
  /**
   * Manuel randevu formunu acar.
   *
   * `prefillStaffId` DOLU randevunun uzerine yazmak icin: takvimde bir saat
   * kartla kapliysa o bolgeye dokunmak randevunun DETAYINI aciyor, bos alan
   * kalmadigi icin oraya yeni randevu eklemenin yolu yoktu. Detaydaki
   * "Bu saate randevu ekle" bu yolu aciyor.
   */
  const openManualSheet = (prefillTime?: string, prefillStaffId?: string) => {
    setManualStaffId(prefillStaffId ?? (!canCreateForOthers ? (staffId ?? '') : ''));
    setManualServiceIds([]);
    setServiceModalOpen(false);
    setManualTime(prefillTime ?? '09:00');
    setManualAllowOverlap(false);
    setShowManualTimePicker(false);
    setManualWalkInName('');
    setManualCustomerId(null);
    setManualCustomerLabel('');
    setCustomerSearch('');
    setShowCustomerDropdown(false);
    manualSheetRef.current?.expand();
  };

  /**
   * Bugun ekranindaki "+ Yeni" → bos "Randevu Olustur" formu.
   *
   * Pager bu ekrani surekli mount tuttugu icin dogrudan prop ile tetikliyoruz.
   * Bugun ekrani ayni dokunusta focusAt da gonderiyor; yukarideki focus effect
   * takvimi bugune getirip 400ms'de saate kaydiriyor. Sheet onun ardindan
   * acilsin diye 500ms bekliyoruz.
   */
  useEffect(() => {
    if (!createNonce) return;
    if (!canCreateAppointment) return;
    const t = setTimeout(() => openManualSheet(), 500);
    return () => clearTimeout(t);
    // openManualSheet her render'da yeniden olusuyor; nonce tek tetikleyici.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createNonce, canCreateAppointment]);

  const selectExistingCustomer = (c: { id: string; firstName: string; lastName?: string | null; linkedUser?: { id: string } | null }) => {
    // Her zaman manual customer id gönder. Backend linkedUser varsa appointment.customerId'yi
    // güvenli şekilde kendi bağlar; yoksa telefonla WhatsApp/SMS bildirimi yapılır.
    const fullName = `${c.firstName} ${c.lastName ?? ''}`.trim();
    setManualCustomerId(c.id);
    setManualWalkInName('');
    setManualCustomerLabel(fullName);
    setShowCustomerDropdown(false);
    setCustomerSearch('');
  };

  const clearSelectedCustomer = () => {
    setManualCustomerId(null);
    setManualCustomerLabel('');
    setManualWalkInName('');
    setShowCustomerDropdown(false);
  };

  const onManualTimePickerChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS !== 'ios') setShowManualTimePicker(false);
    if (selectedDate) setManualTime(dateToTimeValue(selectedDate));
  };

  const handleApptPress = (appt: PanelAppointment) => {
    setSelectedAppt(appt);
    detailSheetRef.current?.expand();
  };

  const handleCreateManual = async (forceOverlap = false) => {
    if (!businessId || !manualStaffId || manualServiceIds.length === 0) {
      Toast.show({ type: 'error', text1: 'Personel ve hizmet seçin' });
      return;
    }
    // Ya formdaki anahtar acik, ya da 409 sonrasi onaydan geliyoruz.
    const allowOverlap = forceOverlap || (canOverlap && manualAllowOverlap);
    if (!/^\d{2}:\d{2}$/.test(manualTime)) {
      Toast.show({ type: 'error', text1: 'Saat formatı HH:mm olmalı' });
      return;
    }
    setSaving(true);
    try {
      // +03:00 SART: eksik olursa saat CIHAZIN diliminde yorumlanir ve
      // Turkiye disindaki telefonda randevu 1+ saat kayarak kaydedilir.
      const startTime = new Date(`${dateStr}T${manualTime}:00+03:00`).toISOString();
      await api.post(`/api/businesses/${businessId}/appointments/manual`, {
        staffId: manualStaffId,
        // Birincil hizmet ilk secilen; sure ve fiyat sunucuda serviceIds'ten
        // toplanir (web takvimiyle ayni sozlesme).
        serviceId: manualServiceIds[0],
        serviceIds: manualServiceIds,
        startTime,
        manualCustomerId: manualCustomerId ?? undefined,
        walkInName: manualCustomerId ? undefined : (manualWalkInName.trim() || undefined),
        allowOverlap,
      });
      Toast.show({ type: 'success', text1: 'Randevu oluşturuldu' });
      manualSheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch (e: any) {
      // Çakışma (409) → işletme/staff bilerek üst üste randevu ekleyebilir; onay iste, tekrar dene
      if (e?.response?.status === 409 && !allowOverlap) {
        // Anahtari acabilecek biri degilse "yine de ekle" diyemez; sunucu
        // 403 dondurur. Onay yerine sebebi soyle.
        if (!canOverlap) {
          Toast.show({
            type: 'error',
            text1: 'Saat dolu',
            text2: 'Çakışan saate randevu ekleme yetkin yok.',
          });
          return;
        }
        Alert.alert(
          'Saat dolu',
          'Bu saatte çakışan bir randevu var. Yine de bu randevuyu eklemek istiyor musun?',
          [
            { text: 'Vazgeç', style: 'cancel' },
            { text: 'Yine de Ekle', style: 'destructive', onPress: () => void handleCreateManual(true) },
          ],
        );
        return;
      }
      // Sunucudan yanit GELDIYSE sebebi aynen goster; gelmediyse (timeout/ag)
      // bunu ayirt et. Ayrim onemli: yanitsiz kalan istekte randevu sunucuda
      // OLUSMUS olabilir ve "tekrar dene" demek kopya randevu uretir.
      const { message, status } = getApiError(e);
      if (!status) {
        Toast.show({
          type: 'error',
          text1: 'Sunucuya ulaşılamadı',
          text2: 'Takvimi yenileyip randevunun oluşup oluşmadığını kontrol et.',
        });
        return;
      }
      Toast.show({ type: 'error', text1: message });
    } finally {
      setSaving(false);
    }
  };

  const onRescheduleDatePickerChange = (_event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS !== 'ios') setShowRescheduleDatePicker(false);
    if (picked) setRescheduleDate(picked);
  };

  const onRescheduleTimePickerChange = (_event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS !== 'ios') setShowRescheduleTimePicker(false);
    if (picked) setRescheduleTime(dateToTimeValue(picked));
  };

  const openRescheduleSheet = (
    appt: PanelAppointment,
    mode: 'reschedule' | 'transfer' = 'reschedule',
  ) => {
    const start = new Date(appt.startTime);
    setRescheduleMode(mode);
    setRescheduleAppt(appt);
    setRescheduleDate(start);
    setRescheduleTime(dateToTimeValue(start));
    setRescheduleStaffId(appt.staff.id);
    setShowRescheduleDatePicker(false);
    setShowRescheduleTimePicker(false);
    detailSheetRef.current?.close();
    // Detay sheet'i kapanmadan ikinci sheet acilirsa backdrop ikisinin arasinda
    // asili kaliyor; kapanma animasyonu kadar beklenir.
    setTimeout(() => rescheduleSheetRef.current?.expand(), 250);
  };

  const handleReschedule = async (allowOverlap = false) => {
    const appt = rescheduleAppt;
    if (!appt) return;
    if (!/^\d{2}:\d{2}$/.test(rescheduleTime)) {
      Toast.show({ type: 'error', text1: 'Saat formatı HH:mm olmalı' });
      return;
    }
    const transferring = rescheduleMode === 'transfer';
    // Aktarmada saat degismiyor; personel de ayni kalirsa istek hicbir sey
    // yapmaz. Sessizce basarili gostermek yerine nedenini soyle.
    if (transferring && rescheduleStaffId === appt.staff.id) {
      Toast.show({ type: 'info', text1: 'Farklı bir personel seçin' });
      return;
    }
    // Aktarma erteleme ucundan geciyor ve o uc gecmis saati reddediyor.
    // Sunucunun "Gecmis bir saate erteleyemezsiniz" cevabi aktarmada anlamsiz
    // duruyor; sebebi burada dogru kelimelerle soyleniyor. (Sheet acikken
    // saatin gecmesi de mumkun, o yuzden dugme gizlemek tek basina yetmez.)
    if (transferring && new Date(appt.startTime).getTime() <= Date.now()) {
      Toast.show({
        type: 'error',
        text1: 'Başlamış randevu aktarılamaz',
        text2: 'Randevu saati geçtiği için personel değiştirilemiyor.',
      });
      return;
    }
    setRescheduling(true);
    try {
      const targetDateStr = format(rescheduleDate, 'yyyy-MM-dd');
      const startTime = new Date(`${targetDateStr}T${rescheduleTime}:00+03:00`).toISOString();
      await api.put(`/api/appointments/${appt.id}/reschedule`, {
        startTime,
        // Personel degismediyse gonderme: sunucu staffId geldiginde paket
        // seansini yeniden bagliyor, gereksiz yere tetiklenmesin.
        staffId: rescheduleStaffId && rescheduleStaffId !== appt.staff.id ? rescheduleStaffId : undefined,
        allowOverlap,
      });
      Toast.show({ type: 'success', text1: transferring ? 'Randevu aktarıldı' : 'Randevu ertelendi' });
      rescheduleSheetRef.current?.close();
      setSelectedAppt(null);
      // Baska bir gune tasindiysa takvim o gunde acilsin; yoksa randevu
      // gozden kaybolmus gibi gorunur.
      setSelectedDate(rescheduleDate);
      void queryClient.invalidateQueries();
    } catch (error) {
      const { message, status } = getApiError(error);
      // Cakisma (409) → isletme kendi kisitini bilerek delebilir; onay iste, tekrar dene
      if (status === 409 && !allowOverlap) {
        Alert.alert(
          'Saat dolu',
          transferring
            ? `${message}\n\nYine de bu personele aktarmak istiyor musun?`
            : `${message}\n\nYine de bu saate ertelemek istiyor musun?`,
          [
            { text: 'Vazgeç', style: 'cancel' },
            {
              text: transferring ? 'Yine de Aktar' : 'Yine de Ertele',
              style: 'destructive',
              onPress: () => void handleReschedule(true),
            },
          ],
        );
        return;
      }
      Toast.show({
        type: 'error',
        text1: transferring ? 'Randevu aktarılamadı' : 'Randevu ertelenemedi',
        text2: message,
      });
    } finally {
      setRescheduling(false);
    }
  };

  // Seçili personelin verdiği hizmetlere daralt (StaffService). Böylece hem personel
  // kendi hizmetlerini görür hem de createManual'daki "bu personel bu hizmeti vermiyor"
  // 400 hatası oluşmaz. Personel-hizmet eşlemesi yoksa tüm aktif hizmetleri göster.
  const activeServices = useMemo(() => {
    const all = (serviceList ?? []).filter((s) => s.isActive);
    if (!manualStaffId) return all;
    const staff = (staffList ?? []).find((s) => s.id === manualStaffId);
    const allowed = new Set((staff?.services ?? []).map((sv: { id: string }) => sv.id));
    return allowed.size > 0 ? all.filter((s) => allowed.has(s.id)) : all;
  }, [serviceList, staffList, manualStaffId]);

  /** Secilen hizmetler, secim sirasinda (ilki birincil). */
  const selectedServices = useMemo(
    () =>
      manualServiceIds
        .map((id) => activeServices.find((s) => s.id === id))
        .filter((s): s is PanelService => !!s),
    [manualServiceIds, activeServices],
  );

  const selectedServicesTotals = useMemo(
    () => ({
      duration: selectedServices.reduce((sum, s) => sum + s.durationMinutes, 0),
      price: selectedServices.reduce((sum, s) => sum + s.price, 0),
    }),
    [selectedServices],
  );

  /**
   * Personel degisince artik verilmeyen hizmetler secimde kalmamali; aksi
   * halde sunucu "bu personel bu hizmeti vermiyor" diye 400 dondururdu.
   */
  useEffect(() => {
    setManualServiceIds((current) => {
      const allowed = new Set(activeServices.map((s) => s.id));
      const next = current.filter((id) => allowed.has(id));
      return next.length === current.length ? current : next;
    });
  }, [activeServices]);

  const toggleManualService = (id: string) =>
    setManualServiceIds((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      // Sunucu dogrulayicisi en fazla 5 hizmet kabul ediyor; 6.'yi secip
      // kaydederken hata almak yerine burada durduruyoruz.
      if (current.length >= MAX_MANUAL_SERVICES) {
        Toast.show({
          type: 'error',
          text1: `En fazla ${MAX_MANUAL_SERVICES} hizmet seçebilirsin`,
        });
        return current;
      }
      return [...current, id];
    });
  const todayFlag = isToday(selectedDate);
  const showNow = todayFlag && nowY >= 0 && nowY <= totalHeight;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>

      {/* ── Top bar ── */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.navArrow}
          onPress={() => setSelectedDate(addDays(selectedDate, -30))}
        >
          <Feather name="chevron-left" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text
          style={styles.monthTitle}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {monthLabel}
        </Text>
        <TouchableOpacity
          style={styles.navArrow}
          onPress={() => setSelectedDate(addDays(selectedDate, 30))}
        >
          <Feather name="chevron-right" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        {/* Telefon takvimine ekle — etiketli, belirgin buton */}
        <TouchableOpacity
          style={styles.syncBtn}
          onPress={() => void handleGoogleSync()}
          onLongPress={openSettingsModal}
          disabled={syncing}
          activeOpacity={0.8}
        >
          {syncing ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Feather name={autoSyncOn ? 'refresh-cw' : 'calendar'} size={15} color={colors.primary} />
          )}
          <Text style={styles.syncBtnText} numberOfLines={1}>
            {autoSyncOn ? 'Takvim · Oto' : 'Takvime Ekle'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.calendarTargetBtn}
          onPress={openSettingsModal}
          disabled={syncing}
          accessibilityLabel="Takvim görünüm ayarları"
        >
          <Feather name="more-horizontal" size={17} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.todayBtn}
          onPress={() => {
            const today = new Date();
            setSelectedDate(today);
            setTimeout(() => scrollDayStripToDate(today, true), 80);
            setTimeout(scrollToNow, 400);
          }}
        >
          <Text style={styles.todayBtnText}>Bugün</Text>
        </TouchableOpacity>
      </View>

      {/* ── Day strip ── */}
      <View style={styles.dayStripWrapper}>
        <ScrollView
          ref={dayStripRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayStripContent}
        >
          {days.map((day) => {
            const selected = isSameDay(day, selectedDate);
            const today = isToday(day);
            return (
              <TouchableOpacity
                key={day.toISOString()}
                style={styles.dayCell}
                onPress={() => setSelectedDate(day)}
              >
                <Text style={[
                  styles.dayName,
                  today && !selected && styles.dayNameToday,
                  selected && styles.dayNameSelected,
                ]}>
                  {format(day, 'EEE', { locale: tr }).toUpperCase()}
                </Text>
                <View style={[
                  styles.dayNumCircle,
                  selected && styles.dayNumCircleSelected,
                  today && !selected && styles.dayNumCircleToday,
                ]}>
                  <Text style={[
                    styles.dayNum,
                    selected && styles.dayNumSelected,
                    today && !selected && styles.dayNumToday,
                  ]}>
                    {format(day, 'd')}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── Date label bar ── */}
      <View style={styles.dateBar}>
        <Text style={styles.dateLabel}>
          {format(selectedDate, 'd MMMM, EEEE', { locale: tr })}
        </Text>
        <View style={styles.apptCountPill}>
          <Text style={styles.apptCountText}>{allAppointments.length} randevu</Text>
        </View>
      </View>

      {/* ── Calendar grid ── */}
      {isLoading ? (
        <LoadingSpinner />
      ) : (
        <ScrollView
          ref={vScrollRef}
          style={styles.gridScroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
        >
          <View style={{ flexDirection: 'row' }}>

            {/* ── Fixed time gutter ── */}
            <View style={styles.timeGutter}>
              {/* Spacer aligning with staff header row */}
              <View style={{ height: STAFF_HEADER_H, borderBottomWidth: 1, borderColor: colors.border + '40' }} />

              {/* Hour & interval labels based on slotInterval */}
              <View style={{ height: totalHeight, position: 'relative' }}>
                {Array.from({ length: Math.floor(TOTAL_MINUTES / slotInterval) + 1 }, (_, i) => {
                  const minOffset = i * slotInterval;
                  const totalMin = START_HOUR * 60 + minOffset;
                  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
                  const mm = String(totalMin % 60).padStart(2, '0');
                  const isFullHour = mm === '00';

                  // 15dk ve kompakt modda yazılar üst üste binmesin diye 30dk'da bir göster
                  if (slotInterval === 15 && gridSize === 'compact' && mm !== '00' && mm !== '30') {
                    return null;
                  }

                  return (
                    <Text
                      key={minOffset}
                      style={[
                        styles.hourLabel,
                        { top: minutesToY(minOffset, pxPerMin) - 7 },
                        isFullHour && styles.hourLabelBold,
                        !isFullHour && { fontSize: 9 },
                      ]}
                    >
                      {hh}:{mm}
                    </Text>
                  );
                })}

                {/* Now badge */}
                {showNow && (
                  <View style={[styles.nowGutterBadge, { top: nowY - 10 }]}>
                    <Text style={styles.nowGutterText}>{istanbulTime(new Date())}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* ── Horizontal staff columns ── */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flex: 1 }}
            >
              <View style={{ width: gridWidth }}>

                {/* Staff header row */}
                <View style={styles.staffHeaderRow}>
                  {visibleStaff.length === 0 ? (
                    <View style={[styles.staffColHeader, { width: gridWidth }]}>
                      <Text style={styles.staffColName}>Personel yok</Text>
                    </View>
                  ) : (
                    visibleStaff.map((s) => {
                      const color = staffColorMap[s.id] ?? colors.primary;
                      const count = (apptsByStaff[s.id] ?? []).length;
                      const isActive = staffFilter === s.id;
                      const off = isStaffOff(s.id);
                      return (
                        <TouchableOpacity
                          key={s.id}
                          style={[
                            styles.staffColHeader,
                            { width: COLUMN_W },
                            isActive && styles.staffColHeaderActive,
                          ]}
                          onPress={() => {
                            if (!canViewAll) return;
                            setStaffFilter(isActive ? 'ALL' : s.id);
                          }}
                        >
                          {/* Avatar circle */}
                          <View style={[
                            styles.staffAvatar,
                            { backgroundColor: off ? colors.textTertiary : color },
                            isActive && styles.staffAvatarActive,
                          ]}>
                            <Text style={styles.staffAvatarText}>{staffInitials(s)}</Text>
                            {isActive && (
                              <View style={styles.staffSelectedBadge}>
                                <Feather name="check" size={8} color={colors.primary} />
                              </View>
                            )}
                          </View>
                          <Text style={[styles.staffColName, isActive && styles.staffColNameActive, off && styles.staffColNameOff]} numberOfLines={1}>
                            {s.firstName}
                          </Text>
                          {off ? (
                            <Text style={styles.staffColOff}>İzinli</Text>
                          ) : (
                            <Text style={styles.staffColCount}>{count} randevu</Text>
                          )}
                        </TouchableOpacity>
                      );
                    })
                  )}
                </View>

                {/* Grid body */}
                <View style={{ height: totalHeight, flexDirection: 'row', position: 'relative' }}>

                  {/* Grid lines based on slotInterval */}
                  {Array.from({ length: Math.floor(TOTAL_MINUTES / slotInterval) + 1 }, (_, i) => {
                    const minOffset = i * slotInterval;
                    const isHour = minOffset % 60 === 0;
                    return (
                      <View
                        key={i}
                        style={[
                          styles.gridLine,
                          { top: minutesToY(minOffset, pxPerMin), width: gridWidth },
                          isHour ? styles.gridLineHour : styles.gridLineHalf,
                        ]}
                      />
                    );
                  })}

                  {/* Now indicator line */}
                  {showNow && (
                    <View style={[styles.nowLine, { top: nowY, width: gridWidth }]}>
                      <View style={styles.nowCircle} />
                      <View style={[styles.nowBar, { flex: 1 }]} />
                    </View>
                  )}

                  {/* Staff appointment columns */}
                  {visibleStaff.map((s, idx) => {
                    const color = staffColorMap[s.id] ?? colors.primary;
                    const off = isStaffOff(s.id);
                    const staffAppts = apptsByStaff[s.id] ?? [];
                    const positioned = positionAppointments(staffAppts);
                    return (
                      <TouchableOpacity
                        key={s.id}
                        activeOpacity={1}
                        style={[
                          styles.staffColumn,
                          { height: totalHeight },
                          idx > 0 && styles.staffColumnBorder,
                        ]}
                        onPress={(e) => {
                          const y = e.nativeEvent.locationY;
                          const relMin = Math.floor(y / pxPerMin / slotInterval) * slotInterval; // snap to configured slot interval
                          const totalMin = START_HOUR * 60 + relMin;
                          const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
                          const mm = String(totalMin % 60).padStart(2, '0');
                          setManualStaffId(s.id);
                          setManualServiceIds([]);
                          setServiceModalOpen(false);
                          setManualTime(`${hh}:${mm}`);
                          setManualAllowOverlap(false);
                          setShowManualTimePicker(false);
                          setManualWalkInName('');
                          setManualCustomerId(null);
                          setManualCustomerLabel('');
                          setCustomerSearch('');
                          setShowCustomerDropdown(false);
                          manualSheetRef.current?.expand();
                        }}
                      >
                        {off && (
                          <View style={styles.offOverlay} pointerEvents="none">
                            <Text style={styles.offOverlayText}>İZİNLİ</Text>
                          </View>
                        )}
                        {/* Saatlik izinler: yalnızca kendi aralığını kapatır. */}
                        {!off && staffPartialBlocks(s.id).map((block, blockIdx) => (
                          <View
                            key={`off-${s.id}-${blockIdx}`}
                            style={[styles.partialOffBlock, { top: block.top, height: block.height }]}
                            pointerEvents="none"
                          >
                            <Text style={styles.partialOffText} numberOfLines={1}>İZİNLİ</Text>
                          </View>
                        ))}
                        {positioned.map((pos) => (
                          <AppointmentCard
                            key={pos.appt.id}
                            positioned={pos}
                            staffColor={color}
                            onPress={handleApptPress}
                            colWidth={COLUMN_W}
                            pxPerMin={pxPerMin}
                          />
                        ))}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          </View>

          {/* Empty state */}
          {allAppointments.length === 0 && (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Feather name="calendar" size={28} color={colors.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>Bu gün randevu yok</Text>
              <Text style={styles.emptyDesc}>
                + butonuna basarak kapıdan müşteri ekleyebilirsiniz
              </Text>
            </View>
          )}

          <View style={{ height: 120 }} />
        </ScrollView>
      )}

      {/* ── Extended FAB: "Yeni Randevu" (yetkiye bagli) ── */}
      {canCreateAppointment && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => openManualSheet()}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Yeni randevu ekle"
        >
          <Feather name="plus" size={20} color={colors.white} />
          <Text style={styles.fabLabel}>Yeni Randevu</Text>
        </TouchableOpacity>
      )}

      {/* ── Manual Appointment Sheet ── */}
      <AppBottomSheet
        ref={manualSheetRef}
        title="Randevu Oluştur"
        snapPoints={['80%']}
        enablePanDownToClose={!showManualTimePicker}
        enableContentPanningGesture={!showManualTimePicker}
        enableHandlePanningGesture={!showManualTimePicker}
        contentScrollEnabled={!showManualTimePicker}
      >
        <Text style={styles.sheetDate}>
          {format(selectedDate, 'd MMMM yyyy, EEEE', { locale: tr })}
        </Text>

        <Text style={styles.fieldLabel}>Saat</Text>
        <TouchableOpacity
          style={styles.timePickerButton}
          onPress={() => setShowManualTimePicker(true)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Randevu saati ${manualTime}`}
        >
          <View style={styles.timePickerIcon}>
            <Feather name="clock" size={15} color={colors.textTertiary} />
          </View>
          <Text style={styles.timePickerValue}>{manualTime}</Text>
          <Feather name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>

        {showManualTimePicker && Platform.OS === 'ios' && (
          <View style={styles.manualTimePickerBox}>
            <DateTimePicker
              value={timeToPickerDate(manualTime)}
              mode="time"
              display="spinner"
              minuteInterval={5}
              locale="tr-TR"
              onChange={onManualTimePickerChange}
              style={styles.manualTimePicker}
            />
            <TouchableOpacity style={styles.pickerDoneBtn} onPress={() => setShowManualTimePicker(false)}>
              <Text style={styles.pickerDoneText}>Tamam</Text>
            </TouchableOpacity>
          </View>
        )}

        {showManualTimePicker && Platform.OS !== 'ios' && (
          <DateTimePicker
            value={timeToPickerDate(manualTime)}
            mode="time"
            display="default"
            minuteInterval={5}
            is24Hour
            onChange={onManualTimePickerChange}
          />
        )}

        <Text style={styles.fieldLabel}>Müşteri</Text>
        {manualCustomerLabel ? (
          // Seçili müşteri pill'i
          <View style={styles.selectedCustomerPill}>
            <Feather name="user-check" size={14} color={colors.primary} />
            <Text style={styles.selectedCustomerText} numberOfLines={1}>
              {manualCustomerLabel}
            </Text>
            <TouchableOpacity onPress={clearSelectedCustomer} hitSlop={8}>
              <Feather name="x" size={14} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.customerSearchRow}>
              <Feather name="search" size={14} color={colors.textTertiary} style={{ marginLeft: 8 }} />
              <TextInput
                value={customerSearch}
                onChangeText={(t) => {
                  setCustomerSearch(t);
                  setShowCustomerDropdown(true);
                  // Aynı zamanda walk-in ad alanı olarak güncelle (kapıdan müşteri durumu)
                  setManualWalkInName(t);
                }}
                onFocus={() => setShowCustomerDropdown(true)}
                placeholder="İsim veya telefon ara / yeni isim yaz"
                placeholderTextColor={colors.textTertiary}
                style={styles.customerSearchInput}
                autoCapitalize="words"
              />
            </View>

            {/* Dropdown: var olan müşteri eşleşmeleri */}
            {showCustomerDropdown && (customersList?.customers?.length ?? 0) > 0 && (
              <View style={styles.customerDropdown}>
                {customersList!.customers.slice(0, 6).map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={styles.customerDropdownItem}
                    onPress={() => selectExistingCustomer(c)}
                    activeOpacity={0.6}
                  >
                    <View style={styles.customerDropdownAvatar}>
                      <Text style={styles.customerDropdownInitials}>
                        {(c.firstName?.[0] ?? '') + (c.lastName?.[0] ?? '')}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.customerDropdownName} numberOfLines={1}>
                        {c.firstName} {c.lastName ?? ''}
                      </Text>
                      {c.phone && (
                        <Text style={styles.customerDropdownPhone} numberOfLines={1}>
                          {c.phone}
                        </Text>
                      )}
                    </View>
                    {c.linkedUser && (
                      <View style={styles.appUserBadge}>
                        <Text style={styles.appUserBadgeText}>App</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {showCustomerDropdown && customersList && customersList.customers.length === 0 && customerSearch.trim().length > 1 && (
              <Text style={styles.noMatchHint}>
                Eşleşme yok · "{customerSearch.trim()}" adıyla kapıdan müşteri olarak eklenecek
              </Text>
            )}
          </>
        )}

        <Text style={styles.fieldLabel}>Personel</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectorStrip}>
          {(staffList ?? [])
            .filter((s) => canCreateForOthers || s.id === staffId)
            .map((s) => {
            const chipColor = staffColorMap[s.id] ?? colors.primary;
            const isSelected = manualStaffId === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[
                  styles.selectorChip,
                  isSelected && styles.selectorChipActive,
                  isSelected && { backgroundColor: chipColor, borderColor: chipColor },
                ]}
                onPress={() => setManualStaffId(s.id)}
              >
                <View style={[styles.selectorChipDot, { backgroundColor: isSelected ? '#fff' : chipColor }]} />
                <Text style={[styles.selectorChipText, isSelected && { color: colors.white }]}>
                  {s.firstName} {s.lastName}
                </Text>
                {isSelected && <Feather name="check-circle" size={15} color={colors.white} />}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.fieldLabel}>Hizmet</Text>
        {/* Liste yerine TEK BUTON. Onceden burada maxHeight'li bir ScrollView
            vardi: sheet'in kendi kaydirmasiyla ic ice gectigi icin kullanici
            formu kaydirmaya calisirken hizmet listesi kayiyordu. Secim artik
            ayri bir modalda yapiliyor, sheet icinde ic ice kaydirma kalmadi. */}
        <SheetTouchableOpacity
          style={styles.servicePickerBtn}
          onPress={() => setServiceModalOpen(true)}
          activeOpacity={0.7}
        >
          <View style={{ flex: 1 }}>
            {selectedServices.length === 0 ? (
              <Text style={styles.servicePickerPlaceholder}>Hizmet seç</Text>
            ) : (
              <>
                <Text style={styles.servicePickerValue} numberOfLines={2}>
                  {selectedServices.map((s) => s.name).join(' + ')}
                </Text>
                <Text style={styles.servicePickerMeta}>
                  {selectedServices.length > 1 ? `${selectedServices.length} hizmet · ` : ''}
                  {selectedServicesTotals.duration} dk · ₺{selectedServicesTotals.price}
                </Text>
              </>
            )}
          </View>
          <Feather name="chevron-right" size={18} color={colors.textTertiary} />
        </SheetTouchableOpacity>

        {/* ÇAKIŞMAYA İZİN — yetkiye bağlı. Açıkken dolu saat engel değil:
            9:30–10:00 doluyken 9:45'e ikinci randevu yazılabilir. */}
        {canOverlap && (
          // Sheet icinde RN'in TouchableOpacity'si ilk dokunusu yutabiliyor;
          // kutucukta bu "bastim ama olmadi" gibi gorunurdu.
          <SheetTouchableOpacity
            style={styles.overlapRow}
            onPress={() => setManualAllowOverlap((v) => !v)}
            activeOpacity={0.7}
          >
            <View
              style={[styles.overlapCheck, manualAllowOverlap && styles.overlapCheckOn]}
            >
              {manualAllowOverlap && <Feather name="check" size={13} color={colors.white} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.overlapTitle}>Çakışmaya izin ver</Text>
              <Text style={styles.overlapHint}>
                Dolu saate ikinci randevu yazılır. Oda/ekipman kontrolü de atlanır.
              </Text>
            </View>
          </SheetTouchableOpacity>
        )}

        <Button
          title="Randevu Oluştur"
          onPress={() => void handleCreateManual()}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>

      {/* ── Appointment Detail Sheet ── */}
      <AppBottomSheet ref={detailSheetRef} title="Randevu Detayı" snapPoints={['60%']}>
        {selectedAppt && (() => {
          const appt = selectedAppt;
          const staffColor = staffColorMap[appt.staff.id] ?? colors.primary;
          const start = new Date(appt.startTime);
          const end = new Date(appt.endTime);
          const name = appointmentDisplayName(appt);
          const customerPhone = appt.customer?.phone || appt.manualCustomer?.phone;
          const cleanPhone = customerPhone?.replace(/[^0-9+]/g, '');
          return (
            <View>
              <View style={[styles.detailAccent, { backgroundColor: staffColor }]} />
              <View style={styles.detailHeaderRow}>
                <View style={styles.detailHeaderNameCol}>
                  <Text style={styles.detailName}>{name}</Text>
                  {customerPhone ? (
                    <Text style={styles.detailPhone}>{customerPhone}</Text>
                  ) : null}
                </View>
                {cleanPhone ? (
                  <SheetTouchableOpacity
                    style={styles.callCustomerBtn}
                    onPress={() => {
                      void Linking.openURL(`tel:${cleanPhone}`).catch(() => {
                        Alert.alert('Arama Başlatılamadı', 'Cihazınızda telefon araması başlatılamadı.');
                      });
                    }}
                    activeOpacity={0.8}
                  >
                    <Feather name="phone-call" size={14} color="#ffffff" />
                    <Text style={styles.callCustomerBtnText}>Müşteriyi Ara</Text>
                  </SheetTouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.detailService}>
                {appointmentServiceSummary(appt)}
                {'\n'}Toplam · {appointmentDurationMinutes(appt)} dk
              </Text>
              <View style={styles.detailInfo}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailIcon}>🕐</Text>
                  <Text style={styles.detailText}>
                    {istanbulTime(start)} – {istanbulTime(end)}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailIcon}>👤</Text>
                  <Text style={styles.detailText}>
                    {appt.staff.firstName} {appt.staff.lastName}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailIcon}>💰</Text>
                  <Text style={styles.detailText}>₺{appt.totalPrice}</Text>
                </View>
                {customerPhone ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailIcon}>📞</Text>
                    <Text style={styles.detailText}>{customerPhone}</Text>
                  </View>
                ) : null}
                {appt.isManual && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailIcon}>✏️</Text>
                    <Text style={[styles.detailText, { color: colors.warning }]}>Manuel Randevu</Text>
                  </View>
                )}
              </View>
              {/* MÜŞTERİ NOTU — randevu alınırken yazılan not. Sunucu bunu
                  hep gönderiyordu ama panel hiçbir yerde çizmiyordu; müşteri
                  "kısa keselim" yazsa da salon göremiyordu. */}
              {!!appt.notes?.trim() && (
                <View style={styles.detailNote}>
                  <Feather name="message-square" size={14} color={colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailNoteLabel}>Müşteri notu</Text>
                    <Text style={styles.detailNoteText}>{appt.notes.trim()}</Text>
                  </View>
                </View>
              )}
              <View style={styles.detailBadgeRow}>
                <Badge label={statusLabel(appt.status)} variant={statusVariant(appt.status)} />
              </View>
              {!['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS', 'NO_SHOW'].includes(appt.status) && (
                <View style={styles.detailActions}>
                  {appt.status === 'PENDING' && (
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnOutline, { borderColor: '#10b981' }]}
                      onPress={async () => {
                        try {
                          await api.put(`/api/appointments/${appt.id}/confirm`);
                          Toast.show({ type: 'success', text1: 'Randevu onaylandı' });
                          detailSheetRef.current?.close();
                          void queryClient.invalidateQueries();
                        } catch {
                          Toast.show({ type: 'error', text1: 'İşlem başarısız' });
                        }
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: '#10b981' }]}>✓ Onayla</Text>
                    </TouchableOpacity>
                  )}
                  {appt.status === 'CONFIRMED' && (
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnOutline, { borderColor: '#6366f1' }]}
                      onPress={async () => {
                        try {
                          await api.put(`/api/appointments/${appt.id}/complete`);
                          Toast.show({ type: 'success', text1: 'Tamamlandı' });
                          detailSheetRef.current?.close();
                          void queryClient.invalidateQueries();
                        } catch {
                          Toast.show({ type: 'error', text1: 'İşlem başarısız' });
                        }
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: '#6366f1' }]}>✓ Tamamlandı</Text>
                    </TouchableOpacity>
                  )}
                  {(appt.status === 'PENDING' || appt.status === 'CONFIRMED') && (
                    <SheetTouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnOutline, { borderColor: colors.warning }]}
                      onPress={() => openRescheduleSheet(appt)}
                    >
                      <Text style={[styles.actionBtnText, { color: colors.warning }]}>Ertele</Text>
                    </SheetTouchableOpacity>
                  )}
                  {/* Aktarma erteleme ucunu kullaniyor ve o uc gecmis bir saati
                      reddediyor; basladigi saati gecmis randevuda dugmeyi
                      gostermek 400 uretirdi. */}
                  {canTransfer &&
                    (appt.status === 'PENDING' || appt.status === 'CONFIRMED') &&
                    start.getTime() > Date.now() && (
                      <SheetTouchableOpacity
                        style={[styles.actionBtn, styles.actionBtnOutline, { borderColor: '#7c3aed' }]}
                        onPress={() => openRescheduleSheet(appt, 'transfer')}
                      >
                        <Text style={[styles.actionBtnText, { color: '#7c3aed' }]}>Aktar</Text>
                      </SheetTouchableOpacity>
                    )}
                  {appt.status === 'CONFIRMED' && start.getTime() <= Date.now() && (
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnOutline, { borderColor: '#dc2626' }]}
                      onPress={() => {
                        Alert.alert(
                          'Müşteri gelmedi',
                          'Bu randevuyu “Gelmedi” olarak işaretlemek istediğine emin misin?',
                          [
                            { text: 'Vazgeç', style: 'cancel' },
                            {
                              text: 'Gelmedi Olarak İşaretle',
                              style: 'destructive',
                              onPress: async () => {
                                try {
                                  await api.put(`/api/appointments/${appt.id}/no-show`);
                                  Toast.show({ type: 'info', text1: 'Müşteri gelmedi olarak işaretlendi' });
                                  detailSheetRef.current?.close();
                                  void queryClient.invalidateQueries();
                                } catch (error: any) {
                                  Toast.show({
                                    type: 'error',
                                    text1: 'İşlem başarısız',
                                    text2: error?.response?.data?.message,
                                  });
                                }
                              },
                            },
                          ],
                        );
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: '#dc2626' }]}>Gelmedi</Text>
                    </TouchableOpacity>
                  )}
                  {appt.status !== 'COMPLETED' && (
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnOutline]}
                      onPress={() => {
                        Alert.alert(
                          'Randevuyu iptal et',
                          'Bu randevuyu iptal etmek istediğine emin misin? Randevu takvimden kaldırılacak.',
                          [
                            { text: 'Vazgeç', style: 'cancel' },
                            {
                              text: 'Randevuyu İptal Et',
                              style: 'destructive',
                              onPress: async () => {
                                try {
                                  await api.put(`/api/appointments/${appt.id}/cancel`, {
                                    cancellationReason: 'İşletme iptali',
                                  });
                                  Toast.show({ type: 'info', text1: 'Randevu iptal edildi' });
                                  detailSheetRef.current?.close();
                                  void queryClient.invalidateQueries();
                                } catch {
                                  Toast.show({ type: 'error', text1: 'İşlem başarısız' });
                                }
                              },
                            },
                          ],
                        );
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: colors.error }]}>İptal</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* AYNI SAATE İKİNCİ RANDEVU
                  Takvimde bu saat kartla kaplı olduğu için oraya dokunmak hep
                  bu detayı açıyor; boş alan kalmadığından yeni randevu
                  eklenemiyordu. Buradan form o personel ve o saatle,
                  çakışma izni açık olarak doğrudan açılır — saat sheet
                  içinden 9:45 gibi bir ara saate de çekilebilir. */}
              {canOverlap && canCreateAppointment &&
                !['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS'].includes(appt.status) && (
                  <SheetTouchableOpacity
                    style={styles.addOverlapBtn}
                    onPress={() => {
                      detailSheetRef.current?.close();
                      setTimeout(() => {
                        openManualSheet(istanbulTime(start), appt.staff.id);
                        setManualAllowOverlap(true);
                      }, 250);
                    }}
                    activeOpacity={0.8}
                  >
                    <Feather name="plus" size={15} color={colors.primary} />
                    <Text style={styles.addOverlapText}>Bu saate randevu ekle</Text>
                  </SheetTouchableOpacity>
                )}

              {/* Ödeme Al / Checkout butonu — her durumda göster (iptal hariç) */}
              {!['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_BUSINESS', 'NO_SHOW'].includes(appt.status) && (
                <TouchableOpacity
                  style={styles.checkoutBtn}
                  onPress={() => {
                    detailSheetRef.current?.close();
                    const params = new URLSearchParams({
                      mode: 'new',
                      appointmentId: appt.id,
                      staffId: appt.staff.id,
                      serviceName: appointmentServiceNames(appt),
                      subtotal: String(appt.totalPrice),
                      ...(appt.customer?.id ? { customerId: appt.customer.id } : {}),
                    });
                    router.push(`/business-panel/checkout?${params.toString()}` as any);
                  }}
                  activeOpacity={0.85}
                >
                  <Feather name="credit-card" size={16} color={colors.white} />
                  <Text style={styles.checkoutBtnText}>
                    Ödeme Al · ₺{appt.totalPrice}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })()}
      </AppBottomSheet>

      {/* ── Randevu Erteleme / Aktarma Sheet ── */}
      <AppBottomSheet
        ref={rescheduleSheetRef}
        title={rescheduleMode === 'transfer' ? 'Personele Aktar' : 'Randevuyu Ertele'}
        snapPoints={['80%']}
        enablePanDownToClose={!reschedulePickerOpen}
        enableContentPanningGesture={!reschedulePickerOpen}
        enableHandlePanningGesture={!reschedulePickerOpen}
        contentScrollEnabled={!reschedulePickerOpen}
      >
        {rescheduleAppt && (
          <View>
            <Text style={styles.sheetDate}>
              {appointmentDisplayName(rescheduleAppt)} · şu an{' '}
              {format(new Date(rescheduleAppt.startTime), 'd MMMM, HH:mm', { locale: tr })}
            </Text>
            <Text style={styles.rescheduleHint}>
              {rescheduleMode === 'transfer'
                ? 'Saat, hizmet ve ücret değişmez; randevu yalnızca seçtiğin personelin üzerine geçer.'
                : 'Hizmet ve ücret değişmez; yalnızca zaman ve personel güncellenir.'}
            </Text>

            {/* Aktarmada tarih/saat DEĞİŞMEZ — alanlar hiç gösterilmez, form
                yine de randevunun kendi saatiyle dolu gider. */}
            {rescheduleMode === 'reschedule' && (
            <>
            <Text style={styles.fieldLabel}>Yeni Tarih</Text>
            <SheetTouchableOpacity
              style={styles.timePickerButton}
              onPress={() => setShowRescheduleDatePicker(true)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Yeni tarih ${format(rescheduleDate, 'd MMMM yyyy', { locale: tr })}`}
            >
              <View style={styles.timePickerIcon}>
                <Feather name="calendar" size={15} color={colors.textTertiary} />
              </View>
              <Text style={styles.timePickerValue}>
                {format(rescheduleDate, 'd MMMM yyyy, EEEE', { locale: tr })}
              </Text>
              <Feather name="chevron-down" size={18} color={colors.textTertiary} />
            </SheetTouchableOpacity>

            {showRescheduleDatePicker && Platform.OS === 'ios' && (
              <View style={styles.manualTimePickerBox}>
                <DateTimePicker
                  value={rescheduleDate}
                  mode="date"
                  display="spinner"
                  locale="tr-TR"
                  onChange={onRescheduleDatePickerChange}
                  style={styles.manualTimePicker}
                />
                <SheetTouchableOpacity
                  style={styles.pickerDoneBtn}
                  onPress={() => setShowRescheduleDatePicker(false)}
                >
                  <Text style={styles.pickerDoneText}>Tamam</Text>
                </SheetTouchableOpacity>
              </View>
            )}

            {showRescheduleDatePicker && Platform.OS !== 'ios' && (
              <DateTimePicker
                value={rescheduleDate}
                mode="date"
                display="default"
                onChange={onRescheduleDatePickerChange}
              />
            )}

            <Text style={styles.fieldLabel}>Yeni Saat</Text>
            <SheetTouchableOpacity
              style={styles.timePickerButton}
              onPress={() => setShowRescheduleTimePicker(true)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Yeni saat ${rescheduleTime}`}
            >
              <View style={styles.timePickerIcon}>
                <Feather name="clock" size={15} color={colors.textTertiary} />
              </View>
              <Text style={styles.timePickerValue}>{rescheduleTime}</Text>
              <Feather name="chevron-down" size={18} color={colors.textTertiary} />
            </SheetTouchableOpacity>

            {showRescheduleTimePicker && Platform.OS === 'ios' && (
              <View style={styles.manualTimePickerBox}>
                <DateTimePicker
                  value={timeToPickerDate(rescheduleTime)}
                  mode="time"
                  display="spinner"
                  minuteInterval={5}
                  locale="tr-TR"
                  onChange={onRescheduleTimePickerChange}
                  style={styles.manualTimePicker}
                />
                <SheetTouchableOpacity
                  style={styles.pickerDoneBtn}
                  onPress={() => setShowRescheduleTimePicker(false)}
                >
                  <Text style={styles.pickerDoneText}>Tamam</Text>
                </SheetTouchableOpacity>
              </View>
            )}

            {showRescheduleTimePicker && Platform.OS !== 'ios' && (
              <DateTimePicker
                value={timeToPickerDate(rescheduleTime)}
                mode="time"
                display="default"
                minuteInterval={5}
                is24Hour
                onChange={onRescheduleTimePickerChange}
              />
            )}
            </>
            )}

            {/* Personel seçimi yetkiye bağlı: yetkisi olmayan biri şeridi
                görmemeli, sunucu zaten 403 dönerdi. */}
            {(canTransfer || rescheduleMode === 'transfer') && (
            <>
            <Text style={styles.fieldLabel}>Personel</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectorStrip}>
              {(staffList ?? []).map((s) => {
                const chipColor = staffColorMap[s.id] ?? colors.primary;
                const isSelected = rescheduleStaffId === s.id;
                return (
                  <SheetTouchableOpacity
                    key={s.id}
                    style={[
                      styles.selectorChip,
                      isSelected && styles.selectorChipActive,
                      isSelected && { backgroundColor: chipColor, borderColor: chipColor },
                    ]}
                    onPress={() => setRescheduleStaffId(s.id)}
                  >
                    <View style={[styles.selectorChipDot, { backgroundColor: isSelected ? '#fff' : chipColor }]} />
                    <Text style={[styles.selectorChipText, isSelected && { color: colors.white }]}>
                      {s.firstName} {s.lastName}
                    </Text>
                    {isSelected && <Feather name="check-circle" size={15} color={colors.white} />}
                  </SheetTouchableOpacity>
                );
              })}
            </ScrollView>
            </>
            )}

            <Button
              title={rescheduleMode === 'transfer' ? 'Personele Aktar' : 'Randevuyu Ertele'}
              onPress={() => void handleReschedule()}
              loading={rescheduling}
              fullWidth
              style={{ marginTop: spacing[4] }}
            />
          </View>
        )}
      </AppBottomSheet>

      {/* ── Hangi cihaz takvimine eklensin? ──
          Bağlantı ayarları (Google / Apple / otomatik senkron) Entegrasyonlar
          ekranına taşındı; burada yalnızca aktarım hedefi seçilir. */}
      <AppBottomSheet
        ref={calendarSheetRef}
        title="Hangi takvime eklensin?"
        snapPoints={['60%']}
      >
        <Text style={styles.calHint}>
          Randevularını eklemek istediğin cihaz takvimini seç.
        </Text>
        {calendarChoices.map((c) => (
          <TouchableOpacity
            key={c.id}
            style={styles.calChoiceRow}
            onPress={() => void doExportToCalendar(c.id)}
            activeOpacity={0.7}
          >
            <View style={[styles.calChoiceDot, { backgroundColor: c.color ?? colors.primary }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.calChoiceTitle} numberOfLines={1}>{c.title}</Text>
              <Text style={styles.calChoiceSource} numberOfLines={2}>{c.source}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ))}
      </AppBottomSheet>
      {/* ── Hizmet seçim modalı ──
          Bottom sheet ÜSTÜNDE ayrı bir katman: sheet içinde ikinci bir
          kaydırılabilir liste açmak, iç içe kaydırma yüzünden formu
          kaydırmaya çalışan kullanıcının seçimini kaydırıyordu. */}
      <Modal
        visible={serviceModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setServiceModalOpen(false)}
      >
        <View style={styles.svcModalBackdrop}>
          <View style={[styles.svcModalCard, { paddingBottom: insets.bottom + spacing[4] }]}>
            <View style={styles.svcModalHeader}>
              <Text style={styles.svcModalTitle}>Hizmet seç</Text>
              <TouchableOpacity onPress={() => setServiceModalOpen(false)} hitSlop={10}>
                <Feather name="x" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.svcModalHint}>
              En fazla {MAX_MANUAL_SERVICES} hizmet seçebilirsin; süre ve fiyat toplanır. İlk
              seçtiğin ana hizmet olur.
            </Text>

            <ScrollView style={styles.svcModalList} showsVerticalScrollIndicator={false}>
              {activeServices.map((s) => {
                const order = manualServiceIds.indexOf(s.id);
                const isSelected = order >= 0;
                return (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.serviceRow, isSelected && styles.serviceRowActive]}
                    onPress={() => toggleManualService(s.id)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.serviceName, isSelected && { color: colors.primary }]}>
                        {s.name}
                      </Text>
                      <Text style={styles.serviceMeta}>
                        {s.durationMinutes} dk · ₺{s.price}
                        {s.maxPrice != null && s.maxPrice !== s.price ? ` – ₺${s.maxPrice}` : ''}
                      </Text>
                    </View>
                    {/* Sira numarasi: hangi hizmetin BIRINCIL oldugu gorunsun. */}
                    {isSelected && (
                      <View style={styles.svcOrderBadge}>
                        <Text style={styles.svcOrderBadgeText}>{order + 1}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
              {activeServices.length === 0 && (
                <Text style={styles.svcModalEmpty}>
                  {manualStaffId
                    ? 'Bu personele tanımlı aktif hizmet yok.'
                    : 'Tanımlı aktif hizmet yok.'}
                </Text>
              )}
            </ScrollView>

            <View style={styles.svcModalFooter}>
              <Text style={styles.svcModalTotal}>
                {selectedServices.length === 0
                  ? 'Hizmet seçilmedi'
                  : `${selectedServices.length} hizmet · ${selectedServicesTotals.duration} dk · ₺${selectedServicesTotals.price}`}
              </Text>
              <Button
                title="Tamam"
                onPress={() => setServiceModalOpen(false)}
                disabled={selectedServices.length === 0}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Takvim Ayarları Modal (Ufak & Ekran Ortası) ── */}
      <Modal
        visible={settingsModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setSettingsModalOpen(false)}
        >
          <View
            style={styles.settingsModalCard}
            onStartShouldSetResponder={() => true}
          >
            {/* Header */}
            <View style={styles.settingsModalHeader}>
              <View style={styles.settingsModalTitleRow}>
                <View style={styles.settingsModalIconBox}>
                  <Feather name="sliders" size={15} color={colors.primary} />
                </View>
                <Text style={styles.settingsModalTitle}>Takvim Ayarları</Text>
              </View>
              <TouchableOpacity
                onPress={() => setSettingsModalOpen(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.settingsModalCloseBtn}
              >
                <Feather name="x" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            {/* 1. Zaman Aralığı */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionLabel}>Zaman Aralığı</Text>
              <View style={styles.optionsRow}>
                {([15, 30, 45, 60] as CalendarInterval[]).map((val) => {
                  const isSelected = tempInterval === val;
                  return (
                    <TouchableOpacity
                      key={val}
                      style={[
                        styles.optionChip,
                        isSelected && styles.optionChipActive,
                      ]}
                      onPress={() => setTempInterval(val)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.optionChipText,
                          isSelected && styles.optionChipTextActive,
                        ]}
                      >
                        {val} dk
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 2. Grid Boyutu */}
            <View style={styles.settingsSection}>
              <Text style={styles.settingsSectionLabel}>Grid Boyutu</Text>
              <View style={styles.optionsRow}>
                {[
                  { id: 'compact', label: 'Kompakt' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'spacious', label: 'Geniş' },
                ].map((item) => {
                  const isSelected = tempGridSize === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.optionChip,
                        isSelected && styles.optionChipActive,
                      ]}
                      onPress={() => setTempGridSize(item.id as CalendarGridSize)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.optionChipText,
                          isSelected && styles.optionChipTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Kaydet Butonu */}
            <Button
              title="Kaydet"
              onPress={handleSaveSettings}
              style={{ marginTop: spacing[2] }}
            />

            {/* Entegrasyonlar bağlantısı */}
            <TouchableOpacity
              style={styles.settingsIntegrationsLink}
              onPress={() => {
                setSettingsModalOpen(false);
                router.push('/business-panel/entegrasyonlar');
              }}
            >
              <Text style={styles.settingsIntegrationsText}>
                Senkronizasyon & Entegrasyonlar →
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },

  // ── Top bar ──
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[2],
    paddingTop: spacing[3],
    paddingBottom: spacing[2],
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderColor: colors.border + '30',
    gap: spacing[1],
  },
  navArrow: {
    width: 32,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  monthTitle: {
    flex: 1,
    minWidth: 72,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  todayBtn: {
    paddingHorizontal: spacing[3],
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing[3],
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.primary + '12',
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  syncBtnText: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },
  calendarTargetBtn: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.primary + '12',
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  todayBtnText: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },

  // ── Day strip ──
  dayStripWrapper: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderColor: colors.border + '30',
  },
  dayStripContent: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  dayCell: {
    width: 44,
    alignItems: 'center',
    marginHorizontal: 3,
  },
  dayName: {
    fontSize: 10,
    color: colors.textTertiary,
    fontWeight: fontWeight.medium as any,
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  dayNameToday: { color: colors.primary },
  dayNameSelected: { color: colors.primary },
  dayNumCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumCircleSelected: {
    backgroundColor: colors.primary,
  },
  dayNumCircleToday: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  dayNum: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  dayNumSelected: { color: colors.white },
  dayNumToday: { color: colors.primary },

  // ── Date bar ──
  dateBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border + '30',
  },
  dateLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
    textTransform: 'capitalize',
  },
  apptCountPill: {
    backgroundColor: colors.border + '44',
    paddingHorizontal: spacing[3],
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  apptCountText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    fontWeight: fontWeight.medium as any,
  },

  // ── Grid ──
  gridScroll: { flex: 1, backgroundColor: colors.white },

  // Time gutter
  timeGutter: {
    width: TIME_GUTTER_W,
    backgroundColor: colors.white,
    borderRightWidth: 1,
    borderColor: colors.border + '40',
    zIndex: 2,
  },
  hourLabel: {
    position: 'absolute',
    right: 8,
    fontSize: 10,
    color: colors.textTertiary,
    fontWeight: fontWeight.medium as any,
  },
  hourLabelBold: {
    color: colors.textSecondary,
    fontWeight: fontWeight.semibold as any,
  },
  nowGutterBadge: {
    position: 'absolute',
    right: 4,
    backgroundColor: '#ef4444',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  nowGutterText: {
    fontSize: 9,
    color: '#fff',
    fontWeight: fontWeight.bold as any,
  },

  // Staff header row
  staffHeaderRow: {
    flexDirection: 'row',
    height: STAFF_HEADER_H,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderColor: colors.border + '40',
  },
  staffColHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing[2],
    gap: 3,
  },
  staffColHeaderActive: {
    backgroundColor: colors.primary + '0b',
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
  },
  staffAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  staffAvatarActive: {
    borderWidth: 2,
    borderColor: colors.white,
  },
  staffSelectedBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary + '35',
  },
  staffAvatarText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: fontWeight.bold as any,
  },
  staffColName: {
    fontSize: 11,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
    textAlign: 'center',
    maxWidth: COLUMN_W - 12,
  },
  staffColNameActive: {
    color: colors.primary,
    fontWeight: fontWeight.bold as any,
  },
  staffColCount: {
    fontSize: 9,
    color: colors.textTertiary,
  },
  staffColNameOff: {
    textDecorationLine: 'line-through',
    color: colors.textTertiary,
  },
  staffColOff: {
    fontSize: 9,
    fontWeight: fontWeight.bold as any,
    color: '#b45309',
    letterSpacing: 0.5,
  },
  offOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(113,127,121,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  partialOffBlock: {
    position: 'absolute',
    left: 2,
    right: 2,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(113,127,121,0.22)',
    borderLeftWidth: 3,
    borderLeftColor: 'rgba(113,127,121,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  partialOffText: {
    fontSize: 9,
    fontWeight: fontWeight.bold as any,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  offOverlayText: {
    color: colors.textTertiary,
    fontSize: 12,
    fontWeight: fontWeight.bold as any,
    letterSpacing: 2,
    transform: [{ rotate: '-90deg' }],
  },

  // Staff column
  staffColumn: {
    width: COLUMN_W,
    position: 'relative',
  },
  staffColumnBorder: {
    borderLeftWidth: 1,
    borderColor: colors.border + '44',
  },

  // Grid lines
  gridLine: {
    position: 'absolute',
    left: 0,
    height: 1,
  },
  gridLineHour: { backgroundColor: colors.border + '60' },
  gridLineHalf: { backgroundColor: colors.border + '20' },

  // Now line
  nowLine: {
    position: 'absolute',
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 10,
  },
  nowCircle: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ef4444',
    marginLeft: -5,
    ...Platform.select({
      ios: { shadowColor: '#ef4444', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 4 },
      android: { elevation: 3 },
    }),
  },
  nowBar: {
    height: 1.5,
    backgroundColor: '#ef4444',
    opacity: 0.75,
  },

  // Appointment cards (Booksy style: light tint background, colored left border)
  apptCard: {
    position: 'absolute',
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2 },
      android: { elevation: 1 },
    }),
  },
  apptCardCancelled: {
    fontSize: 8,
    color: colors.textTertiary,
    lineHeight: 11,
    marginBottom: 1,
  },
  apptCardCompletedBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  apptCardNoteBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  apptCardName: {
    fontSize: 10,
    fontWeight: fontWeight.semibold as any,
    lineHeight: 13,
  },
  apptCardService: {
    fontSize: 9,
    color: colors.textSecondary,
    lineHeight: 12,
    marginTop: 1,
  },
  apptCardTime: {
    fontSize: 9,
    color: colors.textTertiary,
    lineHeight: 12,
    marginTop: 1,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing[8],
    paddingHorizontal: spacing[6],
    marginTop: STAFF_HEADER_H,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[3],
  },
  emptyTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold as any,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: spacing[1],
  },

  // Extended FAB (pill biçimli, ikon + yazı)
  fab: {
    position: 'absolute',
    right: spacing[5],
    bottom: spacing[6],
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...Platform.select({
      ios: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 8 },
      android: { elevation: 6 },
    }),
  },
  fabLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.white,
    letterSpacing: 0.2,
  },

  // ── Sheets ──
  sheetDate: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[4],
    textTransform: 'capitalize',
  },
  // Takvim seçici
  calHint: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[4],
    lineHeight: 20,
  },
  calChoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border + '55',
    backgroundColor: colors.surface,
    marginBottom: spacing[2],
  },
  calChoiceRowDisabled: {
    backgroundColor: colors.surface,
    opacity: 0.82,
  },
  calChoiceDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  calChoiceIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calChoiceTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  calTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  connectedBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.primary + '20',
  },
  connectedBadgeText: {
    fontSize: 9,
    color: colors.primary,
    fontWeight: fontWeight.bold as any,
  },
  connectBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: '#4285F422',
  },
  connectBadgeText: {
    fontSize: 9,
    color: '#2563EB',
    fontWeight: fontWeight.bold as any,
  },
  calChoiceSource: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: 1,
  },
  fieldLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
    marginBottom: spacing[2],
    marginTop: spacing[3],
  },
  rescheduleHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    lineHeight: 18,
  },
  timePickerButton: {
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border + '60',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  timePickerIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timePickerValue: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.semibold as any,
  },
  manualTimePickerBox: {
    marginTop: spacing[2],
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border + '45',
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  manualTimePicker: {
    alignSelf: 'stretch',
  },
  pickerDoneBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  pickerDoneText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.bold as any,
  },
  // Customer search & dropdown
  customerSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border + '60',
    height: 44,
    marginBottom: spacing[1],
  },
  customerSearchInput: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  customerDropdown: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border + '40',
    marginTop: 4,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  customerDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '20',
  },
  customerDropdownAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary + '18',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerDropdownInitials: {
    fontSize: 11,
    fontWeight: fontWeight.bold as any,
    color: colors.primary,
  },
  customerDropdownName: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.semibold as any,
  },
  customerDropdownPhone: {
    fontSize: 11,
    color: colors.textTertiary,
    marginTop: 1,
  },
  appUserBadge: {
    backgroundColor: '#10b98122',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  appUserBadgeText: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: fontWeight.bold as any,
  },
  selectedCustomerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primary + '15',
    borderWidth: 1,
    borderColor: colors.primary + '40',
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing[1],
  },
  selectedCustomerText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },
  noMatchHint: {
    fontSize: 11,
    color: colors.textTertiary,
    fontStyle: 'italic',
    marginTop: 4,
    paddingHorizontal: 4,
  },

  selectorStrip: { maxHeight: 48, marginBottom: spacing[2] },
  selectorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
  },
  selectorChipActive: {
    borderWidth: 2,
    paddingHorizontal: spacing[3],
  },
  selectorChipDot: { width: 8, height: 8, borderRadius: 4 },
  selectorChipText: { fontSize: fontSize.sm, color: colors.textPrimary },
  /** Sheet icindeki hizmet secim butonu — liste degil tek satir. */
  servicePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    minHeight: 56,
  },
  servicePickerPlaceholder: { fontSize: fontSize.sm, color: colors.textTertiary },
  servicePickerValue: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium as any,
    color: colors.textPrimary,
  },
  servicePickerMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  svcModalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  svcModalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    maxHeight: '85%',
  },
  svcModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[1],
  },
  svcModalTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold as any,
    color: colors.textPrimary,
  },
  svcModalHint: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginBottom: spacing[3],
    lineHeight: 18,
  },
  // flexShrink RN'de varsayilan 0: karti asan liste kirpilir ama kaydirilamaz.
  // Kartin maxHeight'i icinde kuculebilsin diye acikca veriliyor.
  svcModalList: { flexGrow: 0, flexShrink: 1 },
  svcModalEmpty: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    textAlign: 'center',
    paddingVertical: spacing[6],
  },
  svcModalFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing[3],
    marginTop: spacing[2],
    gap: spacing[3],
  },
  svcModalTotal: { fontSize: fontSize.sm, color: colors.textSecondary },
  svcOrderBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svcOrderBadgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold as any,
    color: colors.white,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing[3],
    borderRadius: radius.md,
    marginBottom: spacing[1],
    backgroundColor: colors.surface,
  },
  serviceRowActive: { backgroundColor: colors.primaryLight + '44' },
  serviceName: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textPrimary },
  serviceMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

  // Detail sheet
  detailAccent: { height: 4, borderRadius: 2, marginBottom: spacing[4] },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: spacing[2],
  },
  detailHeaderNameCol: {
    flex: 1,
  },
  detailName: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold as any,
    color: colors.textPrimary,
  },
  detailPhone: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  callCustomerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10b981',
    paddingHorizontal: spacing[3],
    paddingVertical: 7,
    borderRadius: radius.full,
  },
  callCustomerBtnText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold as any,
    color: '#ffffff',
  },
  detailService: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[4],
  },
  detailInfo: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing[3],
    gap: spacing[2],
    marginBottom: spacing[3],
  },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  detailIcon: { fontSize: 14, width: 20 },
  detailText: { fontSize: fontSize.sm, color: colors.textPrimary },
  // Müşteri notu: bilgi kutusundan ayrı dursun, gözden kaçmasın.
  detailNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    backgroundColor: colors.primaryLight + '55',
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing[3],
    marginBottom: spacing[3],
  },
  detailNoteLabel: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    fontWeight: fontWeight.semibold as any,
    marginBottom: 2,
  },
  detailNoteText: { fontSize: fontSize.sm, color: colors.textPrimary, lineHeight: 20 },
  // Çakışma anahtarı: kutucuk + açıklama. Switch yerine dokunulabilir satır,
  // sheet içinde Switch'in ilk dokunuşu yutulabiliyor.
  overlapRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    marginTop: spacing[4],
    padding: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  overlapCheck: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  overlapCheckOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  overlapTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  overlapHint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2, lineHeight: 16 },

  addOverlapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    marginTop: spacing[3],
  },
  addOverlapText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.primary },

  detailBadgeRow: { marginBottom: spacing[4] },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  actionBtn: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  // Cerceve stili artik TUM eylem butonlarinda: dolgu yok, kimlik kenarlik ve
  // yazi renginde. Rengi cagiran veriyor, varsayilan iptalin kirmizisi.
  actionBtnOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  actionBtnText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    // Rengi her buton kendi kenarligiyla ayni veriyor; dolgu kalmadigi icin
    // beyaz yazi gorunmez olurdu.
    color: colors.textPrimary,
  },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: spacing[3],
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    ...Platform.select({
      ios: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  checkoutBtnText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold as any,
    color: colors.white,
  },

  // ── Takvim Ayarları Modal (ufak, ekran ortası) ──
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[4],
  },
  settingsModalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing[4],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
    borderWidth: 1,
    borderColor: colors.border + '30',
  },
  settingsModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[3],
    paddingBottom: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '25',
  },
  settingsModalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  settingsModalIconBox: {
    width: 28,
    height: 28,
    borderRadius: radius.md,
    backgroundColor: colors.primary + '14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsModalTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold as any,
    color: colors.textPrimary,
  },
  settingsModalCloseBtn: {
    padding: 4,
  },
  settingsSection: {
    marginBottom: spacing[3],
  },
  settingsSectionLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold as any,
    color: colors.textSecondary,
    marginBottom: spacing[2],
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  optionsRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  optionChip: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 2,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  optionChipText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  optionChipTextActive: {
    color: colors.white,
  },
  settingsIntegrationsLink: {
    marginTop: spacing[2],
    alignItems: 'center',
    paddingVertical: 4,
  },
  settingsIntegrationsText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    textDecorationLine: 'underline',
  },
});
