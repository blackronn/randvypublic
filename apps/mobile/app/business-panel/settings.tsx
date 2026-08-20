import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Toast from 'react-native-toast-message';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';
import { api, type ApiSuccessResponse } from '@/services/api';
import { Feather } from '@expo/vector-icons';
import { Button, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

/**
 * Gün anahtarları API/DB ile BİREBİR aynı olmak zorunda: JS `getDay()` düzeni,
 * yani 0=Pazar, 1=Pazartesi ... 6=Cumartesi. Sunucu `getLocalDayOfWeek()` ile
 * bu düzeni kullanıyor, web paneli ve public profil de öyle.
 *
 * Dizinin SIRASI ayrı bir şey: hafta ekranda Pazartesi'den başlasın diye Pazar
 * sona alınmıştır. Sıra serbest, `key` değerleri değildir — buraya 0'dan artan
 * bir numaralandırma yazılırsa her gün bir kayar (Pazar kapatınca Cumartesi
 * kapanır) ve site yanlış gün gösterir.
 */
const DAYS = [
  { key: 1, label: 'Pazartesi' },
  { key: 2, label: 'Salı' },
  { key: 3, label: 'Çarşamba' },
  { key: 4, label: 'Perşembe' },
  { key: 5, label: 'Cuma' },
  { key: 6, label: 'Cumartesi' },
  { key: 0, label: 'Pazar' },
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
  isClosed: d.key === 0, // Pazar varsayılan olarak kapalı
}));

/**
 * Varsayılanı gün NUMARASINA göre verir. Dizi sırası artık gün numarasıyla
 * aynı değil (hafta Pazartesi'den başlıyor, Pazar=0 sonda), bu yüzden
 * `DEFAULT_HOURS[dayOfWeek]` ile indekslemek yanlış günü döndürür.
 */
function defaultHourFor(dayOfWeek: number): WorkHour {
  return (
    DEFAULT_HOURS.find((h) => h.dayOfWeek === dayOfWeek)
    ?? { dayOfWeek, openTime: '09:00', closeTime: '18:00', isClosed: true }
  );
}

type TimeField = 'openTime' | 'closeTime';

interface TimePickerState {
  dayOfWeek: number;
  field: TimeField;
}

function timeToPickerDate(time: string): Date {
  const [hour = '09', minute = '00'] = time.split(':');
  const date = new Date();
  date.setHours(Number.parseInt(hour, 10) || 0, Number.parseInt(minute, 10) || 0, 0, 0);
  return date;
}

function dateToQuarterTime(date: Date): string {
  const rounded = new Date(date);
  rounded.setMinutes(Math.round(rounded.getMinutes() / 15) * 15, 0, 0);
  return `${String(rounded.getHours()).padStart(2, '0')}:${String(rounded.getMinutes()).padStart(2, '0')}`;
}

function WorkHourRow({
  day,
  hour,
  onChange,
  onSelectTime,
}: {
  day: { key: number; label: string };
  hour: WorkHour;
  onChange: (updated: WorkHour) => void;
  onSelectTime: (field: TimeField) => void;
}) {
  return (
    <View style={styles.dayRow}>
      <View style={styles.dayLabelContainer}>
        <Text
          numberOfLines={1}
          style={[styles.dayLabel, hour.isClosed && styles.dayLabelClosed]}
        >
          {day.label}
        </Text>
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
            <TouchableOpacity style={styles.timeButton} onPress={() => onSelectTime('openTime')}>
              <Text numberOfLines={1} style={styles.timeButtonText}>{hour.openTime}</Text>
              <Feather name="chevron-down" size={14} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>
          <Text style={styles.timeSep}>–</Text>
          <View style={styles.timeInputWrap}>
            <TouchableOpacity style={styles.timeButton} onPress={() => onSelectTime('closeTime')}>
              <Text numberOfLines={1} style={styles.timeButtonText}>{hour.closeTime}</Text>
              <Feather name="chevron-down" size={14} color={colors.textTertiary} />
            </TouchableOpacity>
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

function BusinessSettingsScreen() {
  const queryClient = useQueryClient();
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
  const [timePicker, setTimePicker] = useState<TimePickerState | null>(null);
  const [applyPromptSource, setApplyPromptSource] = useState<WorkHour | null>(null);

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

  const updateSelectedTime = (selectedDate: Date): WorkHour | null => {
    if (!timePicker) return null;
    const source = hours.find((hour) => hour.dayOfWeek === timePicker.dayOfWeek);
    if (!source) return null;
    const updated = {
      ...source,
      [timePicker.field]: dateToQuarterTime(selectedDate),
      isClosed: false,
    };
    updateHour(timePicker.dayOfWeek, updated);
    return updated;
  };

  /**
   * Seçilen günün saatini diğer günlere kopyalar.
   *
   * `isClosed` KORUNUR: kapalı gün kapalı kalır. Eskiden burası tüm günleri
   * `isClosed: false` yapıyordu; Pazar'ı kapatıp bu düğmeye basan kullanıcının
   * Pazar'ı sessizce yeniden açılıyor ve sitede "açık" görünüyordu.
   */
  const applyHoursToAllDays = (source: WorkHour) => {
    setHours((prev) => prev.map((hour) => ({
      ...hour,
      openTime: source.openTime,
      closeTime: source.closeTime,
    })));
    setApplyPromptSource(null);
    const closedCount = hours.filter((hour) => hour.isClosed).length;
    Toast.show({
      type: 'success',
      text1: 'Saatler tüm günlere uygulandı',
      text2: closedCount > 0 ? `${closedCount} kapalı gün kapalı bırakıldı` : undefined,
    });
  };

  const showAutofillPrompt = (source: WorkHour) => {
    if (source.isClosed || source.openTime >= source.closeTime) return;
    if (Platform.OS === 'ios') {
      setApplyPromptSource(source);
    } else {
      setTimeout(() => setApplyPromptSource(source), 200);
    }
  };

  const finishTimeSelection = (selectedSource?: WorkHour | null) => {
    const shouldPrompt = timePicker?.field === 'closeTime';
    const source = selectedSource ?? (
      timePicker
        ? hours.find((hour) => hour.dayOfWeek === timePicker.dayOfWeek) ?? null
        : null
    );
    setTimePicker(null);
    if (source && shouldPrompt) showAutofillPrompt(source);
  };

  const handleTimePickerChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'dismissed') {
      setTimePicker(null);
      return;
    }
    const updated = selectedDate ? updateSelectedTime(selectedDate) : null;
    if (Platform.OS !== 'ios') finishTimeSelection(updated);
  };

  const handleSave = async () => {
    if (!businessId) {
      Alert.alert('Kayıt başarısız', 'İşletme bilgisi henüz yüklenmedi. Lütfen tekrar deneyin.');
      return;
    }
    // Validate time format
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const h of hours) {
      if (!h.isClosed) {
        if (!timeRegex.test(h.openTime) || !timeRegex.test(h.closeTime)) {
          Alert.alert('Saatler kaydedilemedi', 'Saat formatı HH:mm olmalı (örnek: 09:00).');
          return;
        }
        if (h.openTime >= h.closeTime) {
          const day = DAYS.find((d) => d.key === h.dayOfWeek)?.label;
          Alert.alert(
            'Saatler kaydedilemedi',
            `${day}: Açılış saati kapanış saatinden önce olmalı.`,
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      const url = isStaff && staffId
        ? `/api/businesses/${businessId}/staff/${staffId}/hours`
        : `/api/businesses/${businessId}/hours`;

      await api.put<ApiSuccessResponse<WorkHour[]>>(url, { hours });

      // PUT başarılı döndükten sonra sunucudan yeniden okuyarak gerçekten kalıcı
      // olduğunu doğrula. Aynı veri React Query önbelleğine de yazılır; ekrandan
      // çıkıp girildiğinde eski saatlerin kısa süreliğine geri gelmesini engeller.
      const verifiedResponse = await api.get<ApiSuccessResponse<WorkHour[]>>(url);
      const verifiedHours = DAYS.map((day) => (
        verifiedResponse.data.data.find((hour) => hour.dayOfWeek === day.key)
        ?? defaultHourFor(day.key)
      ));
      const requestedSignature = hours
        .map((hour) => `${hour.dayOfWeek}:${hour.openTime}:${hour.closeTime}:${hour.isClosed}`)
        .sort()
        .join('|');
      const verifiedSignature = verifiedHours
        .map((hour) => `${hour.dayOfWeek}:${hour.openTime}:${hour.closeTime}:${hour.isClosed}`)
        .sort()
        .join('|');
      if (requestedSignature !== verifiedSignature) {
        throw new Error('Saatler sunucuda doğrulanamadı. Lütfen tekrar deneyin.');
      }
      setHours(verifiedHours);
      queryClient.setQueryData(['work-hours', businessId, staffId], verifiedHours);
      // Menudeki "Isletmeni tamamla" karti "calisma saati" adimini bu kayittan
      // sayar; dusurulmezse menuye donen kullanici eski sayaci gorur.
      void queryClient.invalidateQueries({ queryKey: ['business-setup-status', businessId] });
      Toast.show({ type: 'success', text1: 'Çalışma saatleri kaydedildi' });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Çalışma saatleri kaydedilemedi';
      Alert.alert('Kayıt başarısız', message);
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const pageTitle = isStaff ? 'Çalışma Saatlerim' : 'İşletme Çalışma Saatleri';
  const pageSubtitle = isStaff
    ? 'Müsait olduğunuz günleri ve saatleri ayarlayın'
    : 'Müşterilerin randevu alabileceği saatleri ayarlayın';

  // Haftanın ilk açık ve geçerli günü — "tüm günlere uygula" için kaynak.
  // DAYS sırası Pazartesi ile başladığı için pratikte Pazartesi seçilir.
  const copySourceHour = DAYS
    .map((day) => hours.find((hour) => hour.dayOfWeek === day.key))
    .find((hour): hour is WorkHour => !!hour && !hour.isClosed && hour.openTime < hour.closeTime)
    ?? null;

  const applyPromptCard = applyPromptSource ? (
    <View style={styles.applyPromptCard}>
      <View style={styles.applyPromptIcon}>
        <Feather name="copy" size={22} color={colors.primary} />
      </View>
      <Text style={styles.applyPromptTitle}>Çalışma saatini nasıl uygulayalım?</Text>
      <Text style={styles.applyPromptText}>
        {DAYS.find((day) => day.key === applyPromptSource.dayOfWeek)?.label}{' '}
        için {applyPromptSource.openTime}–{applyPromptSource.closeTime} seçildi.
        {'\n'}Tümüne uygularsan kapalı günler kapalı kalır.
      </Text>
      <Button
        title="Tümüne Uygula"
        onPress={() => applyHoursToAllDays(applyPromptSource)}
        fullWidth
        style={{ marginTop: spacing[4] }}
      />
      <Button
        title="Tek Tek Devam Et"
        variant="outline"
        onPress={() => setApplyPromptSource(null)}
        fullWidth
        style={{ marginTop: spacing[2] }}
      />
    </View>
  ) : null;

  return (
    <View style={styles.container}>
    <ScreenHeader title={pageTitle} />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.subtitle}>{pageSubtitle}</Text>

      {/* Otomatik soru yalnızca kapanış saati seçilince çıkıyor; bir kez
          kapatıldığında geri getirmenin yolu yoktu. Bu satır aynı seçimi
          her zaman erişilebilir kılar. Kaynak: haftanın ilk AÇIK günü. */}
      {copySourceHour ? (
        <TouchableOpacity
          style={styles.copyAllRow}
          onPress={() => setApplyPromptSource(copySourceHour)}
          activeOpacity={0.7}
        >
          <Feather name="copy" size={14} color={colors.primary} />
          <Text style={styles.copyAllText}>
            {DAYS.find((d) => d.key === copySourceHour.dayOfWeek)?.label} saatini
            ({copySourceHour.openTime}–{copySourceHour.closeTime}) tüm günlere uygula
          </Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.card}>
        {DAYS.map((day) => {
          const hour = hours.find((h) => h.dayOfWeek === day.key) ?? defaultHourFor(day.key);
          return (
            <WorkHourRow
              key={day.key}
              day={day}
              hour={hour}
              onChange={(updated) => updateHour(day.key, updated)}
              onSelectTime={(field) => setTimePicker({ dayOfWeek: day.key, field })}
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

    <Modal
      visible={Platform.OS === 'ios' && (!!timePicker || !!applyPromptSource)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        setTimePicker(null);
        setApplyPromptSource(null);
      }}
    >
      <View style={styles.timePickerModalOverlay}>
        <TouchableOpacity
          style={styles.timePickerModalBackdrop}
          activeOpacity={1}
          onPress={() => {
            setTimePicker(null);
            setApplyPromptSource(null);
          }}
        />
        {timePicker ? (
          <View style={styles.nativePickerBox}>
            <Text style={styles.nativePickerTitle}>
              {timePicker.field === 'openTime' ? 'Açılış Saati' : 'Kapanış Saati'}
            </Text>
            <DateTimePicker
              value={timeToPickerDate(
                hours.find((hour) => hour.dayOfWeek === timePicker.dayOfWeek)?.[timePicker.field] ?? '09:00',
              )}
              mode="time"
              display="spinner"
              minuteInterval={15}
              locale="tr-TR"
              is24Hour
              themeVariant="light"
              textColor={colors.textPrimary}
              onChange={handleTimePickerChange}
              style={styles.nativePicker}
            />
            <View style={styles.timePickerModalActions}>
              <Button
                title="Vazgeç"
                variant="outline"
                onPress={() => setTimePicker(null)}
                style={{ flex: 1 }}
              />
              <Button
                title="Tamam"
                onPress={() => finishTimeSelection()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : applyPromptCard}
      </View>
    </Modal>

    {timePicker && Platform.OS !== 'ios' ? (
      <DateTimePicker
        value={timeToPickerDate(
          hours.find((hour) => hour.dayOfWeek === timePicker.dayOfWeek)?.[timePicker.field] ?? '09:00',
        )}
        mode="time"
        display="default"
        minuteInterval={15}
        is24Hour
        onChange={handleTimePickerChange}
      />
    ) : null}

    <Modal
      visible={Platform.OS !== 'ios' && !!applyPromptSource}
      transparent
      animationType="fade"
      onRequestClose={() => setApplyPromptSource(null)}
    >
      <View style={styles.applyPromptOverlay}>
        <TouchableOpacity
          style={styles.applyPromptBackdrop}
          activeOpacity={1}
          onPress={() => setApplyPromptSource(null)}
        />
        {applyPromptCard}
      </View>
    </Modal>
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

  copyAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[2],
    marginBottom: spacing[2],
  },
  copyAllText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.primary,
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
  dayLabelContainer: { width: 68, flexShrink: 0 },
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
  // Sabit genişlik değil: React Native'de `flexShrink` varsayılanı 0 olduğu için
  // `width: 86` verilen iki buton dar ekranda (360dp Android, 375pt iPhone SE)
  // küçülmüyor, satırdan taşıyor ve kapanış saatinin son hanesi kırpılıyordu.
  // `flex: 1` ile ikisi kalan alanı eşit paylaşır, `minWidth: 0` da taşma yerine
  // küçülmelerine izin verir.
  timeInputWrap: { flex: 1, minWidth: 0 },
  timeButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing[1],
  },
  timeButtonText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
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
  nativePickerBox: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[5],
  },
  nativePickerTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  nativePicker: { alignSelf: 'stretch', width: '100%', height: 190 },
  timePickerModalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[5],
  },
  timePickerModalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  timePickerModalActions: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[2] },
  applyPromptOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[5],
  },
  applyPromptBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  applyPromptCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[5],
    alignItems: 'center',
  },
  applyPromptIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary + '15',
    marginBottom: spacing[3],
  },
  applyPromptTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  applyPromptText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
  },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(BusinessSettingsScreen, {
  any: [PERM.HOURS_MANAGE],
  title: 'Çalışma Saatleri',
});
