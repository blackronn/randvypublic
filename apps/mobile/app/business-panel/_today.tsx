/**
 * "Bugün" Ekranı — Randvy Business Panel
 *
 * Özellikler:
 *  • Animasyonlu stat kartları (count-up)
 *  • Swipe-to-confirm: sağa kaydır → onayla, sola kaydır → reddet
 *  • "Şu An" canlı bölümü (nabız animasyonu + kaç dk kaldığı)
 *  • Sıradaki randevuya canlı geri sayım  ← Booksy'de yok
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
import { format, differenceInMinutes, isFuture, isPast, isWithinInterval } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useRouter } from 'expo-router';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { appointmentActionRequest } from '@/utils/appointment-actions';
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
import { RandvyLogo } from '@/components/brand/RandvyLogo';
import type { DashboardStats, PanelAppointment } from '@/types/business-panel';
import {
  appointmentDisplayName as apptName,
  appointmentDurationMinutes,
  appointmentServiceNames,
} from '@/utils/appointment-display';
import { getBusinessGreeting, istanbulTime } from '@/utils/date';

function isOngoing(ap: PanelAppointment): boolean {
  const now = new Date();
  return (
    (ap.status === 'CONFIRMED' || ap.status === 'PENDING') &&
    isWithinInterval(now, { start: new Date(ap.startTime), end: new Date(ap.endTime) })
  );
}

function isUpcoming(ap: PanelAppointment): boolean {
  return (
    (ap.status === 'CONFIRMED' || ap.status === 'PENDING') &&
    isFuture(new Date(ap.startTime))
  );
}

// ─── Animasyonlu sayı kartı ───────────────────────────────────────────────────
function AnimatedStat({
  label,
  value,
  unit = '',
  icon,
  accent,
  badge,
  onPress,
}: {
  label: string;
  value: number | string;
  unit?: string;
  icon: string;
  accent: string;
  badge?: number;
  onPress?: () => void;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  const numericValue = typeof value === 'number' ? value : parseFloat(value as string) || 0;
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    // Sayac degerini listener ile yuvarlayarak yaziyoruz. Onceki surumde
    // anim.interpolate string aralikla ('0' -> '1250') kullaniliyordu; RN bunu
    // karakter bazinda yorumlayip ara karelerde anlamsiz rakamlar uretiyordu.
    const id = anim.addListener(({ value: current }) => {
      setDisplayValue(Math.round(current));
    });
    Animated.timing(anim, {
      toValue: numericValue,
      duration: 800,
      useNativeDriver: false,
    }).start();
    return () => anim.removeListener(id);
  }, [numericValue]);

  const inner = (
    <>
      <View style={stat.iconRow}>
        <View style={[stat.iconCircle, { backgroundColor: accent + '18' }]}>
          <Feather name={icon as any} size={14} color={accent} />
        </View>
        {badge !== undefined && badge > 0 && (
          <View style={stat.badge}>
            <Text style={stat.badgeText}>{badge}</Text>
          </View>
        )}
        {onPress && (
          <Feather
            name="chevron-right"
            size={14}
            color={colors.textTertiary}
            style={{ marginLeft: 'auto' }}
          />
        )}
      </View>
      <Text style={stat.value}>
        {unit && unit !== '%' ? unit : ''}
        {typeof value === 'string' ? value : displayValue}
        {unit === '%' ? '%' : ''}
      </Text>
      <Text style={stat.label}>{label}</Text>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        style={[stat.card, { borderTopColor: accent }]}
        onPress={onPress}
        activeOpacity={0.75}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return <View style={[stat.card, { borderTopColor: accent }]}>{inner}</View>;
}

// ─── "Şu an" nabız noktası ─────────────────────────────────────────────────
function PulseDot() {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.6, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <View style={now.dotWrapper}>
      <Animated.View style={[now.dotOuter, { transform: [{ scale: pulse }] }]} />
      <View style={now.dotInner} />
    </View>
  );
}

// ─── Swipeable Onay Kartı ─────────────────────────────────────────────────────
function PendingCard({
  appt,
  onConfirm,
  onReject,
  disabled,
}: {
  appt: PanelAppointment;
  onConfirm: (id: string) => Promise<void>;
  onReject: (id: string) => void;
  disabled: boolean;
}) {
  const swRef = useRef<Swipeable>(null);
  const name = apptName(appt);
  // Istanbul saati: cihaz dilimindeki format() UTC+2 telefonda 1 saat kaydiriyordu.
  const start = istanbulTime(appt.startTime);
  // Gun adi da Istanbul'a gore: gece yarisi cevresinde cihaz dilimi gunu kaydirir.
  const dateStr = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', weekday: 'long' }).format(new Date(appt.startTime));

  const renderLeftActions = (progress: Animated.AnimatedInterpolation<number>) => {
    const trans = progress.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] });
    return (
      <Animated.View style={[sw.action, sw.confirm, { transform: [{ translateX: trans }] }]}>
        <Feather name="check" size={20} color="#fff" />
        <Text style={sw.actionText}>Onayla</Text>
      </Animated.View>
    );
  };

  const renderRightActions = (progress: Animated.AnimatedInterpolation<number>) => {
    const trans = progress.interpolate({ inputRange: [0, 1], outputRange: [80, 0] });
    return (
      <Animated.View style={[sw.action, sw.reject, { transform: [{ translateX: trans }] }]}>
        <Feather name="x" size={20} color="#fff" />
        <Text style={sw.actionText}>Reddet</Text>
      </Animated.View>
    );
  };

  return (
    <Swipeable
      ref={swRef}
      friction={2}
      leftThreshold={60}
      rightThreshold={60}
      enabled={!disabled}
      renderLeftActions={renderLeftActions}
      renderRightActions={renderRightActions}
      onSwipeableOpen={(direction) => {
        swRef.current?.close();
        if (direction === 'left') onConfirm(appt.id);
        else onReject(appt.id);
      }}
    >
      <View style={sw.card}>
        {/* Sol renkli çizgi */}
        <View style={[sw.stripe, { backgroundColor: colors.warning }]} />

        <View style={sw.body}>
          <View style={sw.topRow}>
            <Text style={sw.name}>{name}</Text>
            <Text style={sw.price}>₺{appt.totalPrice}</Text>
          </View>
          <Text style={sw.service}>
            {appointmentServiceNames(appt, ' + ')} · {appointmentDurationMinutes(appt)} dk
          </Text>
          <View style={sw.metaRow}>
            <Feather name="clock" size={11} color={colors.textTertiary} />
            <Text style={sw.meta}>{start}</Text>
            <Text style={sw.metaSep}>·</Text>
            <Feather name="calendar" size={11} color={colors.textTertiary} />
            <Text style={sw.meta}>{dateStr}</Text>
          </View>
          <View style={sw.metaRow}>
            <Feather name="user" size={11} color={colors.textTertiary} />
            <Text style={sw.meta}>
              {appt.staff.firstName} {appt.staff.lastName}
            </Text>
          </View>
        </View>

        {/* Swipe ipucu — sadece görsel */}
        <View style={sw.hint}>
          <Feather name="chevrons-right" size={14} color={colors.textTertiary + '80'} />
        </View>
      </View>
    </Swipeable>
  );
}

// ─── Ana Ekran ────────────────────────────────────────────────────────────────
export default function BugunScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { businessId, business, refetch: rBusiness } = useOwnedBusiness();
  // Kapsami ROL degil YETKI belirliyor: "tum takvimi gorur" yetkisi verilmis
  // bir personel de isletme geneli ozeti gormeli. Sunucu ayni kurali zaten
  // uyguluyor; burada yalnizca dogru sorguyu atiyoruz.
  const perm = useMyPermissions();
  const seesAllAppointments = perm.has(PERM.APPOINTMENTS_VIEW_ALL);
  const canViewReports = perm.has(PERM.REPORTS_VIEW_OWN);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingActionIds, setPendingActionIds] = useState<Set<string>>(new Set());
  const today = format(new Date(), 'yyyy-MM-dd');

  // ── Veriler ────────────────────────────────────────────────────────────────
  const dashboardScope = seesAllAppointments ? 'business' : 'mine';
  const mineQuery = seesAllAppointments ? '' : '&mine=true';
  const { data: stats, isLoading: statsLoading, refetch: rStats } = useApiQuery<DashboardStats>(
    ['biz-stats', businessId, dashboardScope],
    `/api/businesses/${businessId}/stats${seesAllAppointments ? '' : '?mine=true'}`,
    { enabled: !!businessId },
  );

  const { data: todayData, isLoading: todayLoading, refetch: rToday } = useApiQuery<{ items: PanelAppointment[] }>(
    ['biz-today', businessId, today, dashboardScope],
    `/api/businesses/${businessId}/appointments?date=${today}&limit=50${mineQuery}`,
    { enabled: !!businessId, refetchInterval: 2 * 60_000 }, // 2 dk'da bir otomatik yenile
  );

  const { data: pendingData, refetch: rPending } = useApiQuery<{ items: PanelAppointment[] }>(
    // Kapsam 'Bekleyen' sayacıyla aynı olmalı: sayaç /stats'tan geliyor ve
    // işletme sahibine TÜM bekleyenleri sayıyor. Liste her zaman mine=true
    // gönderdiği için başka personele atanan randevu sayılıyor ama
    // listelenmiyordu — sayaç 1 yazıp ekran boş kalıyordu.
    ['biz-pending', businessId, seesAllAppointments ? 'all' : 'mine'],
    `/api/businesses/${businessId}/appointments?status=PENDING&limit=10${mineQuery}`,
    { enabled: !!businessId },
  );

  // Admin onayı panel açıkken verilirse uyarı kısa süre içinde kendiliğinden
  // kalksın. Aşağıdaki pull-to-refresh de aynı veriyi anında yeniler.
  useEffect(() => {
    const id = setInterval(() => {
      void rBusiness();
    }, 2 * 60_000);
    return () => clearInterval(id);
  }, [rBusiness]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([rBusiness(), rStats(), rToday(), rPending()]);
    setRefreshing(false);
  }, [rBusiness, rStats, rToday, rPending]);

  // ── Randevu listeleri ──────────────────────────────────────────────────────
  const todayAppts = useMemo(() =>
    (todayData?.items ?? []).sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    ), [todayData]);

  const pending = pendingData?.items ?? [];
  const ongoingAppt = todayAppts.find(isOngoing);
  const upcomingAppts = todayAppts.filter(isUpcoming);
  const passedAppts = todayAppts.filter(
    (ap) => isPast(new Date(ap.endTime)) && !isOngoing(ap)
  );

  // ── Bugünün kazancı: SADECE tamamlanan randevular sayılır ─────────────────
  // (CONFIRMED henüz para alınmamış demek; COMPLETED = işlem bitti, para alındı)
  const todayRevenue = useMemo(() =>
    todayAppts
      .filter((a) => a.status === 'COMPLETED')
      .reduce((sum, a) => sum + a.totalPrice, 0),
    [todayAppts]
  );

  // Günün potansiyel cirosu: yeni gelen PENDING randevu da "bekliyor" olarak görünür.
  const expectedRevenue = useMemo(() =>
    todayAppts
      .filter((a) => a.status === 'PENDING' || a.status === 'CONFIRMED' || a.status === 'COMPLETED')
      .reduce((sum, a) => sum + a.totalPrice, 0),
    [todayAppts]
  );

  // ── Sıradaki randevuya geri sayım (canlı güncellenir) ─────────────────────
  const [nextCountdown, setNextCountdown] = useState('—');
  useEffect(() => {
    const compute = () => {
      const next = upcomingAppts[0];
      if (!next) { setNextCountdown('Bitti'); return; }
      const mins = differenceInMinutes(new Date(next.startTime), new Date());
      if (mins <= 0) setNextCountdown('Az kaldı!');
      else if (mins < 60) setNextCountdown(`${mins} dk`);
      else {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        setNextCountdown(`${h}s ${m}dk`);
      }
    };
    compute();
    const id = setInterval(compute, 60_000);
    return () => clearInterval(id);
  }, [upcomingAppts]);

  // ── "Şu an" kaç dk kaldı ──────────────────────────────────────────────────
  const [ongoingMinsLeft, setOngoingMinsLeft] = useState(0);
  useEffect(() => {
    if (!ongoingAppt) return;
    const compute = () => {
      setOngoingMinsLeft(
        Math.max(0, differenceInMinutes(new Date(ongoingAppt.endTime), new Date()))
      );
    };
    compute();
    const id = setInterval(compute, 60_000);
    return () => clearInterval(id);
  }, [ongoingAppt]);

  // ── İşlemler ──────────────────────────────────────────────────────────────
  const handleConfirm = async (id: string) => {
    if (pendingActionIds.has(id)) return;
    setPendingActionIds((current) => new Set(current).add(id));
    try {
      await api.request(appointmentActionRequest(id, 'confirm'));
      Toast.show({ type: 'success', text1: '✓ Randevu onaylandı' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['biz-pending', businessId] }),
        qc.invalidateQueries({ queryKey: ['biz-today', businessId] }),
        qc.invalidateQueries({ queryKey: ['biz-stats', businessId] }),
      ]);
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'İşlem başarısız',
        text2: error?.response?.data?.message ?? 'Randevu onaylanamadı',
      });
    } finally {
      setPendingActionIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const handleReject = (id: string) => {
    Alert.alert('Randevuyu Reddet', 'Bu randevuyu iptal etmek istediğinize emin misiniz?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Reddet',
        style: 'destructive',
        onPress: async () => {
          if (pendingActionIds.has(id)) return;
          setPendingActionIds((current) => new Set(current).add(id));
          try {
            await api.request(appointmentActionRequest(id, 'cancel', 'İşletme tarafından reddedildi'));
            Toast.show({ type: 'info', text1: 'Randevu reddedildi' });
            await Promise.all([
              qc.invalidateQueries({ queryKey: ['biz-pending', businessId] }),
              qc.invalidateQueries({ queryKey: ['biz-today', businessId] }),
              qc.invalidateQueries({ queryKey: ['biz-stats', businessId] }),
            ]);
          } catch (error: any) {
            Toast.show({
              type: 'error', text1: 'İşlem başarısız',
              text2: error?.response?.data?.message ?? 'Randevu reddedilemedi',
            });
          } finally {
            setPendingActionIds((current) => {
              const next = new Set(current);
              next.delete(id);
              return next;
            });
          }
        },
      },
    ]);
  };

  if (statsLoading && todayLoading) {
    return <LoadingSpinner fullScreen />;
  }

  const greet = getBusinessGreeting(new Date());
  const dateLabel = format(new Date(), 'EEEE, d MMMM', { locale: tr });

  return (
    <>
    {/* Durum çubuğu kökteki `StatusBarBackdrop` ile yönetilir; burada
        ayrıca bildirmek PagerView'da mount kalıp diğer sekmeleri de
        etkilediği için beyaz zeminlerde ikonları görünmez yapıyordu. */}
    <ScrollView
      style={s.container}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      {/* ── Koyu yeşil "pro" başlık bandı (tasarım) ──────────────────────── */}
      <LinearGradient
        colors={['#0a6b49', '#083a2a']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.4, y: 1 }}
        style={[s.proHeader, { paddingTop: insets.top + 16 }]}
      >
        <View style={s.proTopRow}>
          <View style={s.proBrand}>
            <RandvyLogo
              size={24}
              markOnly
              markColors={['#FFFFFF', '#FFFFFF']}
              markFg={colors.primary}
            />
            <Text style={s.proWord}>randvy</Text>
            <View style={s.proBadge}>
              <Text style={s.proBadgeText}>İŞLETME</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/business-panel/appointments?status=PENDING')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="bell" size={22} color="#fff" />
            {(stats?.pendingCount ?? 0) > 0 && <View style={s.proBellDot} />}
          </TouchableOpacity>
        </View>
        <Text style={s.proDate}>{dateLabel}</Text>
        <Text style={s.proGreet}>
          {greet}
          {business?.name ? `, ${business.name}` : ''}
        </Text>
      </LinearGradient>

      {/* ── 4 Stat Kartı (header'a binen 2x2 grid) ─────────────────────── */}
      <View style={[s.statsGrid, s.statsOverlap]}>
        <AnimatedStat
          label="Bugün"
          value={stats?.todayAppointments ?? 0}
          icon="calendar"
          accent={colors.primary}
          onPress={() => router.push({ pathname: '/business-panel', params: { tab: 'calendar' } })}
        />
        <AnimatedStat
          label="Bekleyen"
          value={stats?.pendingCount ?? 0}
          icon="clock"
          accent={colors.warning}
          badge={stats?.pendingCount}
          onPress={() => router.push('/business-panel/appointments?status=PENDING')}
        />
        {/* Kazanılan — sadece COMPLETED; altta "+ ₺X bekliyor" varsa gösterilir */}
        {/* Rapor yetkisi yoksa kart bilgi olarak kalir ama hicbir yere gitmez —
            aksi halde dokunan kisi "yetkiniz yok" ekranina carpiyordu. */}
        <TouchableOpacity
          style={[stat.card, { borderTopColor: '#10b981' }]}
          onPress={
            canViewReports
              ? () => router.push({ pathname: '/business-panel/rapor', params: { period: 'today' } })
              : undefined
          }
          disabled={!canViewReports}
          activeOpacity={0.75}
        >
          <View style={stat.iconRow}>
            <View style={[stat.iconCircle, { backgroundColor: '#10b98118' }]}>
              <Feather name="trending-up" size={14} color="#10b981" />
            </View>
            <Feather
              name="chevron-right"
              size={14}
              color={colors.textTertiary}
              style={{ marginLeft: 'auto' }}
            />
          </View>
          <Text style={stat.value}>₺{todayRevenue}</Text>
          <Text style={stat.label}>Kazanılan</Text>
          {expectedRevenue - todayRevenue > 0 && (
            <Text style={stat.subhint}>+₺{expectedRevenue - todayRevenue} bekliyor</Text>
          )}
        </TouchableOpacity>
        {/* Sıradaki — canlı geri sayım, takvimde o randevuya götürür */}
        <TouchableOpacity
          style={[stat.card, { borderTopColor: '#8b5cf6' }]}
          onPress={() => {
            const next = upcomingAppts[0];
            router.push({
              pathname: '/business-panel',
              params: {
                tab: 'calendar',
                // Sıradaki randevunun zamanı; takvim o güne gidip o saate kaydırır.
                // Nonce olmadan aynı randevuya ikinci kez basıldığında parametre
                // değişmediği için takvim tepki vermezdi.
                ...(next ? { focusAt: next.startTime, focusNonce: String(Date.now()) } : {}),
              },
            });
          }}
          activeOpacity={0.75}
        >
          <View style={stat.iconRow}>
            <View style={[stat.iconCircle, { backgroundColor: '#8b5cf620' }]}>
              <Feather name="zap" size={14} color="#8b5cf6" />
            </View>
            <Feather
              name="chevron-right"
              size={14}
              color={colors.textTertiary}
              style={{ marginLeft: 'auto' }}
            />
          </View>
          <Text style={[stat.value, { color: '#8b5cf6' }]}>{nextCountdown}</Text>
          <Text style={stat.label}>Sıradaki</Text>
        </TouchableOpacity>
      </View>

      {business?.isApproved === false && (
        <View style={s.approvalNotice}>
          <View style={s.approvalIcon}>
            <Feather name="clock" size={18} color="#b45309" />
          </View>
          <View style={s.approvalCopy}>
            <Text style={s.approvalTitle}>İşletmen onay bekliyor</Text>
            <Text style={s.approvalText}>
              Hizmetlerini, personelini ve çalışma saatlerini şimdiden hazırlayabilirsin.
              Ekibimiz onayladıktan sonra işletmen aramada görünür ve randevu almaya başlar.
            </Text>
          </View>
        </View>
      )}

      {/* ── Bekleyen Onaylar (Swipe-to-confirm) ───────────────────────────── */}
      {pending.length > 0 && (
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <View style={s.sectionTitleRow}>
              <Text style={s.sectionTitle}>Onay Bekliyor</Text>
              <View style={s.countBadge}>
                <Text style={s.countBadgeText}>{pending.length}</Text>
              </View>
            </View>
            <Text style={s.swipeHint}>
              <Feather name="chevrons-right" size={11} /> sağa onayla &nbsp;
              <Feather name="chevrons-left" size={11} /> sola reddet
            </Text>
          </View>

          {pending.map((ap) => (
            <PendingCard
              key={ap.id}
              appt={ap}
              onConfirm={handleConfirm}
              onReject={handleReject}
              disabled={pendingActionIds.has(ap.id)}
            />
          ))}
        </View>
      )}

      {/* ── Şu An ─────────────────────────────────────────────────────────── */}
      {ongoingAppt && (
        <View style={s.section}>
          <View style={s.sectionTitleRow}>
            <PulseDot />
            <Text style={[s.sectionTitle, { marginLeft: spacing[2] }]}>Şu An</Text>
          </View>

          <View style={now.card}>
            <View style={[now.stripe, { backgroundColor: ongoingAppt.staff.color ?? colors.primary }]} />
            <View style={now.body}>
              <Text style={now.name}>{apptName(ongoingAppt)}</Text>
              <Text style={now.service}>
                {appointmentServiceNames(ongoingAppt, ' + ')} · {ongoingAppt.staff.firstName}
              </Text>
              <View style={now.timeRow}>
                <Text style={now.time}>
                  {istanbulTime(ongoingAppt.startTime)} –{' '}
                  {istanbulTime(ongoingAppt.endTime)}
                </Text>
                <View style={now.pill}>
                  <Text style={now.pillText}>
                    {ongoingMinsLeft > 0 ? `${ongoingMinsLeft} dk kaldı` : 'Bitiyor'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* ── Bugünün Geri Kalanı ────────────────────────────────────────────── */}
      <View style={s.section}>
        <Text style={s.sectionTitle}>
          {upcomingAppts.length > 0
            ? `Sonraki Randevular (${upcomingAppts.length})`
            : 'Bugünün Programı'}
        </Text>

        {upcomingAppts.length === 0 && passedAppts.length === 0 && (
          <View style={s.emptyDay}>
            <Text style={s.emptyTitle}>Bugün randevu yok</Text>
          </View>
        )}

        {upcomingAppts.length === 0 && passedAppts.length > 0 && (
          <View style={s.emptyDay}>
            <Text style={s.emptyTitle}>Günün programı tamamlandı!</Text>
            <Text style={s.emptyDesc}>{passedAppts.length} randevu işlendi.</Text>
          </View>
        )}

        {upcomingAppts.map((ap) => (
          <TimelineRow key={ap.id} appt={ap} />
        ))}
      </View>

      <View style={{ height: 100 }} />
    </ScrollView>
    </>
  );
}

// ─── Timeline Satırı ──────────────────────────────────────────────────────────
function TimelineRow({ appt }: { appt: PanelAppointment }) {
  const start = new Date(appt.startTime);
  const end = new Date(appt.endTime);
  const isPending = appt.status === 'PENDING';

  const leftColor = isPending ? colors.warning : (appt.staff.color ?? colors.primary);

  return (
    <View style={tl.row}>
      {/* Saat */}
      <View style={tl.timeCol}>
        <Text style={tl.timeMain}>{istanbulTime(start)}</Text>
        <Text style={tl.timeEnd}>{istanbulTime(end)}</Text>
      </View>

      {/* Çizgi */}
      <View style={tl.lineCol}>
        <View style={[tl.dot, { backgroundColor: leftColor }]} />
        <View style={[tl.line, { backgroundColor: leftColor + '30' }]} />
      </View>

      {/* Kart */}
      <View style={[tl.card, { borderLeftColor: leftColor }]}>
        <View style={tl.cardTop}>
          <Text style={tl.name} numberOfLines={1}>{apptName(appt)}</Text>
          <Text style={tl.price}>₺{appt.totalPrice}</Text>
        </View>
        <Text style={tl.service} numberOfLines={1}>
          {appointmentServiceNames(appt, ' + ')} · {appointmentDurationMinutes(appt)} dk
        </Text>
        <Text style={tl.staffName}>
          {appt.staff.firstName} {appt.staff.lastName}
        </Text>
        {isPending && (
          <View style={tl.pendingBadge}>
            <Text style={tl.pendingBadgeText}>⏳ Onay bekliyor</Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing[6] },

  // ── Koyu yeşil pro başlık ──
  proHeader: {
    paddingHorizontal: spacing[5],
    paddingBottom: 52,
  },
  proTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  proBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  proWord: { fontSize: 16, fontWeight: fontWeight.extrabold, color: '#fff', letterSpacing: -0.6 },
  proBadge: {
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  proBadgeText: { fontSize: 10, fontWeight: fontWeight.bold, color: '#fff', letterSpacing: 0.6 },
  proBellDot: {
    position: 'absolute', top: -2, right: -2, width: 8, height: 8, borderRadius: 4,
    backgroundColor: '#1fb877', borderWidth: 2, borderColor: '#0a6b49',
  },
  proDate: { marginTop: 22, fontSize: 13, color: 'rgba(255,255,255,0.7)', fontWeight: fontWeight.semibold, textTransform: 'capitalize' },
  proGreet: { marginTop: 2, fontSize: 25, fontWeight: fontWeight.extrabold, color: '#fff', letterSpacing: -0.7 },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing[4],
    gap: spacing[3],
    marginTop: spacing[3],
    justifyContent: 'space-between',
  },
  // Stat kartları header'a binsin
  statsOverlap: { marginTop: -36 },

  approvalNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: spacing[4],
    marginHorizontal: spacing[4],
    padding: spacing[4],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#fcd34d',
    backgroundColor: '#fffbeb',
    gap: spacing[3],
  },
  approvalIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef3c7',
  },
  approvalCopy: { flex: 1 },
  approvalTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: '#78350f' },
  approvalText: {
    marginTop: spacing[1],
    fontSize: fontSize.xs,
    lineHeight: 18,
    color: '#92400e',
  },

  section: { marginTop: spacing[6], paddingHorizontal: spacing[5] },
  sectionHeader: { marginBottom: spacing[3] },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  sectionTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginBottom: spacing[3] },
  countBadge: {
    backgroundColor: colors.warning,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: spacing[3],
  },
  countBadgeText: { fontSize: 11, fontWeight: fontWeight.bold, color: '#fff' },
  swipeHint: { fontSize: 11, color: colors.textTertiary, marginBottom: spacing[2] },

  emptyDay: { alignItems: 'center', paddingVertical: spacing[8] },
  emptyEmoji: { fontSize: 36, marginBottom: spacing[2] },
  emptyTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  emptyDesc: { fontSize: fontSize.sm, color: colors.textTertiary, textAlign: 'center', marginTop: spacing[1] },
});

const stat = StyleSheet.create({
  card: {
    // 2x2 garantili: ekran - padding(32) - gap(12) → /2  → %48 civarı
    width: '47%',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[4],
    borderTopWidth: 3,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing[2] },
  iconCircle: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  badge: {
    marginLeft: spacing[1],
    backgroundColor: colors.error,
    borderRadius: 8,
    minWidth: 18, height: 18,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontSize: 10, fontWeight: fontWeight.bold, color: '#fff' },
  value: { fontSize: 22, fontWeight: fontWeight.bold, color: colors.textPrimary, lineHeight: 26 },
  label: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  subhint: { fontSize: 10, color: colors.warning, fontWeight: fontWeight.medium, marginTop: 2 },
});

const now = StyleSheet.create({
  dotWrapper: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[2] },
  dotOuter: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: '#10b98130' },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981' },

  card: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#10b981', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  stripe: { width: 4 },
  body: { flex: 1, padding: spacing[4] },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  service: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing[2] },
  time: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pill: { backgroundColor: '#10b98118', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 11, color: '#10b981', fontWeight: fontWeight.semibold },
});

const sw = StyleSheet.create({
  action: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    borderRadius: radius.lg,
    marginVertical: 2,
    gap: 4,
  },
  confirm: { backgroundColor: '#10b981' },
  reject: { backgroundColor: colors.error },
  actionText: { fontSize: 11, fontWeight: fontWeight.bold, color: '#fff' },

  card: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    marginBottom: spacing[2],
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  stripe: { width: 4, backgroundColor: colors.warning },
  body: { flex: 1, padding: spacing[3] },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary, flex: 1 },
  price: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primary },
  service: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  meta: { fontSize: 11, color: colors.textTertiary },
  metaSep: { color: colors.textTertiary, marginHorizontal: 2 },
  hint: { justifyContent: 'center', paddingRight: spacing[2] },
});

const tl = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: spacing[3], alignItems: 'flex-start' },
  timeCol: { width: 44, alignItems: 'flex-end', paddingTop: 2, marginRight: spacing[2] },
  timeMain: { fontSize: 12, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  timeEnd: { fontSize: 10, color: colors.textTertiary, marginTop: 2 },
  lineCol: { width: 20, alignItems: 'center', marginRight: spacing[2] },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  line: { flex: 1, width: 2, marginTop: 4, borderRadius: 1 },
  card: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: spacing[3],
    borderLeftWidth: 3,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, flex: 1 },
  price: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary },
  service: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  staffName: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  pendingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warning + '18',
    borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 2,
    marginTop: spacing[1],
  },
  pendingBadgeText: { fontSize: 10, color: colors.warning, fontWeight: fontWeight.medium },
});
