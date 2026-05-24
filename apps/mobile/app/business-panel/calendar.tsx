import { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';
import { format, addDays, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isToday } from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelAppointment, PanelService, PanelStaff } from '@/types/business-panel';

function appointmentDisplayName(ap: PanelAppointment): string {
  if (ap.isManual && ap.walkInName) return ap.walkInName;
  if (ap.customer) return `${ap.customer.firstName} ${ap.customer.lastName}`;
  return 'Kapıdan Müşteri';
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

export default function BusinessCalendarScreen() {
  const queryClient = useQueryClient();
  const { businessId } = useOwnedBusiness();
  const sheetRef = useRef<GorhomBottomSheet>(null);

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [staffFilter, setStaffFilter] = useState<string | 'ALL'>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  // Manual appointment form
  const [manualStaffId, setManualStaffId] = useState('');
  const [manualServiceId, setManualServiceId] = useState('');
  const [manualTime, setManualTime] = useState('09:00');
  const [manualWalkInName, setManualWalkInName] = useState('');
  const [saving, setSaving] = useState(false);

  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const dateStr = format(selectedDate, 'yyyy-MM-dd');

  const appointmentsUrl =
    staffFilter === 'ALL'
      ? `/api/businesses/${businessId}/appointments?date=${dateStr}&limit=100`
      : `/api/businesses/${businessId}/appointments?date=${dateStr}&staffId=${staffFilter}&limit=100`;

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

  const { data: serviceList } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const openManualSheet = () => {
    setManualStaffId('');
    setManualServiceId('');
    setManualTime('09:00');
    setManualWalkInName('');
    sheetRef.current?.expand();
  };

  const handleCreateManual = async () => {
    if (!businessId || !manualStaffId || !manualServiceId) {
      Toast.show({ type: 'error', text1: 'Personel ve hizmet seçin' });
      return;
    }
    // Validate time format
    const timeRegex = /^\d{2}:\d{2}$/;
    if (!timeRegex.test(manualTime)) {
      Toast.show({ type: 'error', text1: 'Saat formatı HH:mm olmalı' });
      return;
    }
    setSaving(true);
    try {
      const startTime = new Date(`${dateStr}T${manualTime}:00`).toISOString();
      await api.post(`/api/businesses/${businessId}/appointments/manual`, {
        staffId: manualStaffId,
        serviceId: manualServiceId,
        startTime,
        walkInName: manualWalkInName.trim() || undefined,
      });
      Toast.show({ type: 'success', text1: 'Randevu oluşturuldu' });
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Randevu oluşturulamadı' });
    } finally {
      setSaving(false);
    }
  };

  const monthLabel = format(selectedDate, 'MMMM yyyy', { locale: tr });

  const sorted = useMemo(
    () => [...(appointments?.items ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [appointments],
  );

  const activeServices = (serviceList ?? []).filter((s) => s.isActive);

  return (
    <View style={styles.container}>
      {/* Month header */}
      <View style={styles.monthHeader}>
        <TouchableOpacity onPress={() => setSelectedDate(addDays(selectedDate, -30))}>
          <Text style={styles.navBtn}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.monthTitle}>{monthLabel}</Text>
        <TouchableOpacity onPress={() => setSelectedDate(addDays(selectedDate, 30))}>
          <Text style={styles.navBtn}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.todayBtn} onPress={() => setSelectedDate(new Date())}>
          <Text style={styles.todayText}>Bugün</Text>
        </TouchableOpacity>
      </View>

      {/* Day strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayStrip}>
        {days.map((day) => {
          const selected = isSameDay(day, selectedDate);
          const today = isToday(day);
          return (
            <TouchableOpacity
              key={day.toISOString()}
              style={[styles.dayCell, selected && styles.daySelected, today && !selected && styles.dayToday]}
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

      {/* Staff filter strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.staffStrip}>
        <TouchableOpacity
          style={[styles.staffChip, staffFilter === 'ALL' && styles.staffChipActive]}
          onPress={() => setStaffFilter('ALL')}
        >
          <Text style={[styles.staffChipText, staffFilter === 'ALL' && styles.staffChipTextActive]}>
            Tümü
          </Text>
        </TouchableOpacity>
        {(staffList ?? []).map((s) => {
          const chipColor = s.color ?? colors.primary;
          const isActive = staffFilter === s.id;
          return (
            <TouchableOpacity
              key={s.id}
              style={[
                styles.staffChip,
                isActive && { backgroundColor: chipColor + '22', borderColor: chipColor },
              ]}
              onPress={() => setStaffFilter(s.id)}
            >
              <View style={[styles.staffDot, { backgroundColor: chipColor }]} />
              <Text style={[styles.staffChipText, isActive && { color: chipColor, fontWeight: fontWeight.semibold }]}>
                {s.firstName}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Appointment list */}
      <ScrollView
        style={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={styles.listHeader}>
          <Text style={styles.listTitle}>{format(selectedDate, 'd MMMM yyyy, EEEE', { locale: tr })}</Text>
          <Text style={styles.listCount}>{sorted.length} randevu</Text>
        </View>

        {isLoading ? (
          <LoadingSpinner />
        ) : sorted.length === 0 ? (
          <EmptyState
            title="Bu gün randevu yok"
            description="Kapıdan gelen müşteri için randevu oluşturabilirsiniz."
          />
        ) : (
          sorted.map((ap) => {
            const staffColor = ap.staff?.color ?? colors.primary;
            return (
              <View key={ap.id} style={[styles.apCard, { borderLeftColor: staffColor }]}>
                {/* Time + name row */}
                <View style={styles.apRow}>
                  <Text style={[styles.time, { color: staffColor }]}>
                    {format(new Date(ap.startTime), 'HH:mm')}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.apName}>{appointmentDisplayName(ap)}</Text>
                    <Text style={styles.apMeta}>
                      {ap.service.name} · {ap.staff.firstName} {ap.staff.lastName}
                    </Text>
                    {ap.isManual && (
                      <Text style={styles.walkInBadge}>Kapıdan Müşteri</Text>
                    )}
                  </View>
                  <Badge label={statusLabel(ap.status)} variant={statusVariant(ap.status)} />
                </View>

                {/* End time */}
                <Text style={styles.endTime}>
                  {format(new Date(ap.startTime), 'HH:mm')} – {format(new Date(ap.endTime), 'HH:mm')} · {ap.service.durationMinutes} dk
                </Text>
              </View>
            );
          })
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FAB — create manual appointment (owner & staff both allowed) */}
      <TouchableOpacity style={styles.fab} onPress={openManualSheet} activeOpacity={0.85}>
        <Feather name="plus" size={24} color={colors.white} />
      </TouchableOpacity>

      {/* Manual Appointment Bottom Sheet */}
      <AppBottomSheet ref={sheetRef} title="Randevu Oluştur" snapPoints={['80%']}>
        <Text style={styles.sheetDate}>
          {format(selectedDate, 'd MMMM yyyy, EEEE', { locale: tr })}
        </Text>

        <Text style={styles.fieldLabel}>Saat (HH:mm)</Text>
        <Input
          value={manualTime}
          onChangeText={setManualTime}
          placeholder="09:00"
          keyboardType="numbers-and-punctuation"
        />

        <Text style={styles.fieldLabel}>Müşteri Adı (isteğe bağlı)</Text>
        <Input
          value={manualWalkInName}
          onChangeText={setManualWalkInName}
          placeholder="Kapıdan müşteri için boş bırakın"
        />

        <Text style={styles.fieldLabel}>Personel</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectorStrip}>
          {(staffList ?? []).map((s) => {
            const chipColor = s.color ?? colors.primary;
            const isSelected = manualStaffId === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[
                  styles.selectorChip,
                  isSelected && { backgroundColor: chipColor, borderColor: chipColor },
                ]}
                onPress={() => setManualStaffId(s.id)}
              >
                <Text style={[styles.selectorChipText, isSelected && { color: colors.white }]}>
                  {s.firstName} {s.lastName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.fieldLabel}>Hizmet</Text>
        <ScrollView style={{ maxHeight: 180 }} showsVerticalScrollIndicator={false}>
          {activeServices.map((s) => {
            const isSelected = manualServiceId === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.serviceRow, isSelected && styles.serviceRowActive]}
                onPress={() => setManualServiceId(s.id)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.serviceName, isSelected && { color: colors.primary }]}>{s.name}</Text>
                  <Text style={styles.serviceMeta}>{s.durationMinutes} dk · ₺{s.price}</Text>
                </View>
                {isSelected && <Feather name="check" size={16} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Button
          title="Randevu Oluştur"
          onPress={handleCreateManual}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },

  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    paddingBottom: spacing[2],
    gap: spacing[2],
  },
  navBtn: { fontSize: 24, color: colors.primary, paddingHorizontal: spacing[2] },
  monthTitle: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  todayBtn: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    backgroundColor: colors.primaryLight,
    borderRadius: radius.full,
  },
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
  dayToday: { borderWidth: 2, borderColor: colors.primary },
  dayName: { fontSize: fontSize.xs, color: colors.textSecondary },
  dayNum: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  dayTextSelected: { color: colors.white },

  staffStrip: { paddingHorizontal: spacing[4], marginTop: spacing[3], maxHeight: 44 },
  staffChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
    borderWidth: 1,
    borderColor: colors.border,
  },
  staffChipActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  staffChipText: { fontSize: fontSize.sm, color: colors.textSecondary },
  staffChipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  staffDot: { width: 8, height: 8, borderRadius: 4 },

  list: { flex: 1, paddingHorizontal: spacing[4], paddingTop: spacing[3] },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing[3],
  },
  listTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  listCount: { fontSize: fontSize.sm, color: colors.textSecondary },

  apCard: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: spacing[3],
    marginBottom: spacing[2],
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  apRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  time: { fontSize: fontSize.md, fontWeight: fontWeight.bold, width: 44, paddingTop: 1 },
  apName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  apMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  walkInBadge: {
    fontSize: fontSize.xs,
    color: colors.warning,
    fontWeight: fontWeight.medium,
    marginTop: 2,
  },
  endTime: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[2],
    marginLeft: 44 + spacing[3],
  },

  fab: {
    position: 'absolute',
    right: spacing[5],
    bottom: spacing[6],
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
      android: { elevation: 6 },
    }),
  },

  // Bottom sheet
  sheetDate: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[4],
  },
  fieldLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing[2],
    marginTop: spacing[3],
  },
  selectorStrip: { maxHeight: 48, marginBottom: spacing[2] },
  selectorChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
  },
  selectorChipText: { fontSize: fontSize.sm, color: colors.textPrimary },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing[3],
    borderRadius: radius.md,
    marginBottom: spacing[1],
    backgroundColor: colors.surface,
  },
  serviceRowActive: { backgroundColor: colors.primaryLight },
  serviceName: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },
  serviceMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
});
