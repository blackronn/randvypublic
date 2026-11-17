/**
 * "Bugün" Ekranı — Randvy Business Panel
 *
 * Yenilenmiş tasarım:
 *  • Üst marka başlığı (randvy İŞLETME, bildirim zili, Demo / Canlı mod geçişi)
 *  • 4'lü entegre özet çubuğu (Bugün, Bekleyen [dot], Kazanılan, Sıradaki)
 *  • Bekleyen randevu acil uyarı şeridi (İncele >)
 *  • 3'lü segment sekmesi (Tümü, Yaklaşan, Tamamlanan) + açıklama ipucu
 *  • "Tamamlanan" sekmesinde dönem filtreleri (3 gün, 1 hafta, 1 ay, 3 ay) ve toplam ciro kartları
 *  • "Şimdi · HH:mm" canlı zaman çizgisi (geçmiş ile gelecek arasına)
 *  • Randevu kartları: Sol renk çizgisi, saat/süre, müşteri adı, servis, personel,
 *    "Sıradaki" ve "Şu an" rozetleri, durum hapı
 *  • Karta dokununca açılan hızlı aksiyonlar: 📞 Ara, ✓ Onayla, ✕ Reddet, ✓ Tamamlandı
 *  • "+ Yeni" → takvim sekmesinde boş randevu oluşturma formunu açar
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Animated,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { format, differenceInMinutes } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';

import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERM } from '@/constants/permissions';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import type { PanelAppointment } from '@/types/business-panel';
import {
  appointmentDisplayName as apptName,
  appointmentDurationMinutes,
  appointmentServiceNames,
} from '@/utils/appointment-display';
import { istanbulDateKey, istanbulMinutesOfDay, istanbulTime } from '@/utils/date';

// ─── Sabitler & Tipler ────────────────────────────────────────────────────────
type TabKey = 'all' | 'today' | 'done';
type PeriodKey = 3 | 7 | 30 | 90;

interface DisplayAppointment {
  id: string | number;
  dayOffset: number; // 0: bugün, 1: yarın, -1: dün vs.
  dateStr: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  startMins: number; // 0-1440
  durationMins: number;
  customerName: string;
  customerPhone?: string;
  serviceName: string;
  staffName: string;
  staffColor: string;
  price: number;
  status: 'upcoming' | 'pending' | 'done' | 'cancelled';
  originalItem?: PanelAppointment;
}

/**
 * Yeşil başlık gradyanı.
 *
 * Üst renk durum çubuğu şeridine de boyanıyor (bkz. business-panel/index.tsx →
 * PANEL_STATUS_BAR), o yüzden dışa açık: iki yerde elle yazılsa biri
 * değiştiğinde çubukla başlık arasında görünür bir dikiş kalırdı.
 */
export const TODAY_HEADER_GRADIENT = ['#0a6b49', '#083a2a'] as const;

const STAFF_PALETTE: Record<string, string> = {
  Yusuf: '#0c8a5c',
  Emir: '#3b82f6',
  Ahmet: '#8b5cf6',
  Mehmet: '#f59e0b',
  Default: '#0c8a5c',
};

const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string }> = [
  { key: 3, label: 'Son 3 gün' },
  { key: 7, label: '1 hafta' },
  { key: 30, label: '1 ay' },
  { key: 90, label: '3 ay' },
];

/** "Tümü" sekmesinin ileriye baktığı pencere. */
const FUTURE_WINDOW_DAYS = 30;

/** Onay kuyruğunun ileriye baktığı pencere. */
const PENDING_WINDOW_DAYS = 90;

/** YYYY-MM-DD anahtarına gün ekler/çıkarır (İstanbul takvim günü mantığı). */
function addIsoDays(dateKey: string, days: number): string {
  const d = new Date(dateKey + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ─── Yardımcı Fonksiyonlar ────────────────────────────────────────────────────
function formatTL(num: number): string {
  return '₺' + Number(num || 0).toLocaleString('tr-TR');
}

function getDayHeaderInfo(dateStr: string, dayOffset?: number): { title: string; subtitle: string } {
  try {
    const d = new Date(dateStr + 'T12:00:00');
    const dayName = format(d, 'EEEE', { locale: tr });
    const formattedDate = format(d, 'd MMMM', { locale: tr });

    if (dayOffset === 0) {
      return { title: 'Bugün', subtitle: `${formattedDate} ${dayName}` };
    }
    if (dayOffset === 1) {
      return { title: 'Yarın', subtitle: `${formattedDate} ${dayName}` };
    }
    if (dayOffset === -1) {
      return { title: 'Dün', subtitle: `${formattedDate} ${dayName}` };
    }
    return { title: dayName, subtitle: formattedDate };
  } catch {
    return { title: dateStr, subtitle: '' };
  }
}

// ─── Ana Ekran Bileşeni ───────────────────────────────────────────────────────
export default function TodayScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();

  // İşletme bilgisi ve yetkiler
  const { business, refetch: rBusiness } = useOwnedBusiness();
  const businessId = business?.id;
  const businessName = business?.name || 'Randvy İşletme';

  const perm = useMyPermissions();
  const seesAllAppointments = perm.has(PERM.APPOINTMENTS_VIEW_ALL);
  // Randevu ACMA ayri bir yetki (takvimdeki FAB ile ayni kural).
  const canCreateAppointment = perm.has(PERM.APPOINTMENTS_CREATE_OWN);

  // Sekmeler & Filtreler
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [period, setPeriod] = useState<PeriodKey>(3);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | number | null>(null);
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Canlı saat takipçisi
  // Randevu saatleri İstanbul duvar saatiyle çiziliyor (istanbulTime); "şimdi"
  // de aynı dilimden okunmalı, yoksa cihaz dilimi farklı olduğunda "Şu an" /
  // "Sıradaki" rozetleri ve Şimdi çizgisi kayar.
  const [currentMinutes, setCurrentMinutes] = useState(() => istanbulMinutesOfDay(new Date()));

  useEffect(() => {
    const id = setInterval(() => {
      setCurrentMinutes(istanbulMinutesOfDay(new Date()));
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // ── Gerçek API Sorguları ────────────────────────────────────────────────────
  // Sekmeler üç ayrı tarih penceresine bakıyor, o yüzden üç sorgu:
  //  • upcoming : bugün → +FUTURE_WINDOW_DAYS   ("Tümü", "Yaklaşan", bugünün cirosu)
  //  • pending  : bugün → +PENDING_WINDOW_DAYS  (onay kuyruğu — bugünden başlar;
  //               yoksa geçmiş pending sayaca giriyor ama listede çıkmıyordu)
  //  • history  : bugün-period → bugün          ("Tamamlanan", dönem çipi başına)
  // Sunucu dateFrom/dateTo'yu İstanbul günü olarak kesiyor (getIstanbulDateRange).
  const todayIso = istanbulDateKey(new Date());
  const futureIso = addIsoDays(todayIso, FUTURE_WINDOW_DAYS);
  const pendingToIso = addIsoDays(todayIso, PENDING_WINDOW_DAYS);
  const historyFromIso = addIsoDays(todayIso, -period);
  const dashboardScope = seesAllAppointments ? 'business' : 'mine';
  const mineQuery = seesAllAppointments ? '' : '&mine=true';

  const {
    data: upcomingData,
    isLoading: upcomingLoading,
    refetch: rUpcoming,
  } = useApiQuery<{ items: PanelAppointment[] }>(
    ['biz-upcoming', businessId, todayIso, futureIso, dashboardScope],
    `/api/businesses/${businessId}/appointments?dateFrom=${todayIso}&dateTo=${futureIso}&limit=300${mineQuery}`,
    { enabled: !!businessId, refetchInterval: 60_000 },
  );

  const { data: pendingData, refetch: rPending } = useApiQuery<{ items: PanelAppointment[] }>(
    ['biz-pending', businessId, todayIso, pendingToIso, dashboardScope],
    `/api/businesses/${businessId}/appointments?status=PENDING&dateFrom=${todayIso}&dateTo=${pendingToIso}&limit=100${mineQuery}`,
    { enabled: !!businessId },
  );

  const {
    data: historyData,
    isLoading: historyLoading,
    refetch: rHistory,
  } = useApiQuery<{ items: PanelAppointment[] }>(
    ['biz-history', businessId, historyFromIso, todayIso, dashboardScope],
    `/api/businesses/${businessId}/appointments?dateFrom=${historyFromIso}&dateTo=${todayIso}&limit=300${mineQuery}`,
    // Sekmeye girilmeden de çekiyoruz: 'Tamamlanan' sekme rozeti her sekmede
    // görünüyor, 0 gösterip sonra zıplamasın. Varsayılan dönem 3 gün, ucuz.
    { enabled: !!businessId },
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([rBusiness(), rUpcoming(), rPending(), rHistory()]);
    setRefreshing(false);
  }, [rBusiness, rUpcoming, rPending, rHistory]);

  // ── Verilerin Ortak Formata Dönüştürülmesi ───────────────────────────────────
  const appointments: DisplayAppointment[] = useMemo(() => {
    // Üç pencere bugünde kesişiyor; ID'ye göre tekilleştir.
    const idMap = new Map<string, PanelAppointment>();
    (historyData?.items ?? []).forEach((it) => idMap.set(it.id, it));
    (upcomingData?.items ?? []).forEach((it) => idMap.set(it.id, it));
    (pendingData?.items ?? []).forEach((it) => idMap.set(it.id, it));

    const all = Array.from(idMap.values());
    // Gün kovaları da İstanbul gününe göre; sunucu aralıkları öyle kesiyor.
    const nowIso = istanbulDateKey(new Date());

    return all.map((ap) => {
      const apDateIso = istanbulDateKey(ap.startTime);
      const timeStr = istanbulTime(ap.startTime);
      const [h, m] = timeStr.split(':').map(Number);
      const startM = (h || 0) * 60 + (m || 0);

      // Gün farkı
      const diffDays = Math.round(
        (new Date(apDateIso).getTime() - new Date(nowIso).getTime()) / (1000 * 3600 * 24),
      );

      let st: DisplayAppointment['status'] = 'upcoming';
      const rawStatus = ap.status as string;
      if (rawStatus === 'PENDING') {
        st = 'pending';
      } else if (rawStatus === 'CHECKED_OUT' || rawStatus === 'COMPLETED') {
        st = 'done';
      } else if (
        rawStatus === 'CANCELLED_BY_CUSTOMER' ||
        rawStatus === 'CANCELLED_BY_BUSINESS' ||
        rawStatus === 'CANCELLED' ||
        rawStatus === 'NO_SHOW'
      ) {
        st = 'cancelled';
      } else {
        st = 'upcoming';
      }

      const sName = ap.staff ? `${ap.staff.firstName} ${ap.staff.lastName}`.trim() : 'Personel';
      const color = ap.staff?.color || STAFF_PALETTE[ap.staff?.firstName || ''] || '#0c8a5c';
      const phone = ap.customer?.phone || ap.manualCustomer?.phone || (ap as any).user?.phone || undefined;

      return {
        id: ap.id,
        dayOffset: diffDays,
        dateStr: apDateIso,
        startTime: timeStr,
        startMins: startM,
        durationMins: appointmentDurationMinutes(ap) || 30,
        customerName: apptName(ap),
        customerPhone: phone,
        serviceName: appointmentServiceNames(ap, ' + ') || 'Hizmet',
        staffName: sName,
        staffColor: color,
        price: ap.totalPrice || 0,
        status: st,
        originalItem: ap,
      };
    });
  }, [upcomingData, pendingData, historyData]);

  // ── İstatistikler & Özet Sayılar ─────────────────────────────────────────────
  const todayAppts = useMemo(
    () => appointments.filter((a) => a.dayOffset === 0 && a.status !== 'cancelled'),
    [appointments],
  );

  const pendingList = useMemo(
    () => appointments.filter((a) => a.status === 'pending'),
    [appointments],
  );

  const earnedRevenue = useMemo(() => {
    return todayAppts
      .filter((a) => a.status === 'done')
      .reduce((sum, a) => sum + a.price, 0);
  }, [todayAppts]);

  // Sıradaki randevu (bugün henüz başlamamış veya en yakın sıradaki)
  const nextAppt = useMemo(() => {
    const upcomingToday = todayAppts
      .filter((a) => (a.status === 'upcoming' || a.status === 'pending') && a.startMins > currentMinutes)
      .sort((a, b) => a.startMins - b.startMins);
    return upcomingToday[0] || null;
  }, [todayAppts, currentMinutes]);

  // Sekmelere göre filtreleme
  const activeFutureAppts = useMemo(() => {
    return appointments
      .filter((a) => {
        if (a.status !== 'upcoming' && a.status !== 'pending') return false;
        if (a.dayOffset > 0) return true;
        if (a.dayOffset === 0) return a.startMins + a.durationMins > currentMinutes;
        return false;
      })
      .sort((a, b) => a.dayOffset - b.dayOffset || a.startMins - b.startMins);
  }, [appointments, currentMinutes]);

  const todayRemainingAppts = useMemo(() => {
    return activeFutureAppts.filter((a) => a.dayOffset === 0);
  }, [activeFutureAppts]);

  const completedAppts = useMemo(() => {
    return appointments
      .filter((a) => a.status === 'done' && a.dayOffset <= 0 && a.dayOffset >= -period)
      .sort((a, b) => b.dayOffset - a.dayOffset || b.startMins - a.startMins);
  }, [appointments, period]);

  const doneRevenue = useMemo(() => {
    return completedAppts.reduce((sum, a) => sum + a.price, 0);
  }, [completedAppts]);

  // Görüntülenecek liste
  let displayList = activeTab === 'all'
    ? activeFutureAppts
    : activeTab === 'today'
    ? todayRemainingAppts
    : completedAppts;

  if (activeTab === 'all' && pendingOnly) {
    displayList = displayList.filter((a) => a.status === 'pending');
  }

  // Gruplama (gün bazlı)
  const groupedByDay = useMemo(() => {
    const groups: Array<{
      dateStr: string;
      dayOffset: number;
      header: { title: string; subtitle: string };
      items: DisplayAppointment[];
      meta: string;
    }> = [];

    displayList.forEach((item) => {
      let g = groups.find((grp) => grp.dateStr === item.dateStr);
      if (!g) {
        g = {
          dateStr: item.dateStr,
          dayOffset: item.dayOffset,
          header: getDayHeaderInfo(item.dateStr, item.dayOffset),
          items: [],
          meta: '',
        };
        groups.push(g);
      }
      g.items.push(item);
    });

    groups.forEach((g) => {
      if (activeTab === 'done') {
        const total = g.items.reduce((s, it) => s + it.price, 0);
        g.meta = `${g.items.length} · ${formatTL(total)}`;
      } else {
        g.meta = `${g.items.length} randevu`;
      }
    });

    return groups;
  }, [displayList, activeTab]);

  // ── Hızlı İşlemler (Onayla / Reddet / Tamamla / Ara) ─────────────────────────
  const handleAction = async (item: DisplayAppointment, action: 'confirm' | 'reject' | 'complete') => {
    setActionPendingId(String(item.id));
    try {
      if (action === 'confirm') {
        await api.put(`/api/appointments/${item.id}/confirm`);
        Toast.show({ type: 'success', text1: '✓ Randevu onaylandı' });
      } else if (action === 'complete') {
        await api.put(`/api/appointments/${item.id}/complete`);
        Toast.show({ type: 'success', text1: '✓ Randevu tamamlandı olarak işaretlendi' });
      } else if (action === 'reject') {
        await api.put(`/api/appointments/${item.id}/cancel`, {
          cancellationReason: 'İşletme tarafından reddedildi',
        });
        Toast.show({ type: 'info', text1: 'Randevu reddedildi' });
      }
      setExpandedId(null);
      await Promise.all([rUpcoming(), rPending(), rHistory()]);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'İşlem başarısız',
        text2: err?.response?.data?.message || 'Lütfen tekrar deneyin',
      });
    } finally {
      setActionPendingId(null);
    }
  };

  const handleCall = (phone?: string) => {
    if (!phone) {
      Alert.alert('Telefon Bilgisi Yok', 'Bu müşteriye ait telefon numarası kayıtlı değil.');
      return;
    }
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    Linking.openURL(`tel:${cleanPhone}`).catch(() => {
      Alert.alert('Hata', 'Arama başlatılamadı.');
    });
  };

  const currentFormattedTime = istanbulTime(new Date());
  const greetingDate = format(new Date(), 'EEEE, d MMMM', { locale: tr });

  // Boş durum yerine spinner: canlı modda ilk fetch sürerken "Gelecek randevu
  // yok" yazmak yanlış bilgi.
  const isInitialLoading =
    groupedByDay.length === 0 && (upcomingLoading || (activeTab === 'done' && historyLoading));

  return (
    <View style={s.screenContainer}>
      <ScrollView
        style={s.scrollView}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />
        }
      >
        {/* ── 1. YEŞİL HEADER GRADIENT ────────────────────────────────────────── */}
        <LinearGradient
          colors={TODAY_HEADER_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={[s.headerGradient, { paddingTop: Math.max(insets.top, 16) }]}
        >
          {/* Marka & Durum Satırı */}
          <View style={s.brandRow}>
            <View style={s.logoSquare}>
              <Text style={s.logoText}>R</Text>
            </View>
            <Text style={s.brandWordmark}>randvy</Text>
            <View style={s.badgePill}>
              <Text style={s.badgeText}>İŞLETME</Text>
            </View>

            {/* Bildirim Zili */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={s.bellBtn}
              onPress={() => router.push('/notifications')}
            >
              <Feather name="bell" size={20} color="#fff" />
              {pendingList.length > 0 && <View style={s.bellDot} />}
            </TouchableOpacity>
          </View>

          {/* Tarih & Karşılama */}
          <Text style={s.dateSubtitle}>{greetingDate}</Text>
          <Text style={s.greetingTitle} numberOfLines={1}>
            İyi günler, {businessName}
          </Text>

          {/* 4'lü Özet Barı */}
          <View style={s.statBarGrid}>
            {/* Bugün */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={s.statCol}
              onPress={() => {
                setActiveTab('today');
                setPendingOnly(false);
              }}
            >
              <Text style={s.statValue}>{todayAppts.length}</Text>
              <Text style={s.statLabel}>Bugün</Text>
            </TouchableOpacity>

            {/* Bekleyen */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={[s.statCol, s.statBorderLeft]}
              onPress={() => {
                setActiveTab('all');
                setPendingOnly(true);
              }}
            >
              <View style={s.statValueWithDot}>
                <Text style={s.statValue}>{pendingList.length}</Text>
                {pendingList.length > 0 && <View style={s.amberDot} />}
              </View>
              <Text style={s.statLabel}>Bekleyen</Text>
            </TouchableOpacity>

            {/* Kazanılan */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={[s.statCol, s.statBorderLeft]}
              onPress={() => {
                setActiveTab('done');
                setPendingOnly(false);
              }}
            >
              <Text style={s.statValue}>{formatTL(earnedRevenue)}</Text>
              <Text style={s.statLabel}>Kazanılan</Text>
            </TouchableOpacity>

            {/* Sıradaki */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={[s.statCol, s.statBorderLeft]}
              onPress={() => {
                setActiveTab('today');
                setPendingOnly(false);
              }}
            >
              <Text style={s.statValue}>{nextAppt ? nextAppt.startTime : '—'}</Text>
              <Text style={s.statLabel}>Sıradaki</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* ── 2. BEKLEYEN RANDEVU UYARI ŞERİDİ ─────────────────────────────────── */}
        {pendingList.length > 0 && !(activeTab === 'all' && pendingOnly) && (
          <TouchableOpacity
            activeOpacity={0.8}
            style={s.pendingBanner}
            onPress={() => {
              setActiveTab('all');
              setPendingOnly(true);
            }}
          >
            <Feather name="clock" size={16} color="#b45309" />
            <Text style={s.pendingBannerText}>
              {pendingList.length} randevu onayınızı bekliyor
            </Text>
            <Text style={s.pendingBannerAction}>İncele</Text>
            <Feather name="chevron-right" size={16} color="#b45309" />
          </TouchableOpacity>
        )}

        {/* ── 3. BAŞLIK VE YENİ BUTONU ────────────────────────────────────────── */}
        <View style={s.mainBody}>
          <View style={s.titleRow}>
            <Text style={s.sectionTitle}>Randevularım</Text>
            {canCreateAppointment && (
              <TouchableOpacity
                activeOpacity={0.8}
                style={s.newApptButton}
                onPress={() => {
                  // Takvim sekmesine geç ve boş "Randevu Oluştur" formunu aç.
                  // Form takvimin içinde yaşıyor (openManualSheet); nonce her
                  // dokunuşta değişiyor ki ikinci kez basınca da açılsın.
                  // focusAt/focusNonce takvimi BUGUNE getirir (mevcut, denenmis
                  // yol); createNonce formu acar. Boylece kullanici takvimde
                  // baska bir gune kaydirmis olsa bile form bugun icin acilir.
                  const nonce = String(Date.now());
                  router.setParams({
                    tab: 'calendar',
                    focusAt: new Date().toISOString(),
                    focusNonce: nonce,
                    createNonce: nonce,
                  });
                }}
              >
                <Feather name="plus" size={15} color="#0c8a5c" />
                <Text style={s.newApptButtonText}>Yeni</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* ── 4. SEGMENTED TABS (Tümü, Yaklaşan, Tamamlanan) ───────────────────── */}
          <View style={s.tabsContainer}>
            {/* Tümü */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[s.tabItem, activeTab === 'all' && s.tabItemActive]}
              onPress={() => {
                setActiveTab('all');
                setPendingOnly(false);
              }}
            >
              <Text style={[s.tabItemText, activeTab === 'all' && s.tabItemTextActive]}>Tümü</Text>
              <View style={[s.tabBadge, activeTab === 'all' && s.tabBadgeActive]}>
                <Text style={[s.tabBadgeText, activeTab === 'all' && s.tabBadgeTextActive]}>
                  {activeFutureAppts.length}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Yaklaşan */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[s.tabItem, activeTab === 'today' && s.tabItemActive]}
              onPress={() => {
                setActiveTab('today');
                setPendingOnly(false);
              }}
            >
              <Text style={[s.tabItemText, activeTab === 'today' && s.tabItemTextActive]}>
                Yaklaşan
              </Text>
              <View style={[s.tabBadge, activeTab === 'today' && s.tabBadgeActive]}>
                <Text style={[s.tabBadgeText, activeTab === 'today' && s.tabBadgeTextActive]}>
                  {todayRemainingAppts.length}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Tamamlanan */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[s.tabItem, activeTab === 'done' && s.tabItemActive]}
              onPress={() => {
                setActiveTab('done');
                setPendingOnly(false);
              }}
            >
              <Text style={[s.tabItemText, activeTab === 'done' && s.tabItemTextActive]}>
                Tamamlanan
              </Text>
              <View style={[s.tabBadge, activeTab === 'done' && s.tabBadgeActive]}>
                <Text style={[s.tabBadgeText, activeTab === 'done' && s.tabBadgeTextActive]}>
                  {completedAppts.length}
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Tab Açıklama İpucu */}
          <Text style={s.tabHintText}>
            {activeTab === 'all'
              ? pendingOnly
                ? 'Onayınızı bekleyen gelecek randevular'
                : 'Bugünden itibaren tüm gelecek randevular'
              : activeTab === 'today'
              ? `Bugün kalan randevular · ${currentFormattedTime} sonrası`
              : 'Seçili dönemde tamamlanan randevular'}
          </Text>

          {/* ── 5. TAMAMLANANLAR İÇİN DÖNEM FİLTRESİ & CİRO KARTLARI ─────────────── */}
          {activeTab === 'done' && (
            <View style={s.doneFilterSection}>
              {/* Dönem Çipleri */}
              <View style={s.periodRow}>
                {PERIOD_OPTIONS.map((p) => {
                  const isSel = period === p.key;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      activeOpacity={0.8}
                      style={[s.periodChip, isSel && s.periodChipActive]}
                      onPress={() => setPeriod(p.key)}
                    >
                      <Text style={[s.periodChipText, isSel && s.periodChipTextActive]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* İkili Özet Kartları */}
              <View style={s.doneSummaryRow}>
                <View style={s.doneSummaryCard}>
                  <Text style={s.doneSummaryValue}>{completedAppts.length}</Text>
                  <Text style={s.doneSummaryLabel}>tamamlanan randevu</Text>
                </View>
                <View style={s.doneSummaryCard}>
                  <Text style={[s.doneSummaryValue, { color: '#0c8a5c' }]}>
                    {formatTL(doneRevenue)}
                  </Text>
                  <Text style={s.doneSummaryLabel}>toplam kazanç</Text>
                </View>
              </View>
            </View>
          )}

          {/* ── 6. YALNIZCA ONAY BEKLEYENLER AKTİF FİLTRE HAPI ─────────────────────── */}
          {activeTab === 'all' && pendingOnly && (
            <View style={s.pendingFilterRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                style={s.pendingFilterPill}
                onPress={() => setPendingOnly(false)}
              >
                <Text style={s.pendingFilterPillText}>Yalnızca onay bekleyenler</Text>
                <Feather name="x" size={13} color="#b45309" />
              </TouchableOpacity>
            </View>
          )}

          {/* ── 7. YÜKLENİYOR ───────────────────────────────────────────────────── */}
          {isInitialLoading && (
            <View style={s.emptyContainer}>
              <LoadingSpinner message="Randevular yükleniyor…" />
            </View>
          )}

          {/* ── 8. BOŞ DURUM (EMPTY STATE) ───────────────────────────────────────── */}
          {!isInitialLoading && groupedByDay.length === 0 && (
            <View style={s.emptyContainer}>
              <View style={s.emptyIconCircle}>
                <Feather name="coffee" size={24} color="#0c8a5c" />
              </View>
              <Text style={s.emptyTitle}>
                {activeTab === 'all'
                  ? 'Gelecek randevu yok'
                  : activeTab === 'today'
                  ? 'Bugünlük bu kadar'
                  : 'Bu dönemde tamamlanan yok'}
              </Text>
              <Text style={s.emptySubtitle}>
                {activeTab === 'all'
                  ? 'Yeni bir randevu eklemek için "+ Yeni"ye dokunun.'
                  : activeTab === 'today'
                  ? 'Bugün için başka randevu bulunmuyor.'
                  : 'Daha uzun bir dönem seçmeyi deneyebilirsiniz.'}
              </Text>
            </View>
          )}

          {/* ── 8. GÜN GRUPLARI VE RANDEVU KARTLARI ──────────────────────────────── */}
          {groupedByDay.map((group) => {
            let renderedNowDivider = false;

            return (
              <View key={group.dateStr} style={s.dayGroupSection}>
                {/* Gün Başlığı */}
                <View style={s.dayGroupHeader}>
                  <Text style={s.dayGroupTitle}>{group.header.title}</Text>
                  <Text style={s.dayGroupDate}>· {group.header.subtitle}</Text>
                  <Text style={s.dayGroupMeta}>{group.meta}</Text>
                </View>

                {/* Randevu Kartları Listesi */}
                <View style={s.appointmentList}>
                  {group.items.map((item) => {
                    const isExpanded = expandedId === item.id;
                    const isNext = nextAppt?.id === item.id;
                    const isLive =
                      item.dayOffset === 0 &&
                      item.startMins <= currentMinutes &&
                      currentMinutes < item.startMins + item.durationMins &&
                      (item.status === 'upcoming' || item.status === 'pending');

                    // "Şimdi · HH:mm" Çizgisi: Bugün grubunda ve ilk gelecek randevudan hemen önce
                    const showNowDivider =
                      activeTab !== 'done' &&
                      group.dayOffset === 0 &&
                      !renderedNowDivider &&
                      item.startMins > currentMinutes;

                    if (showNowDivider) {
                      renderedNowDivider = true;
                    }

                    // Durum hapı stili
                    const statusConfig = {
                      upcoming: { text: 'Onaylı', bg: '#e8f6ef', fg: '#0a6b49' },
                      pending: { text: 'Onay bekliyor', bg: '#fffbeb', fg: '#b45309' },
                      done: { text: 'Tamamlandı', bg: '#eef3f0', fg: '#46544e' },
                      cancelled: { text: 'İptal', bg: '#ffdad6', fg: '#93000a' },
                    }[item.status];

                    // Sol şerit rengi
                    const stripeColor =
                      item.status === 'pending'
                        ? '#F59E0B'
                        : item.status === 'done'
                        ? '#c6e9d6'
                        : item.status === 'cancelled'
                        ? '#ffdad6'
                        : item.staffColor || '#0c8a5c';

                    return (
                      <React.Fragment key={item.id}>
                        {/* Canlı Şimdi Çizgisi */}
                        {showNowDivider && (
                          <View style={s.nowDividerRow}>
                            <View style={s.nowPulseDot}>
                              <View style={s.nowPulseInner} />
                            </View>
                            <Text style={s.nowDividerText}>Şimdi · {currentFormattedTime}</Text>
                            <View style={s.nowDividerLine} />
                          </View>
                        )}

                        {/* Randevu Kartı */}
                        <View style={[s.cardWrapper, isExpanded && s.cardWrapperExpanded]}>
                          <TouchableOpacity
                            activeOpacity={0.7}
                            style={s.cardPressable}
                            onPress={() => setExpandedId(isExpanded ? null : item.id)}
                          >
                            {/* Sol Renkli Çizgi */}
                            <View style={[s.cardStripe, { backgroundColor: stripeColor }]} />

                            {/* Sol Saat Sütunu */}
                            <View style={s.timeCol}>
                              <Text style={s.timeText}>{item.startTime}</Text>
                              <Text style={s.durText}>{item.durationMins} dk</Text>
                            </View>

                            {/* Orta Detay Sütunu */}
                            <View style={s.infoCol}>
                              <Text style={s.customerName} numberOfLines={1}>
                                {item.customerName}
                              </Text>

                              <View style={s.serviceStaffRow}>
                                <Text style={s.serviceName} numberOfLines={1}>
                                  {item.serviceName}
                                </Text>
                                <View style={s.metaSepDot} />
                                <View
                                  style={[s.staffColorDot, { backgroundColor: item.staffColor }]}
                                />
                                <Text style={s.staffName} numberOfLines={1}>
                                  {item.staffName}
                                </Text>
                              </View>

                              {/* Sıradaki Rozeti */}
                              {isNext && (
                                <View style={s.nextBadge}>
                                  <Feather name="zap" size={11} color="#8b5cf6" />
                                  <Text style={s.nextBadgeText}>
                                    Sıradaki · {item.startMins - currentMinutes} dk sonra
                                  </Text>
                                </View>
                              )}

                              {/* Şu an (Canlı) Rozeti */}
                              {isLive && (
                                <View style={s.liveBadge}>
                                  <View style={s.liveDot} />
                                  <Text style={s.liveBadgeText}>
                                    Şu an · {item.startMins + item.durationMins - currentMinutes} dk kaldı
                                  </Text>
                                </View>
                              )}
                            </View>

                            {/* Sağ Fiyat & Durum Sütunu */}
                            <View style={s.priceCol}>
                              <Text style={s.priceText}>{formatTL(item.price)}</Text>
                              <View style={[s.statusPill, { backgroundColor: statusConfig.bg }]}>
                                <Text style={[s.statusPillText, { color: statusConfig.fg }]}>
                                  {statusConfig.text}
                                </Text>
                              </View>
                            </View>
                          </TouchableOpacity>

                          {/* ── KARTA DOKUNUNCA AÇILAN AKSİYON PANELİ ──────────────── */}
                          {isExpanded && (
                            <View style={s.actionsRow}>
                              {/* Onay Bekleyen Aksiyonları */}
                              {item.status === 'pending' && (
                                <>
                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionConfirm]}
                                    onPress={() => handleAction(item, 'confirm')}
                                    disabled={actionPendingId === String(item.id)}
                                  >
                                    <Feather name="check" size={14} color="#fff" />
                                    <Text style={s.actionConfirmText}>Onayla</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionCall]}
                                    onPress={() => handleCall(item.customerPhone)}
                                  >
                                    <Feather name="phone" size={13} color="#15211d" />
                                    <Text style={s.actionCallText}>Ara</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionReject]}
                                    onPress={() => handleAction(item, 'reject')}
                                    disabled={actionPendingId === String(item.id)}
                                  >
                                    <Feather name="x" size={14} color="#93000a" />
                                    <Text style={s.actionRejectText}>Reddet</Text>
                                  </TouchableOpacity>
                                </>
                              )}

                              {/* Onaylı / Yaklaşan Aksiyonları */}
                              {item.status === 'upcoming' && (
                                <>
                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionConfirm]}
                                    onPress={() => handleAction(item, 'complete')}
                                    disabled={actionPendingId === String(item.id)}
                                  >
                                    <Feather name="check-circle" size={14} color="#fff" />
                                    <Text style={s.actionConfirmText}>Tamamlandı</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionCall]}
                                    onPress={() => handleCall(item.customerPhone)}
                                  >
                                    <Feather name="phone" size={13} color="#15211d" />
                                    <Text style={s.actionCallText}>Ara</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionReject]}
                                    onPress={() => handleAction(item, 'reject')}
                                    disabled={actionPendingId === String(item.id)}
                                  >
                                    <Feather name="x-circle" size={14} color="#93000a" />
                                    <Text style={s.actionRejectText}>İptal</Text>
                                  </TouchableOpacity>
                                </>
                              )}

                              {/* Tamamlanan Aksiyonları */}
                              {item.status === 'done' && (
                                <>
                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionCall]}
                                    onPress={() => {
                                      router.push('/business-panel/appointments');
                                    }}
                                  >
                                    <Feather name="rotate-cw" size={13} color="#15211d" />
                                    <Text style={s.actionCallText}>Tekrar Randevu</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    style={[s.actionBtn, s.actionCall]}
                                    onPress={() => handleCall(item.customerPhone)}
                                  >
                                    <Feather name="phone" size={13} color="#15211d" />
                                    <Text style={s.actionCallText}>Ara</Text>
                                  </TouchableOpacity>
                                </>
                              )}
                            </View>
                          )}
                        </View>
                      </React.Fragment>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {/* Alt sekme çubuğu için boşluk */}
        <View style={{ height: 90 }} />
      </ScrollView>
    </View>
  );
}

// ─── STİLLER ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  screenContainer: {
    flex: 1,
    backgroundColor: '#f4f7f5',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },

  // 1. Header Gradient
  headerGradient: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  logoSquare: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0c8a5c',
  },
  brandWordmark: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#fff',
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(255,255,255,0.85)',
  },
  bellBtn: {
    // Demo düğmesi kalktı; zili sağa iten 'auto' boşluk artık burada.
    marginLeft: 'auto',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellDot: {
    position: 'absolute',
    top: 6,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#0a6b49',
  },
  dateSubtitle: {
    marginTop: 18,
    fontSize: 13,
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'capitalize',
  },
  greetingTitle: {
    marginTop: 2,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: '#fff',
  },

  // 4 Stat Bar
  statBarGrid: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCol: {
    flex: 1,
    alignItems: 'flex-start',
    paddingVertical: 2,
  },
  statBorderLeft: {
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.14)',
  },
  statValueWithDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  amberDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
  },
  statLabel: {
    marginTop: 2,
    fontSize: 11,
    color: 'rgba(255,255,255,0.68)',
  },

  // 2. Pending Banner
  pendingBanner: {
    marginHorizontal: 16,
    marginTop: 14,
    backgroundColor: '#fffbeb',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#fef3c7',
  },
  pendingBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#92400e',
  },
  pendingBannerAction: {
    fontSize: 12,
    fontWeight: '700',
    color: '#b45309',
  },

  // 3. Body & Title
  mainBody: {
    paddingHorizontal: 16,
  },
  titleRow: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#15211d',
  },
  newApptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#e8f6ef',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  newApptButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0c8a5c',
  },

  // 4. Tabs
  tabsContainer: {
    marginTop: 12,
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: '#e7ece9',
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  tabItemActive: {
    backgroundColor: '#0c8a5c',
  },
  tabItemText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#46544e',
  },
  tabItemTextActive: {
    color: '#fff',
  },
  tabBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: '#eef3f0',
    minWidth: 18,
    alignItems: 'center',
  },
  tabBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  tabBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#46544e',
  },
  tabBadgeTextActive: {
    color: '#fff',
  },
  tabHintText: {
    marginTop: 8,
    paddingHorizontal: 2,
    fontSize: 12,
    color: '#717f79',
  },

  // 5. Done Filters
  doneFilterSection: {
    marginTop: 14,
  },
  periodRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e7ece9',
  },
  periodChipActive: {
    backgroundColor: '#15211d',
    borderColor: '#15211d',
  },
  periodChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#46544e',
  },
  periodChipTextActive: {
    color: '#fff',
  },
  doneSummaryRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  doneSummaryCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e7ece9',
  },
  doneSummaryValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#15211d',
  },
  doneSummaryLabel: {
    marginTop: 2,
    fontSize: 11.5,
    color: '#717f79',
  },

  // 6. Pending Filter Pill
  pendingFilterRow: {
    marginTop: 12,
    flexDirection: 'row',
  },
  pendingFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(245,158,11,0.15)',
  },
  pendingFilterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#b45309',
  },

  // 7. Empty State
  emptyContainer: {
    marginTop: 36,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#e8f6ef',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '700',
    color: '#46544e',
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#717f79',
    textAlign: 'center',
  },

  // 8. Day Groups
  dayGroupSection: {
    marginTop: 22,
  },
  dayGroupHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  dayGroupTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#15211d',
  },
  dayGroupDate: {
    marginLeft: 4,
    fontSize: 13,
    color: '#717f79',
  },
  dayGroupMeta: {
    marginLeft: 'auto',
    fontSize: 12,
    color: '#717f79',
  },

  // Now divider
  nowDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    marginVertical: 6,
  },
  nowPulseDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(16,185,129,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nowPulseInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
  },
  nowDividerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0c8a5c',
  },
  nowDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#c6e9d6',
  },

  // Appointment Cards
  appointmentList: {
    gap: 8,
  },
  cardWrapper: {
    backgroundColor: '#fff',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e7ece9',
  },
  cardWrapperExpanded: {
    borderColor: '#0c8a5c',
    shadowColor: '#15211d',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  cardPressable: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  cardStripe: {
    width: 4,
  },
  timeCol: {
    width: 58,
    paddingVertical: 12,
    paddingLeft: 12,
    justifyContent: 'flex-start',
  },
  timeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#15211d',
  },
  durText: {
    fontSize: 11,
    color: '#717f79',
    marginTop: 2,
  },
  infoCol: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  customerName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#15211d',
  },
  serviceStaffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  serviceName: {
    fontSize: 13,
    color: '#46544e',
    maxWidth: 130,
  },
  metaSepDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#bac4bf',
  },
  staffColorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  staffName: {
    fontSize: 12,
    color: '#46544e',
  },
  nextBadge: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(139,92,246,0.1)',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  nextBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8b5cf6',
  },
  liveBadge: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#e8f6ef',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
  },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0a6b49',
  },
  priceCol: {
    paddingVertical: 12,
    paddingRight: 12,
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0c8a5c',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '600',
  },

  // Actions Accordion
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingLeft: 74,
    paddingRight: 12,
    paddingBottom: 12,
    flexWrap: 'wrap',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  actionConfirm: {
    backgroundColor: '#0c8a5c',
  },
  actionConfirmText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
  },
  actionCall: {
    backgroundColor: '#eef3f0',
  },
  actionCallText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15211d',
  },
  actionReject: {
    backgroundColor: '#ffdad6',
  },
  actionRejectText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#93000a',
  },

  // Undo Banner
});
