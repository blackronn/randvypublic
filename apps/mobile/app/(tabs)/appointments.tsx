/**
 * Randevularım — Randvy Mobil tasarımına göre.
 * Büyük başlık, Yaklaşan/Geçmiş segmentli sekmeler, tasarımdaki randevu kartları
 * (yarın rozeti + Yeniden Planla / Detaylar alt aksiyonları).
 */
import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { SwipeNavigator } from '@/components/panel/SwipeNavigator';
import { useUserTabSwipe } from '@/hooks/useUserTabSwipe';

interface Appointment {
  id: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED_BY_CUSTOMER' | 'CANCELLED_BY_BUSINESS';
  totalPrice: number;
  currency: string;
  service: { id: string; name: string; durationMinutes: number };
  staff: { id: string; firstName: string; lastName: string };
  business: { id: string; name: string; slug: string; avatarUrl?: string | null; coverUrl?: string | null };
}

type TabType = 'upcoming' | 'past';

const TINTS: [string, string][] = [
  ['#0c8a5c', '#0a6b49'], ['#1fb877', '#0c8a5c'], ['#14a06a', '#0a6b49'],
  ['#6e9683', '#46544e'], ['#0a6b49', '#15211d'],
];
function seedOf(id: string): number {
  let s = 0; for (let i = 0; i < id.length; i++) s = (s + id.charCodeAt(i)) % TINTS.length; return s;
}

function isTomorrow(iso: string): boolean {
  const d = new Date(iso);
  const t = new Date();
  t.setDate(t.getDate() + 1);
  return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
}
function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}
function fmtDate(iso: string): string {
  const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const d = new Date(iso);
  return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
}

const STATUS_LABEL: Record<Appointment['status'], { t: string; c: string; bg: string } | null> = {
  PENDING: { t: 'Onay bekliyor', c: colors.warning, bg: '#fff7ed' },
  CONFIRMED: null,
  COMPLETED: { t: 'Tamamlandı', c: colors.primary, bg: colors.accentLight },
  NO_SHOW: { t: 'Katılmadı', c: colors.error, bg: '#fef2f2' },
  CANCELLED_BY_CUSTOMER: { t: 'İptal edildi', c: colors.error, bg: '#fef2f2' },
  CANCELLED_BY_BUSINESS: { t: 'İşletme iptal etti', c: colors.error, bg: '#fef2f2' },
};

export default function AppointmentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TabType>('upcoming');

  const { data, isLoading, refetch } = useApiQuery<{ items: Appointment[] }>(
    ['my-appointments'],
    '/api/appointments/my?limit=100',
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const appointments = data?.items ?? [];
  const now = Date.now();

  const upcoming = appointments
    .filter((a) => (a.status === 'PENDING' || a.status === 'CONFIRMED') && new Date(a.startTime).getTime() >= now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  // Geçmiş = tamamlanan + katılmayan + iptal + süresi geçmiş bekleyen
  const past = appointments
    .filter(
      (a) =>
        a.status === 'COMPLETED' ||
        a.status === 'NO_SHOW' ||
        a.status === 'CANCELLED_BY_CUSTOMER' ||
        a.status === 'CANCELLED_BY_BUSINESS' ||
        ((a.status === 'PENDING' || a.status === 'CONFIRMED') && new Date(a.startTime).getTime() < now),
    )
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

  const list = activeTab === 'upcoming' ? upcoming : past;

  const renderCard = ({ item }: { item: Appointment }) => {
    const [g1, g2] = TINTS[seedOf(item.business.id)];
    const soon = activeTab === 'upcoming' && isTomorrow(item.startTime);
    const status = STATUS_LABEL[item.status];
    const isCancelled = item.status.startsWith('CANCELLED') || item.status === 'NO_SHOW';

    return (
      <TouchableOpacity
        activeOpacity={0.9}
        style={styles.card}
        onPress={() => router.push(`/appointment/${item.id}` as any)}
      >
        {soon && (
          <View style={styles.soonStrip}>
            <Feather name="clock" size={13} color={colors.primary} />
            <Text style={styles.soonText}>Yarın · {fmtTime(item.startTime)}</Text>
          </View>
        )}
        {!soon && status && (
          <View style={[styles.soonStrip, { backgroundColor: status.bg }]}>
            <Text style={[styles.soonText, { color: status.c }]}>{status.t}</Text>
          </View>
        )}

        <View style={styles.cardBody}>
          {item.business.coverUrl ? (
            <Image source={{ uri: item.business.coverUrl }} style={styles.thumb} />
          ) : (
            <LinearGradient colors={[g1, g2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.thumb}>
              <Text style={styles.thumbInitial}>{item.business.name.charAt(0)}</Text>
            </LinearGradient>
          )}
          <View style={styles.cardInfo}>
            <Text style={styles.svcName} numberOfLines={1}>{item.service?.name ?? 'Hizmet'}</Text>
            <Text style={styles.bizName} numberOfLines={1}>{item.business.name}</Text>
            <View style={styles.dateRow}>
              <Feather name="calendar" size={13} color={colors.primary} />
              <Text style={styles.dateText}>{fmtDate(item.startTime)} · {fmtTime(item.startTime)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.cardFooter}>
          {activeTab === 'upcoming' && !isCancelled ? (
            <>
              <TouchableOpacity
                style={styles.footerBtn}
                onPress={() => router.push(`/appointment/${item.id}` as any)}
              >
                <Text style={styles.footerBtnMuted}>Yeniden Planla</Text>
              </TouchableOpacity>
              <View style={styles.footerDivider} />
              <TouchableOpacity
                style={styles.footerBtn}
                onPress={() => router.push(`/appointment/${item.id}` as any)}
              >
                <Text style={styles.footerBtnPrimary}>Detaylar</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.footerBtn, { flex: 1 }]}
              onPress={() => router.push(`/appointment/${item.id}` as any)}
            >
              <Text style={styles.footerBtnPrimary}>Detaylar</Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const swipe = useUserTabSwipe();

  return (
    <SwipeNavigator current="appointments" tabs={swipe.tabs} routes={swipe.routes}>
    <View style={[styles.container, { paddingTop: insets.top + 6 }]}>
      <Text style={styles.h1}>Randevularım</Text>

      {/* Segmentli sekme */}
      <View style={styles.segment}>
        {(['upcoming', 'past'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.segItem, activeTab === tab && styles.segItemOn]}
            onPress={() => setActiveTab(tab)}
            activeOpacity={0.8}
          >
            <Text style={[styles.segText, activeTab === tab && styles.segTextOn]}>
              {tab === 'upcoming' ? `Yaklaşan${upcoming.length ? ` (${upcoming.length})` : ''}` : 'Geçmiş'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(i) => i.id}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name={activeTab === 'upcoming' ? 'calendar' : 'clock'} size={30} color={colors.textTertiary} />
              </View>
              <Text style={styles.emptyTitle}>
                {activeTab === 'upcoming' ? 'Yaklaşan randevun yok' : 'Geçmiş randevu yok'}
              </Text>
              <Text style={styles.emptyDesc}>
                {activeTab === 'upcoming'
                  ? 'Bir işletme seçip ilk randevunu oluştur.'
                  : 'Tamamlanan randevuların burada listelenir.'}
              </Text>
              {activeTab === 'upcoming' && (
                <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push('/(tabs)')}>
                  <Text style={styles.emptyBtnText}>Keşfetmeye Başla</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </View>
    </SwipeNavigator>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  h1: {
    fontSize: 26,
    fontWeight: fontWeight.extrabold,
    letterSpacing: -0.7,
    color: colors.textPrimary,
    paddingHorizontal: spacing[5],
    marginTop: 4,
    marginBottom: 16,
  },

  segment: {
    flexDirection: 'row',
    marginHorizontal: spacing[5],
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 4,
    gap: 6,
    marginBottom: 4,
  },
  segItem: { flex: 1, height: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segItemOn: {
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segText: { fontSize: 13.5, fontWeight: fontWeight.bold, color: colors.textTertiary },
  segTextOn: { color: colors.textPrimary },

  listContent: { padding: spacing[5], gap: 14 },

  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.white },
  soonStrip: {
    backgroundColor: colors.accentLight,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  soonText: { fontSize: 12, fontWeight: fontWeight.bold, color: colors.primaryContainer },

  cardBody: { padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  thumbInitial: { color: 'rgba(255,255,255,0.92)', fontWeight: fontWeight.bold, fontSize: 18 },
  cardInfo: { flex: 1, minWidth: 0 },
  svcName: { fontWeight: fontWeight.bold, fontSize: 15, color: colors.textPrimary, marginBottom: 3 },
  bizName: { fontSize: 12.5, color: colors.textTertiary, marginBottom: 6 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateText: { fontSize: 12.5, fontWeight: fontWeight.semibold, color: colors.textSecondary },

  cardFooter: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  footerBtn: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  footerDivider: { width: 1, backgroundColor: colors.border },
  footerBtnMuted: { fontSize: 13.5, fontWeight: fontWeight.bold, color: colors.textSecondary },
  footerBtnPrimary: { fontSize: 13.5, fontWeight: fontWeight.bold, color: colors.primary },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing[6] },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: fontWeight.bold, color: colors.textPrimary, marginBottom: 6 },
  emptyDesc: { fontSize: fontSize.sm, color: colors.textTertiary, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  emptyBtn: { height: 44, paddingHorizontal: 22, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { color: colors.white, fontWeight: fontWeight.bold, fontSize: 14 },
});
