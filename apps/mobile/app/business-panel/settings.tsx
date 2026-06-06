import { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Toast from 'react-native-toast-message';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/services/api';
import { Button, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const DAYS = [
  { key: 0, label: 'Pazartesi' },
  { key: 1, label: 'Salı' },
  { key: 2, label: 'Çarşamba' },
  { key: 3, label: 'Perşembe' },
  { key: 4, label: 'Cuma' },
  { key: 5, label: 'Cumartesi' },
  { key: 6, label: 'Pazar' },
];

interface WorkHour {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

const DEFAULT_HOURS: WorkHour[] = DAYS.map((d) => ({
  dayOfWeek: d.key,
  openTime: '09:00',
  closeTime: '18:00',
  isClosed: d.key === 6, // Sunday closed by default
}));

function WorkHourRow({
  day,
  hour,
  onChange,
}: {
  day: { key: number; label: string };
  hour: WorkHour;
  onChange: (updated: WorkHour) => void;
}) {
  return (
    <View style={styles.dayRow}>
      <View style={styles.dayLabelContainer}>
        <Text style={[styles.dayLabel, hour.isClosed && styles.dayLabelClosed]}>{day.label}</Text>
      </View>

      <Switch
        value={!hour.isClosed}
        onValueChange={(v) => onChange({ ...hour, isClosed: !v })}
        trackColor={{ false: colors.border, true: colors.primaryLight }}
        thumbColor={!hour.isClosed ? colors.primary : colors.outline}
      />

      {!hour.isClosed && (
        <View style={styles.timeRow}>
          <View style={styles.timeInputWrap}>
            <Input
              value={hour.openTime}
              onChangeText={(t) => onChange({ ...hour, openTime: t })}
              placeholder="09:00"
              style={styles.timeInput}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <Text style={styles.timeSep}>–</Text>
          <View style={styles.timeInputWrap}>
            <Input
              value={hour.closeTime}
              onChangeText={(t) => onChange({ ...hour, closeTime: t })}
              placeholder="18:00"
              style={styles.timeInput}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>
      )}

      {hour.isClosed && (
        <View style={styles.closedLabel}>
          <Text style={styles.closedText}>Kapalı</Text>
        </View>
      )}
    </View>
  );
}

export default function BusinessSettingsScreen() {
  const { businessId, isOwner } = useOwnedBusiness();
  const role = useAuthStore((s) => s.user?.role);
  const isStaff = role === 'STAFF';

  // For staff: the /staff/manage endpoint returns only their own profile when role=STAFF
  const { data: staffList } = useApiQuery<{ id: string }[]>(
    ['business-staff-manage-settings', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && isStaff },
  );

  const staffId = isStaff ? (staffList?.[0]?.id ?? null) : null;

  // Fetch hours
  const hoursUrl = isStaff && staffId
    ? `/api/businesses/${businessId}/staff/${staffId}/hours`
    : isOwner
      ? `/api/businesses/${businessId}/hours`
      : null;

  const { data: hoursData, isLoading } = useApiQuery<WorkHour[]>(
    ['work-hours', businessId, staffId],
    hoursUrl!,
    { enabled: !!hoursUrl },
  );

  const [hours, setHours] = useState<WorkHour[]>(DEFAULT_HOURS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (hoursData) {
      // Merge fetched data with defaults for any missing days
      const merged = DAYS.map((d) => {
        const found = (hoursData as WorkHour[]).find((h) => h.dayOfWeek === d.key);
        return found ?? { dayOfWeek: d.key, openTime: '09:00', closeTime: '18:00', isClosed: true };
      });
      setHours(merged);
    }
  }, [hoursData]);

  const updateHour = (dayOfWeek: number, updated: WorkHour) => {
    setHours((prev) => prev.map((h) => (h.dayOfWeek === dayOfWeek ? updated : h)));
  };

  const handleSave = async () => {
    // Validate time format
    const timeRegex = /^\d{2}:\d{2}$/;
    for (const h of hours) {
      if (!h.isClosed) {
        if (!timeRegex.test(h.openTime) || !timeRegex.test(h.closeTime)) {
          Toast.show({ type: 'error', text1: 'Saat formatı HH:mm olmalı (ör: 09:00)' });
          return;
        }
        if (h.openTime >= h.closeTime) {
          const day = DAYS.find((d) => d.key === h.dayOfWeek)?.label;
          Toast.show({ type: 'error', text1: `${day}: Açılış saati kapanış saatinden önce olmalı` });
          return;
        }
      }
    }

    setSaving(true);
    try {
      const url = isStaff && staffId
        ? `/api/businesses/${businessId}/staff/${staffId}/hours`
        : `/api/businesses/${businessId}/hours`;

      await api.put(url, { hours });
      Toast.show({ type: 'success', text1: 'Çalışma saatleri kaydedildi' });
    } catch {
      Toast.show({ type: 'error', text1: 'Kayıt başarısız' });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const pageTitle = isStaff ? 'Çalışma Saatlerim' : 'İşletme Çalışma Saatleri';
  const pageSubtitle = isStaff
    ? 'Müsait olduğunuz günleri ve saatleri ayarlayın'
    : 'Müşterilerin randevu alabileceği saatleri ayarlayın';

  return (
    <View style={styles.container}>
    <ScreenHeader title={pageTitle} />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.subtitle}>{pageSubtitle}</Text>

      <View style={styles.card}>
        {DAYS.map((day) => {
          const hour = hours.find((h) => h.dayOfWeek === day.key) ?? DEFAULT_HOURS[day.key];
          return (
            <WorkHourRow
              key={day.key}
              day={day}
              hour={hour}
              onChange={(updated) => updateHour(day.key, updated)}
            />
          );
        })}
      </View>

      <Button
        title="Kaydet"
        onPress={handleSave}
        loading={saving}
        fullWidth
        style={{ marginTop: spacing[4] }}
      />

      <View style={{ height: spacing[10] }} />
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing[4] },
  subtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[4],
  },

  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },

  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing[2],
  },
  dayLabelContainer: { width: 64 },
  dayLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textPrimary,
  },
  dayLabelClosed: { color: colors.textTertiary },

  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    flex: 1,
  },
  timeInputWrap: { width: 92, minWidth: 80 },
  timeInput: { textAlign: 'center', fontSize: fontSize.sm, paddingHorizontal: 0 },
  timeSep: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    fontWeight: fontWeight.medium,
  },

  closedLabel: {
    flex: 1,
    alignItems: 'flex-end',
  },
  closedText: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    fontStyle: 'italic',
  },
});
