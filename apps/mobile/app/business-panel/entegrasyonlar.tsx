/**
 * Entegrasyonlar
 *
 * Daha önce farklı ekranlara dağılmış ayarların tek yeri:
 *  - Randevuları otomatik onaylama (eskiden Menü ekranındaki kart)
 *  - WhatsApp onay/hatırlatma mesajları (eskiden İşletme Bilgileri ekranı)
 *  - Takvim entegrasyonu (eskiden yalnızca Takvim ekranından)
 *
 * Ayarlar mevcut API uçlarını ve veritabanı alanlarını kullanır; yeni alan
 * eklenmedi, dolayısıyla kayıtlı değerler olduğu gibi korunur.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { api } from '@/services/api';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import {
  clearDefaultCalendar,
  getSavedCalendar,
  getWritableCalendars,
  isAutoSyncEnabled,
  requestCalendarPermission,
  saveDefaultCalendar,
  setAutoSyncEnabled,
  type WritableCalendar,
} from '@/utils/google-calendar';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

interface CalendarStatus {
  connected: boolean;
  email?: string | null;
}

function Row({
  icon,
  title,
  subtitle,
  right,
  onPress,
  disabled,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
  right?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <View style={[s.row, disabled && { opacity: 0.55 }]}>
      <View style={s.rowIcon}>
        <Feather name={icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{title}</Text>
        <Text style={s.rowSubtitle}>{subtitle}</Text>
      </View>
      {right}
    </View>
  );

  return onPress ? (
    <TouchableOpacity activeOpacity={0.75} onPress={onPress} disabled={disabled}>
      {content}
    </TouchableOpacity>
  ) : content;
}

function EntegrasyonlarScreen() {
  const qc = useQueryClient();
  const { businessId, staffId, staffProfile, business, isLoading, isOwner } = useOwnedBusiness();
  const perm = useMyPermissions();
  const canManageSettings = isOwner || perm.has(PERM.SETTINGS_MANAGE);

  const [autoConfirm, setAutoConfirm] = useState(false);
  const [whatsappConfirmation, setWhatsappConfirmation] = useState(false);
  const [whatsappReminder, setWhatsappReminder] = useState(false);
  const [checkoutReminder, setCheckoutReminder] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  /**
   * Cihaz takvimi (Apple/iCloud, Google hesabı ya da yerel takvim).
   * Randevular seçilen takvime yazılır; o takvim bir hesapla senkronlanıyorsa
   * ilgili uygulamada da görünür.
   */
  const [deviceCalendar, setDeviceCalendar] = useState<WritableCalendar | null>(null);
  const [calendarChoices, setCalendarChoices] = useState<WritableCalendar[]>([]);
  const [calendarPickerOpen, setCalendarPickerOpen] = useState(false);
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [autoSyncOn, setAutoSyncOn] = useState(false);

  // Kayıtlı cihaz takvimi ve otomatik senkron tercihi.
  const refreshDeviceCalendar = useCallback(async () => {
    try {
      const calendars = await getWritableCalendars();
      setDeviceCalendar(await getSavedCalendar(calendars));
    } catch {
      /* izin yoksa sessiz geç — kullanıcı seçime girince izin istenir */
    }
  }, []);

  useEffect(() => {
    void isAutoSyncEnabled().then(setAutoSyncOn);
    void refreshDeviceCalendar();
  }, [refreshDeviceCalendar]);

  const openCalendarPicker = async () => {
    setLoadingCalendars(true);
    try {
      const permitted = await requestCalendarPermission();
      if (!permitted) {
        Alert.alert(
          'Takvim İzni Gerekli',
          'Randevuları cihaz takvimine aktarabilmek için ayarlardan takvim iznini ver.',
        );
        return;
      }
      const calendars = await getWritableCalendars();
      if (calendars.length === 0) {
        Alert.alert('Takvim bulunamadı', 'Cihazında yazılabilir bir takvim yok.');
        return;
      }
      setCalendarChoices(calendars);
      setCalendarPickerOpen(true);
    } catch {
      Alert.alert('Takvimler okunamadı', 'Lütfen tekrar deneyin.');
    } finally {
      setLoadingCalendars(false);
    }
  };

  const chooseCalendar = async (calendar: WritableCalendar) => {
    await saveDefaultCalendar(calendar.id);
    setDeviceCalendar(calendar);
    setCalendarPickerOpen(false);
    // İlk seçimde otomatik senkronu aç — kullanıcı ayrıca uğraşmasın.
    if (!autoSyncOn) {
      await setAutoSyncEnabled(true);
      setAutoSyncOn(true);
    }
    Toast.show({ type: 'success', text1: `${calendar.title} seçildi` });
  };

  const disconnectDeviceCalendar = () => {
    Alert.alert('Cihaz takvimi bağlantısını kaldır', 'Randevular artık bu takvime aktarılmasın mı?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          await clearDefaultCalendar();
          await setAutoSyncEnabled(false);
          setDeviceCalendar(null);
          setAutoSyncOn(false);
          Toast.show({ type: 'success', text1: 'Bağlantı kaldırıldı' });
        },
      },
    ]);
  };

  const toggleAutoSync = async (next: boolean) => {
    if (next && !deviceCalendar) {
      await openCalendarPicker();
      return;
    }
    await setAutoSyncEnabled(next);
    setAutoSyncOn(next);
  };

  useEffect(() => {
    if (staffProfile?.autoConfirmAppointments !== undefined) {
      setAutoConfirm(staffProfile.autoConfirmAppointments);
    }
  }, [staffProfile?.autoConfirmAppointments]);

  useEffect(() => {
    setWhatsappConfirmation(business?.whatsappConfirmationEnabled === true);
    setWhatsappReminder(business?.whatsappReminderEnabled === true);
    setCheckoutReminder(business?.checkoutReminderEnabled !== false);
  }, [business?.whatsappConfirmationEnabled, business?.whatsappReminderEnabled, business?.checkoutReminderEnabled]);

  const { data: calendar, refetch: refetchCalendar } = useApiQuery<CalendarStatus>(
    ['biz-calendar-status', businessId],
    `/api/calendar/google/status?businessId=${businessId}`,
    { enabled: !!businessId, retry: false },
  );

  const toggleAutoConfirm = async (next: boolean) => {
    if (!businessId || !staffId) {
      Toast.show({ type: 'error', text1: 'Personel profili bulunamadı' });
      return;
    }
    setAutoConfirm(next);
    setSaving('autoConfirm');
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/auto-confirm`, {
        autoConfirmAppointments: next,
      });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
      Toast.show({
        type: 'success',
        text1: next ? 'Otomatik onay açık' : 'Otomatik onay kapalı',
      });
    } catch {
      setAutoConfirm(!next);
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(null);
    }
  };

  const toggleBusinessSetting = async (
    key: 'whatsappConfirmationEnabled' | 'whatsappReminderEnabled' | 'checkoutReminderEnabled',
    next: boolean,
  ) => {
    if (!businessId || saving) return;
    const setter =
      key === 'whatsappConfirmationEnabled'
        ? setWhatsappConfirmation
        : key === 'whatsappReminderEnabled'
        ? setWhatsappReminder
        : setCheckoutReminder;
    setter(next);
    setSaving(key);
    try {
      await api.put(`/api/businesses/${businessId}`, { [key]: next });
      qc.setQueryData(['auth', 'me', 'business'], (old: any) => {
        if (!old) return old;
        const currentBiz = old.ownedBusiness ?? old.data?.ownedBusiness;
        if (!currentBiz) return old;
        return {
          ...old,
          ownedBusiness: { ...currentBiz, [key]: next },
        };
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
      Toast.show({ type: 'success', text1: 'Ayar kaydedildi' });
    } catch (e: any) {
      setter(!next);
      Toast.show({
        type: 'error',
        text1: 'Güncelleme başarısız',
        text2: e?.response?.data?.message,
      });
    } finally {
      setSaving(null);
    }
  };

  const connectCalendar = async () => {
    if (!businessId) return;
    try {
      const res = await api.post<{ data: { authUrl: string } }>(
        '/api/calendar/google/auth-url',
        { businessId, returnUrl: 'randvy://business-panel/entegrasyonlar' },
      );
      const url = res.data?.data?.authUrl;
      if (url) await Linking.openURL(url);
    } catch {
      Toast.show({ type: 'error', text1: 'Takvim bağlantısı başlatılamadı' });
    }
  };

  const disconnectCalendar = () => {
    Alert.alert('Takvim bağlantısını kaldır', 'Google Takvim bağlantısı kaldırılsın mı?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete('/api/calendar/google', { data: { businessId } });
            await refetchCalendar();
            Toast.show({ type: 'success', text1: 'Bağlantı kaldırıldı' });
          } catch {
            Toast.show({ type: 'error', text1: 'Bağlantı kaldırılamadı' });
          }
        },
      },
    ]);
  };

  // WhatsApp yalnızca onaylı ve aboneliği geçerli işletmelerde kullanılabilir.
  //
  // Yetki kontrolu burada TEKRARLANMIYOR: ekranin kendisi zaten
  // `settings.manage` ile aciliyor (bkz. dosya sonundaki withPermission).
  // Ek bir `isOwner` sarti, yetkilendirilmis personelden ayari sebepsiz
  // gizlerdi.
  const whatsappAvailable = business?.isApproved === true && canManageSettings;

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Entegrasyonlar" />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <Text style={s.section}>RANDEVU</Text>
        <View style={s.card}>
          <Row
            icon="check-circle"
            title="Randevuları otomatik onayla"
            subtitle="Sana alınan randevular onay beklemeden onaylanır"
            right={
              <Switch
                value={autoConfirm}
                onValueChange={(next) => void toggleAutoConfirm(next)}
                disabled={saving !== null || !staffId}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={autoConfirm ? colors.primary : colors.outline}
              />
            }
          />
          <View style={s.divider} />
          <Row
            icon="bell"
            title="Randevu sonrası bildirimi"
            subtitle="Randevu bittiğinde adisyon/tahsilat almayı hatırlatan bildirim gönderilir"
            right={
              <Switch
                value={checkoutReminder}
                onValueChange={(next) => void toggleBusinessSetting('checkoutReminderEnabled', next)}
                disabled={!canManageSettings}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={checkoutReminder ? colors.primary : colors.outline}
              />
            }
          />
        </View>

        <Text style={s.section}>MESAJ BİLDİRİMLERİ</Text>
        <View style={s.card}>
          <Row
            icon="message-circle"
            title="Randevu onay mesajı"
            subtitle="Randevu onaylandığında müşteriye WhatsApp mesajı gönderilir"
            disabled={!whatsappAvailable}
            right={
              <Switch
                value={whatsappConfirmation}
                onValueChange={(next) => void toggleBusinessSetting('whatsappConfirmationEnabled', next)}
                disabled={!whatsappAvailable || !canManageSettings}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={whatsappConfirmation ? colors.primary : colors.outline}
              />
            }
          />
          <View style={s.divider} />
          <Row
            icon="bell"
            title="Randevu hatırlatma mesajı"
            subtitle="Randevudan önce müşteriye hatırlatma gönderilir"
            disabled={!whatsappAvailable}
            right={
              <Switch
                value={whatsappReminder}
                onValueChange={(next) => void toggleBusinessSetting('whatsappReminderEnabled', next)}
                disabled={!whatsappAvailable || !canManageSettings}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={whatsappReminder ? colors.primary : colors.outline}
              />
            }
          />
        </View>
        {!whatsappAvailable && (
          <Text style={s.hint}>
            Mesaj bildirimleri için işletmenizin onaylı olması ve aktif aboneliğinizin bulunması
            gerekir.
          </Text>
        )}

        <Text style={s.section}>TAKVİM</Text>
        <View style={s.card}>
          <Row
            icon="cloud"
            title="Google Takvim"
            subtitle={
              calendar?.connected
                ? `Bağlı${calendar.email ? ` · ${calendar.email}` : ''}`
                : 'Randevularınız Google hesabınıza aktarılsın'
            }
            onPress={() => (calendar?.connected ? disconnectCalendar() : void connectCalendar())}
            right={
              <Text style={[s.action, calendar?.connected && { color: colors.error }]}>
                {calendar?.connected ? 'Kaldır' : 'Bağla'}
              </Text>
            }
          />

          <View style={s.divider} />

          {/* Apple/iCloud dahil cihazdaki tüm yazılabilir takvimler. */}
          <Row
            icon="smartphone"
            title="Apple / Cihaz Takvimi"
            subtitle={
              deviceCalendar
                ? `${deviceCalendar.title}${deviceCalendar.source ? ` · ${deviceCalendar.source}` : ''}`
                : 'Apple, iCloud veya cihazdaki başka bir takvimi seç'
            }
            onPress={() => (deviceCalendar ? disconnectDeviceCalendar() : void openCalendarPicker())}
            right={
              loadingCalendars ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={[s.action, deviceCalendar && { color: colors.error }]}>
                  {deviceCalendar ? 'Kaldır' : 'Seç'}
                </Text>
              )
            }
          />

          {deviceCalendar && (
            <>
              <View style={s.divider} />
              <Row
                icon="refresh-cw"
                title="Otomatik senkron"
                subtitle="Yeni randevular seçili takvime kendiliğinden eklenir"
                right={
                  <Switch
                    value={autoSyncOn}
                    onValueChange={(next) => void toggleAutoSync(next)}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={autoSyncOn ? colors.primary : colors.outline}
                  />
                }
              />
            </>
          )}
        </View>
        <Text style={s.hint}>
          Takvim aktarımı yalnızca size atanmış randevuları kapsar.
        </Text>

        {/* Cihaz takvimi seçici */}
        <Modal
          visible={calendarPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setCalendarPickerOpen(false)}
        >
          <TouchableOpacity
            style={s.modalBackdrop}
            activeOpacity={1}
            onPress={() => setCalendarPickerOpen(false)}
          >
            <View style={s.modalCard}>
              <Text style={s.modalTitle}>Takvim seç</Text>
              {calendarChoices.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={s.modalRow}
                  onPress={() => void chooseCalendar(item)}
                  activeOpacity={0.75}
                >
                  <View style={[s.modalDot, { backgroundColor: item.color || colors.primary }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{item.title}</Text>
                    <Text style={s.rowSubtitle}>{item.source}</Text>
                  </View>
                  {deviceCalendar?.id === item.id && (
                    <Feather name="check" size={16} color={colors.primary} />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing[4], paddingBottom: spacing[10] },
  section: {
    fontSize: fontSize.xs, fontWeight: fontWeight.bold as any, color: colors.textTertiary,
    letterSpacing: 0.8, marginTop: spacing[4], marginBottom: spacing[2],
  },
  card: {
    borderRadius: radius.lg, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  rowIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primaryLight + '30',
  },
  rowTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  rowSubtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 60 },
  action: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[2], lineHeight: 17 },
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center', justifyContent: 'center', padding: spacing[5],
  },
  modalCard: {
    width: '100%', borderRadius: radius.lg, backgroundColor: colors.surface,
    padding: spacing[4], gap: spacing[1],
  },
  modalTitle: {
    fontSize: fontSize.md, fontWeight: fontWeight.bold as any,
    color: colors.textPrimary, marginBottom: spacing[2],
  },
  modalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[3] },
  modalDot: { width: 10, height: 10, borderRadius: 5 },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(EntegrasyonlarScreen, {
  any: [PERM.SETTINGS_VIEW, PERM.SETTINGS_MANAGE],
  title: 'Entegrasyonlar',
});
