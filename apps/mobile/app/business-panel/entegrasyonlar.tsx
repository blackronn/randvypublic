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
import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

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

export default function EntegrasyonlarScreen() {
  const qc = useQueryClient();
  const { businessId, staffId, staffProfile, business, isOwner, isLoading } = useOwnedBusiness();

  const [autoConfirm, setAutoConfirm] = useState(false);
  const [whatsappConfirmation, setWhatsappConfirmation] = useState(false);
  const [whatsappReminder, setWhatsappReminder] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    if (staffProfile?.autoConfirmAppointments !== undefined) {
      setAutoConfirm(staffProfile.autoConfirmAppointments);
    }
  }, [staffProfile?.autoConfirmAppointments]);

  useEffect(() => {
    setWhatsappConfirmation(business?.whatsappConfirmationEnabled === true);
    setWhatsappReminder(business?.whatsappReminderEnabled === true);
  }, [business?.whatsappConfirmationEnabled, business?.whatsappReminderEnabled]);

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

  const toggleWhatsApp = async (
    key: 'whatsappConfirmationEnabled' | 'whatsappReminderEnabled',
    next: boolean,
  ) => {
    if (!businessId) return;
    const setter = key === 'whatsappConfirmationEnabled' ? setWhatsappConfirmation : setWhatsappReminder;
    setter(next);
    setSaving(key);
    try {
      await api.put(`/api/businesses/${businessId}`, { [key]: next });
      await qc.invalidateQueries({ queryKey: ['owned-business'] });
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
  const whatsappAvailable = isOwner && business?.isApproved === true;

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
                onValueChange={(next) => void toggleWhatsApp('whatsappConfirmationEnabled', next)}
                disabled={!whatsappAvailable || saving !== null}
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
                onValueChange={(next) => void toggleWhatsApp('whatsappReminderEnabled', next)}
                disabled={!whatsappAvailable || saving !== null}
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
            icon="calendar"
            title="Google Takvim"
            subtitle={
              calendar?.connected
                ? `Bağlı${calendar.email ? ` · ${calendar.email}` : ''}`
                : 'Randevularınız Google Takvim’e aktarılsın'
            }
            onPress={() => (calendar?.connected ? disconnectCalendar() : void connectCalendar())}
            right={
              <Text style={[s.action, calendar?.connected && { color: colors.error }]}>
                {calendar?.connected ? 'Kaldır' : 'Bağla'}
              </Text>
            }
          />
        </View>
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
});
