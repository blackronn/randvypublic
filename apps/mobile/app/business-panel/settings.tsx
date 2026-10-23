import { useEffect, useRef, useState } from 'react';
import {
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
  const { business, businessId, isOwner } = useOwnedBusiness();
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
  const [slotInterval, setSlotInterval] = useState<number>(15);
  // Otomatik kayit durumu: ekranda Kaydet dugmesi yok, her degisiklik aninda
  // sunucuya yazilir; bu satir kullaniciya ne oldugunu soyler.
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [timePicker, setTimePicker] = useState<TimePickerState | null>(null);
  const [applyPromptSource, setApplyPromptSource] = useState<WorkHour | null>(null);
  // Ayni anda tek PUT: kayit surerken gelen degisiklik beklemeye alinir,
  // bitince en guncel hali gonderilir (son yazan kazanir, tam liste gider).
  const inFlightRef = useRef(false);
  const pendingRef = useRef<WorkHour[] | null>(null);
  // "Vazgec" icin: secici acilmadan onceki deger; iOS carkta cevirirken
  // state canli guncellendigi icin geri donus buradan yapilir.
  const pickerBackupRef = useRef<WorkHour | null>(null);

  useEffect(() => {
    if (business?.slotIntervalMinutes) {
      setSlotInterval(business.slotIntervalMinutes);
    }
  }, [business?.slotIntervalMinutes]);

  useEffect(() => {
    if (hoursData) {
      // Kayit surerken (veya kuyrukta degisiklik varken) sunucudan donen eski
      // veri kullanicinin az once yaptigi degisikligi ezmemeli.
      if (inFlightRef.current || pendingRef.current) return;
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

  /** handleSave'den tasindi: gecersiz durum sunucuya hic gonderilmez. */
  const validateHours = (list: WorkHour[]): string | null => {
    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const h of list) {
      if (h.isClosed) continue;
      if (!timeRegex.test(h.openTime) || !timeRegex.test(h.closeTime)) {
        return 'Saat formatı HH:mm olmalı (örnek: 09:00).';
      }
      if (h.openTime >= h.closeTime) {
        const day = DAYS.find((d) => d.key === h.dayOfWeek)?.label;
        return `${day}: Açılış saati kapanış saatinden önce olmalı.`;
      }
    }
    return null;
  };

  const changeSlotInterval = async (val: number) => {
    setSlotInterval(val);
    if (!businessId) return;
    setSaveState('saving');
    try {
      await api.put(`/api/businesses/${businessId}`, { slotIntervalMinutes: val });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
      void queryClient.invalidateQueries({ queryKey: ['business-detail'] });
      setSaveState('saved');
      Toast.show({ type: 'success', text1: 'Randevu aralığı güncellendi' });
    } catch {
      setSaveState('error');
      Toast.show({ type: 'error', text1: 'Randevu aralığı kaydedilemedi' });
    }
  };

  const persist = async (next: WorkHour[]) => {
    if (!businessId) return;
    if (inFlightRef.current) {
      pendingRef.current = next;
      return;
    }
    inFlightRef.current = true;
    setSaveState('saving');
    try {
      const url = isStaff && staffId
        ? `/api/businesses/${businessId}/staff/${staffId}/hours`
        : `/api/businesses/${businessId}/hours`;
      const body = isStaff && staffId
        ? { hours: next }
        : { hours: next, slotIntervalMinutes: slotInterval };
      await api.put<ApiSuccessResponse<WorkHour[]>>(url, body);
      queryClient.setQueryData(['work-hours', businessId, staffId], next);
      // Menudeki "Isletmeni tamamla" karti "calisma saati" adimini bu kayittan
      // sayar; dusurulmezse menuye donen kullanici eski sayaci gorur.
      void queryClient.invalidateQueries({ queryKey: ['business-setup-status', businessId] });
      setSaveState('saved');
    } catch {
      setSaveState('error');
      Toast.show({
        type: 'error',
        text1: 'Değişiklik kaydedilemedi',
        text2: 'Bağlantıyı kontrol edin; alttaki satıra dokunarak tekrar deneyin.',
      });
    } finally {
      inFlightRef.current = false;
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending) void persist(pending);
    }
  };

  /**
   * Otomatik kaydin tek girisi: state'i gunceller, gecerliyse aninda sunucuya
   * yazar. Gecersizse (ornegin acilis >= kapanis) kayit YAPILMAZ; kullanici
   * uyarilir ve sorunu duzeltecegi bir sonraki secimde tum liste kaydedilir.
   */
  const commitHours = (next: WorkHour[]) => {
    setHours(next);
    const problem = validateHours(next);
    if (problem) {
      setSaveState('error');
      Toast.show({ type: 'error', text1: 'Kaydedilmedi', text2: problem });
      return;
    }
    void persist(next);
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
    const next = hours.map((hour) => ({
      ...hour,
      openTime: source.openTime,
      closeTime: source.closeTime,
    }));
    setApplyPromptSource(null);
    commitHours(next);
    const closedCount = next.filter((hour) => hour.isClosed).length;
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
    pickerBackupRef.current = null;
    // Secilen saat aninda kalici olur; ayrica Kaydet'e basmak gerekmez.
    if (source) {
      commitHours(hours.map((h) => (h.dayOfWeek === source.dayOfWeek ? source : h)));
    }
    if (source && shouldPrompt) showAutofillPrompt(source);
  };

  /** "Vazgeç": iOS carkinin canli yazdigi degeri secici oncesine dondurur. */
  const cancelTimeSelection = () => {
    const backup = pickerBackupRef.current;
    pickerBackupRef.current = null;
    setTimePicker(null);
    if (backup) {
      setHours((prev) => prev.map((h) => (h.dayOfWeek === backup.dayOfWeek ? backup : h)));
    }
  };

  const handleTimePickerChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'dismissed') {
      setTimePicker(null);
      return;
    }
    const updated = selectedDate ? updateSelectedTime(selectedDate) : null;
    if (Platform.OS !== 'ios') finishTimeSelection(updated);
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

      {!isStaff && (
        <View style={styles.intervalCard}>
          <Text style={styles.sectionHeaderTitle}>Randevu Başlangıç Aralığı</Text>
          <Text style={styles.intervalSub}>
            Müşterilerin randevu alırken göreceği saat periyodu:
          </Text>
          <View style={styles.intervalRow}>
            {[
              { val: 15, label: '15 dk', desc: 'Varsayılan' },
              { val: 30, label: '30 dk', desc: '' },
              { val: 45, label: '45 dk', desc: '' },
              { val: 60, label: '60 dk', desc: '' },
            ].map((opt) => {
              const active = slotInterval === opt.val;
              return (
                <TouchableOpacity
                  key={opt.val}
                  activeOpacity={0.7}
                  onPress={() => void changeSlotInterval(opt.val)}
                  style={[styles.intervalChip, active && styles.intervalChipActive]}
                >
                  <Text style={[styles.intervalChipText, active && styles.intervalChipTextActive]}>
                    {opt.label}
                  </Text>
                  {opt.desc ? (
                    <Text style={[styles.intervalChipDesc, active && styles.intervalChipDescActive]}>
                      {opt.desc}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.intervalHint}>
            {slotInterval === 45
              ? 'Örnek: 09:00, 09:45, 10:30, 11:15... şeklinde 45 dakikada bir başlar.'
              : slotInterval === 30
                ? 'Örnek: 09:00, 09:30, 10:00, 10:30... şeklinde 30 dakikada bir başlar.'
                : slotInterval === 60
                  ? 'Örnek: 09:00, 10:00, 11:00... şeklinde saat başı başlar.'
                  : 'Örnek: 09:00, 09:15, 09:30, 09:45... şeklinde 15 dakikada bir başlar.'}
          </Text>
        </View>
      )}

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
              onChange={(updated) =>
                commitHours(hours.map((h) => (h.dayOfWeek === day.key ? updated : h)))}
              onSelectTime={(field) => {
                pickerBackupRef.current = hours.find((h) => h.dayOfWeek === day.key) ?? null;
                setTimePicker({ dayOfWeek: day.key, field });
              }}
            />
          );
        })}
      </View>

      {/* Otomatik kayit durumu: Kaydet dugmesi yok, her degisiklik aninda
          sunucuya yazilir. Hata halinde satira dokunmak son hali yeniden yollar. */}
      <TouchableOpacity
        style={styles.saveStatusRow}
        disabled={saveState !== 'error'}
        onPress={() => commitHours(hours)}
        activeOpacity={0.7}
      >
        <Feather
          name={saveState === 'error' ? 'alert-circle' : saveState === 'saving' ? 'loader' : 'check-circle'}
          size={14}
          color={saveState === 'error' ? colors.error : colors.textTertiary}
        />
        <Text style={[styles.saveStatusText, saveState === 'error' && styles.saveStatusError]}>
          {saveState === 'saving'
            ? 'Kaydediliyor…'
            : saveState === 'saved'
              ? 'Değişiklikler kaydedildi'
              : saveState === 'error'
                ? 'Kaydedilemedi — tekrar denemek için dokun'
                : 'Değişiklikler otomatik kaydedilir'}
        </Text>
      </TouchableOpacity>

      <View style={{ height: spacing[10] }} />
    </ScrollView>

    <Modal
      visible={Platform.OS === 'ios' && (!!timePicker || !!applyPromptSource)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (timePicker) finishTimeSelection();
        setApplyPromptSource(null);
      }}
    >
      <View style={styles.timePickerModalOverlay}>
        <TouchableOpacity
          style={styles.timePickerModalBackdrop}
          activeOpacity={1}
          onPress={() => {
            // Disari dokunmak secimi ONAYLAR: ekranda gorunen saat kalir ve
            // kaydedilir; geri almak icin "Vazgec" var.
            if (timePicker) finishTimeSelection();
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
                onPress={cancelTimeSelection}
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

  intervalCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing[4],
    marginBottom: spacing[4],
  },
  sectionHeaderTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  intervalSub: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing[3],
  },
  intervalRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  intervalChip: {
    flex: 1,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[1],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  intervalChipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  intervalChipTextActive: {
    color: colors.primary,
    fontWeight: fontWeight.bold,
  },
  intervalChipDesc: {
    fontSize: 9,
    color: colors.textTertiary,
    marginTop: 1,
  },
  intervalChipDescActive: {
    color: colors.primary,
  },
  intervalHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[3],
    lineHeight: 16,
  },

  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },

  saveStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    marginTop: spacing[2],
  },
  saveStatusText: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
  },
  saveStatusError: {
    color: colors.error,
    fontWeight: fontWeight.medium,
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
