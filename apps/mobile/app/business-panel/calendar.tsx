import { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { format, addDays, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isToday } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { Badge, Card, EmptyState, LoadingSpinner } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelAppointment, PanelStaff } from '@/types/business-panel';
import { formatAppointmentDate } from '@/utils/date';

export default function BusinessCalendarScreen() {
  const router = useRouter();
  const { businessId } = useOwnedBusiness();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [staffFilter, setStaffFilter] = useState<string | 'ALL'>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const dateStr = format(selectedDate, 'yyyy-MM-dd');

  const appointmentsUrl =
    staffFilter === 'ALL'
      ? `/api/businesses/${businessId}/appointments?date=${dateStr}&limit=50`
      : `/api/businesses/${businessId}/appointments?date=${dateStr}&staffId=${staffFilter}&limit=50`;

  const { data: appointments, isLoading, refetch } = useApiQuery<{ items: PanelAppointment[] }>(
    ['business-calendar', businessId, dateStr, staffFilter],
    appointmentsUrl,
    { enabled: !!businessId },
  );

  const { data: staffList } = useApiQuery<PanelStaff[]>(
    ['business-staff-manage', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const monthLabel = format(selectedDate, 'MMMM yyyy', { locale: tr });

  const goToday = () => setSelectedDate(new Date());

  const sorted = useMemo(
    () => [...(appointments?.items ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [appointments],
  );

  return (
    <View style={styles.container}>
      <View style={styles.monthHeader}>
        <TouchableOpacity onPress={() => setSelectedDate(addDays(selectedDate, -7))}>
          <Text style={styles.navBtn}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.monthTitle}>{monthLabel}</Text>
        <TouchableOpacity onPress={() => setSelectedDate(addDays(selectedDate, 7))}>
          <Text style={styles.navBtn}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.todayBtn} onPress={goToday}>
          <Text style={styles.todayText}>Bugün</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayStrip}>
        {days.map((day) => {
          const selected = isSameDay(day, selectedDate);
          const today = isToday(day);
          return (
            <TouchableOpacity
              key={day.toISOString()}
              style={[styles.dayCell, selected && styles.daySelected, today && styles.dayToday]}
              onPress={() => setSelectedDate(day)}
            >
              <Text style={[styles.dayName, selected && styles.dayTextSelected]}>
                {format(day, 'EEE', { locale: tr })}
              </Text>
              <Text style={[styles.dayNum, selected && styles.dayTextSelected]}>
                {format(day, 'd')}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.staffStrip}>
        <TouchableOpacity
          style={[styles.staffChip, staffFilter === 'ALL' && styles.staffChipActive]}
          onPress={() => setStaffFilter('ALL')}
        >
          <Text style={styles.staffChipText}>Tümü</Text>
        </TouchableOpacity>
        {(staffList ?? []).map((s) => (
          <TouchableOpacity
            key={s.id}
            style={[styles.staffChip, staffFilter === s.id && styles.staffChipActive]}
            onPress={() => setStaffFilter(s.id)}
          >
            <Text style={styles.staffChipText}>
              {s.firstName}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        style={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.listTitle}>{format(selectedDate, 'd MMMM yyyy', { locale: tr })}</Text>
        {isLoading ? (
          <LoadingSpinner />
        ) : sorted.length === 0 ? (
          <EmptyState title="Bu gün randevu yok" />
        ) : (
          sorted.map((ap) => (
            <TouchableOpacity key={ap.id} onPress={() => router.push(`/appointment/${ap.id}`)}>
              <Card padding="md" style={styles.apCard}>
                <View style={styles.apRow}>
                  <Text style={styles.time}>{format(new Date(ap.startTime), 'HH:mm')}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.apName}>
                      {ap.customer.firstName} {ap.customer.lastName}
                    </Text>
                    <Text style={styles.apMeta}>{ap.service.name}</Text>
                  </View>
                  <Badge label={ap.status} variant="neutral" />
                </View>
                <Text style={styles.apMeta}>{formatAppointmentDate(ap.startTime)}</Text>
              </Card>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing[4],
    gap: spacing[2],
  },
  navBtn: { fontSize: 24, color: colors.primary, paddingHorizontal: spacing[2] },
  monthTitle: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary, textAlign: 'center' },
  todayBtn: { paddingHorizontal: spacing[3], paddingVertical: spacing[1], backgroundColor: colors.primaryLight, borderRadius: radius.full },
  todayText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold },
  dayStrip: { paddingHorizontal: spacing[4], maxHeight: 72 },
  dayCell: {
    width: 48,
    alignItems: 'center',
    paddingVertical: spacing[2],
    marginRight: spacing[2],
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  daySelected: { backgroundColor: colors.primary },
  dayToday: { borderWidth: 2, borderColor: colors.secondary },
  dayName: { fontSize: fontSize.xs, color: colors.textSecondary },
  dayNum: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  dayTextSelected: { color: colors.white },
  staffStrip: { paddingHorizontal: spacing[4], marginTop: spacing[3], maxHeight: 44 },
  staffChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
  },
  staffChipActive: { backgroundColor: colors.primaryLight },
  staffChipText: { fontSize: fontSize.sm, color: colors.textPrimary },
  list: { flex: 1, padding: spacing[4] },
  listTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, marginBottom: spacing[3], color: colors.textPrimary },
  apCard: { marginBottom: spacing[2] },
  apRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  time: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primary, width: 48 },
  apName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  apMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
});
