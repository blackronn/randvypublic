import { useCallback, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Badge, Button, Card, EmptyState, LoadingSpinner } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { DashboardStats, PanelAppointment } from '@/types/business-panel';
import { formatAppointmentDate } from '@/utils/date';

function StatCard({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend?: number;
}) {
  return (
    <Card padding="md" style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {trend !== undefined && (
        <View style={styles.trendRow}>
          <Feather
            name={trend >= 0 ? 'trending-up' : 'trending-down'}
            size={14}
            color={trend >= 0 ? colors.success : colors.error}
          />
          <Text style={[styles.trendText, { color: trend >= 0 ? colors.success : colors.error }]}>
            %{Math.abs(trend)} bu ay
          </Text>
        </View>
      )}
    </Card>
  );
}

export default function BusinessDashboardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { businessId, business } = useOwnedBusiness();
  const [refreshing, setRefreshing] = useState(false);

  const todayLabel = format(new Date(), "d MMMM yyyy, EEEE", { locale: tr });

  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useApiQuery<DashboardStats>(
    ['business-stats', businessId],
    `/api/businesses/${businessId}/stats`,
    { enabled: !!businessId },
  );

  const { data: pendingData, refetch: refetchPending } = useApiQuery<{ items: PanelAppointment[] }>(
    ['business-pending', businessId],
    `/api/businesses/${businessId}/appointments?status=PENDING&limit=3`,
    { enabled: !!businessId },
  );

  const { data: todayData, refetch: refetchToday } = useApiQuery<{ items: PanelAppointment[] }>(
    ['business-today', businessId],
    `/api/businesses/${businessId}/appointments?date=${format(new Date(), 'yyyy-MM-dd')}&limit=20`,
    { enabled: !!businessId },
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetchStats(), refetchPending(), refetchToday()]);
    setRefreshing(false);
  }, [refetchStats, refetchPending, refetchToday]);

  const handleConfirm = async (id: string) => {
    try {
      await api.put(`/api/appointments/${id}/confirm`);
      Toast.show({ type: 'success', text1: 'Randevu onaylandı' });
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'İşlem başarısız' });
    }
  };

  const handleReject = (id: string) => {
    Alert.alert('Randevuyu reddet', 'Bu randevuyu iptal etmek istiyor musunuz?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Reddet',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.put(`/api/appointments/${id}/cancel`, {
              cancellationReason: 'İşletme tarafından reddedildi',
            });
            Toast.show({ type: 'success', text1: 'Randevu reddedildi' });
            void queryClient.invalidateQueries();
          } catch {
            Toast.show({ type: 'error', text1: 'İşlem başarısız' });
          }
        },
      },
    ]);
  };

  if (statsLoading && !stats) {
    return <LoadingSpinner fullScreen />;
  }

  const pending = pendingData?.items ?? [];
  const todayAppointments = todayData?.items ?? [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Text style={styles.greeting}>Bugün, {todayLabel}</Text>
      {business?.name ? <Text style={styles.businessName}>{business.name}</Text> : null}

      <View style={styles.statsGrid}>
        <StatCard label="Bugün (onaylı)" value={String(stats?.todayAppointments ?? 0)} />
        <StatCard
          label="Haftalık gelir"
          value={`₺${(stats?.weekRevenue ?? 0).toLocaleString('tr-TR')}`}
        />
        <StatCard
          label="Bekleyen onay"
          value={String(stats?.pendingCount ?? 0)}
        />
        <StatCard
          label="Ortalama puan"
          value={`${(stats?.avgRating ?? 0).toFixed(1)} ★`}
          trend={stats?.monthRevenueTrendPercent}
        />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Bekleyen Randevular</Text>
        <Link href="/business-panel/appointments">
          <Text style={styles.link}>Tümünü Gör</Text>
        </Link>
      </View>

      {pending.length === 0 ? (
        <Card padding="md">
          <Text style={styles.muted}>Bekleyen randevu yok</Text>
        </Card>
      ) : (
        pending.map((ap) => (
          <Card key={ap.id} padding="md" style={styles.pendingCard}>
            <Text style={styles.customerName}>
              {ap.isManual && ap.walkInName
                ? ap.walkInName
                : ap.customer
                  ? `${ap.customer.firstName} ${ap.customer.lastName}`
                  : 'Kapıdan Müşteri'}
            </Text>
            <Text style={styles.muted}>
              {ap.service.name} · {formatAppointmentDate(ap.startTime)}
            </Text>
            <View style={styles.rowActions}>
              <Button title="Onayla" size="sm" onPress={() => handleConfirm(ap.id)} />
              <Button
                title="Reddet"
                size="sm"
                variant="outline"
                onPress={() => handleReject(ap.id)}
              />
            </View>
          </Card>
        ))
      )}

      <Text style={[styles.sectionTitle, { marginTop: spacing[6] }]}>Bugünkü Program</Text>
      {todayAppointments.length === 0 ? (
        <EmptyState title="Bugün randevu yok" description="Takvimden günlük programı görüntüleyin." />
      ) : (
        todayAppointments.map((ap) => (
          <TouchableOpacity
            key={ap.id}
            style={styles.timelineRow}
            onPress={() => router.push(`/appointment/${ap.id}`)}
          >
            <Text style={styles.timeLabel}>{format(new Date(ap.startTime), 'HH:mm')}</Text>
            <View
              style={[
                styles.timelineBlock,
                ap.status === 'CONFIRMED' && styles.blockConfirmed,
                ap.status === 'PENDING' && styles.blockPending,
              ]}
            >
              <Text style={styles.blockTitle}>
                {ap.isManual && ap.walkInName
                  ? ap.walkInName
                  : ap.customer
                    ? `${ap.customer.firstName} ${ap.customer.lastName}`
                    : 'Kapıdan Müşteri'}
              </Text>
              <Text style={styles.muted}>{ap.service.name}</Text>
              <Badge label={ap.status} variant={ap.status === 'PENDING' ? 'warning' : 'success'} />
            </View>
          </TouchableOpacity>
        ))
      )}

      <View style={styles.quickLinks}>
        <Link href="/business-panel/calendar" asChild>
          <Button title="Takvim" variant="outline" fullWidth />
        </Link>
        <Link href="/business-panel/services" asChild>
          <Button title="Hizmetler" variant="outline" fullWidth style={{ marginTop: spacing[2] }} />
        </Link>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing[4], paddingBottom: spacing[10] },
  greeting: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  businessName: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing[4] },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3], marginTop: spacing[2] },
  statCard: { width: '47%', minWidth: 140 },
  statLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  statValue: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary, marginTop: 4 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  trendText: { fontSize: fontSize.xs, fontWeight: fontWeight.medium },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing[6], marginBottom: spacing[3] },
  sectionTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  link: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
  pendingCard: { marginBottom: spacing[2] },
  customerName: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  muted: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  rowActions: { flexDirection: 'row', gap: spacing[2], marginTop: spacing[3] },
  timelineRow: { flexDirection: 'row', gap: spacing[3], marginBottom: spacing[3] },
  timeLabel: { width: 48, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  timelineBlock: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing[3],
    borderLeftWidth: 4,
    borderLeftColor: colors.border,
  },
  blockConfirmed: { borderLeftColor: colors.success },
  blockPending: { borderLeftColor: colors.warning },
  blockTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  quickLinks: { marginTop: spacing[8] },
});
