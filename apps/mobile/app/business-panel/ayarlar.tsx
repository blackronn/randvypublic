import { useState, useEffect } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface SettingItem {
  icon: keyof typeof Feather.glyphMap;
  iconBg: string;
  title: string;
  subtitle: string;
  href: string;
}

interface BusinessSubscription {
  status: 'TRIALING' | 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  endDate: string;
}

type WhatsAppPreference = 'whatsappConfirmationEnabled' | 'whatsappReminderEnabled';

const SETTINGS: SettingItem[] = [
  {
    icon: 'scissors',
    iconBg: '#0c8a5c',
    title: 'Hizmetler Kurulumu',
    subtitle: 'Hizmet ekle, düzenle ve kategorilere ayır',
    href: '/business-panel/services',
  },
  {
    icon: 'clock',
    iconBg: '#10b981',
    title: 'Çalışma Saatleri',
    subtitle: 'Açılış saatlerini ve tatil günlerini ayarla',
    href: '/business-panel/settings',
  },
  {
    icon: 'users',
    iconBg: '#f59e0b',
    title: 'Personel Yönetimi',
    subtitle: 'Personel ekle, düzenle ve izinleri yönet',
    href: '/business-panel/staff',
  },
  {
    icon: 'briefcase',
    iconBg: '#3b82f6',
    title: 'İşletme Bilgileri & Galeri',
    subtitle: 'İşletme adı, adres, iletişim ve fotoğrafları düzenle',
    href: '/business-panel/profile',
  },
];

function SettingRow({ item }: { item: SettingItem }) {
  const router = useRouter();
  return (
    <TouchableOpacity
      style={s.row}
      activeOpacity={0.65}
      onPress={() => router.push(item.href as any)}
    >
      <View style={[s.iconBox, { backgroundColor: item.iconBg + '18' }]}>
        <Feather name={item.icon} size={20} color={item.iconBg} />
      </View>
      <View style={s.rowTexts}>
        <Text style={s.rowTitle}>{item.title}</Text>
        <Text style={s.rowSub}>{item.subtitle}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.textTertiary} />
    </TouchableOpacity>
  );
}

export default function AyarlarScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { business, businessId, staffId, staffProfile } = useOwnedBusiness();
  // Owner ve personel yalnızca KENDİ randevuları için otomatik onay açar.
  const role = useAuthStore((st) => st.user?.role);
  const isOwner = role === 'BUSINESS_OWNER';

  const { data: subscription, isLoading: subscriptionLoading } = useApiQuery<BusinessSubscription | null>(
    ['business-subscription', businessId],
    `/api/businesses/${businessId}/subscription`,
    { enabled: !!businessId && isOwner },
  );
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [whatsappConfirmation, setWhatsappConfirmation] = useState(false);
  const [whatsappReminder, setWhatsappReminder] = useState(false);
  const [whatsappSaving, setWhatsappSaving] = useState<WhatsAppPreference | null>(null);

  useEffect(() => {
    const val = staffProfile?.autoConfirmAppointments;
    if (val !== undefined) setAutoConfirm(val);
  }, [staffProfile?.autoConfirmAppointments]);

  useEffect(() => {
    setWhatsappConfirmation(business?.whatsappConfirmationEnabled === true);
    setWhatsappReminder(business?.whatsappReminderEnabled === true);
  }, [business?.whatsappConfirmationEnabled, business?.whatsappReminderEnabled]);

  const subscriptionEligible = !!subscription
    && ['TRIALING', 'ACTIVE', 'CANCELLED'].includes(subscription.status)
    && new Date(subscription.endDate).getTime() > Date.now();
  const whatsappAvailable = isOwner && business?.isApproved === true && subscriptionEligible;
  const whatsappLockReason = business?.isApproved !== true
    ? 'İşletmeniz onaylandıktan sonra kullanılabilir.'
    : !subscriptionEligible
      ? 'Aktif deneme veya abonelik gereklidir.'
      : null;

  const handleToggleAutoConfirm = async (next: boolean) => {
    if (!businessId || !staffId) {
      Toast.show({ type: 'error', text1: 'Personel profili bulunamadı' });
      return;
    }
    setAutoConfirm(next); // optimistic
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/auto-confirm`, {
        autoConfirmAppointments: next,
      });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
      Toast.show({
        type: 'success',
        text1: next ? 'Otomatik onay AÇIK' : 'Otomatik onay KAPALI',
        text2: next
          ? 'Sana alınan randevular otomatik onaylanacak'
          : 'Sana alınan randevuları manuel onaylayacaksın',
      });
    } catch {
      setAutoConfirm(!next); // rollback
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleWhatsApp = async (preference: WhatsAppPreference, next: boolean) => {
    if (!businessId || !whatsappAvailable) return;
    const previous = preference === 'whatsappConfirmationEnabled'
      ? whatsappConfirmation
      : whatsappReminder;

    if (preference === 'whatsappConfirmationEnabled') setWhatsappConfirmation(next);
    else setWhatsappReminder(next);
    setWhatsappSaving(preference);

    try {
      await api.put(`/api/businesses/${businessId}`, { [preference]: next });
      await qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
      Toast.show({
        type: 'success',
        text1: next ? 'WhatsApp bildirimi açıldı' : 'WhatsApp bildirimi kapatıldı',
      });
    } catch (error: any) {
      if (preference === 'whatsappConfirmationEnabled') setWhatsappConfirmation(previous);
      else setWhatsappReminder(previous);
      Toast.show({
        type: 'error',
        text1: 'Ayar güncellenemedi',
        text2: error?.response?.data?.message,
      });
    } finally {
      setWhatsappSaving(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Ayarlar</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>

        {/* ── Otomatik Onay (Dikkat Çekici Kart) ── */}
        <View style={[s.autoCard, autoConfirm && s.autoCardActive]}>
          <View style={s.autoCardHeader}>
            <View style={[s.autoIcon, { backgroundColor: autoConfirm ? '#10b981' : colors.primary }]}>
              <Feather name="zap" size={18} color={colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.autoTitle}>Otomatik Onay (Bana Özel)</Text>
              <Text style={s.autoSub}>
                {autoConfirm
                  ? 'Sana alınan randevular otomatik onaylanıyor'
                  : 'Sana alınan randevuları manuel onaylıyorsun'}
              </Text>
            </View>
            <Switch
              value={autoConfirm}
              onValueChange={handleToggleAutoConfirm}
              disabled={saving || !businessId || !staffId}
              trackColor={{ false: colors.border, true: '#10b98155' }}
              thumbColor={autoConfirm ? '#10b981' : colors.outline ?? '#fff'}
            />
          </View>

          <View style={s.autoInfo}>
            <Feather name="info" size={12} color={colors.textTertiary} />
            <Text style={s.autoInfoText}>
              Açıkken: müşteri randevu aldığı an direkt CONFIRMED olur ve onaylanma bildirimi alır.
            </Text>
          </View>
        </View>

        {isOwner && (
          <>
            <Text style={s.sectionLabel}>WHATSAPP BİLDİRİMLERİ</Text>
            <View style={s.whatsappCard}>
              <View style={s.whatsappHeader}>
                <View style={s.whatsappIcon}>
                  <Feather name="message-circle" size={20} color="#128c7e" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.whatsappTitle}>Müşteri mesajları</Text>
                  <Text style={s.whatsappSubtitle}>Hangi WhatsApp mesajlarının gönderileceğini seç.</Text>
                </View>
              </View>

              {whatsappLockReason && (
                <View style={s.whatsappLocked}>
                  <Feather name="lock" size={13} color="#92400e" />
                  <Text style={s.whatsappLockedText}>{whatsappLockReason}</Text>
                </View>
              )}

              <View style={s.whatsappOption}>
                <View style={s.whatsappOptionCopy}>
                  <Text style={s.whatsappOptionTitle}>Randevu onay mesajı</Text>
                  <Text style={s.whatsappOptionText}>Randevu onaylandığında müşteriye bilgi verir.</Text>
                </View>
                <Switch
                  value={whatsappConfirmation}
                  onValueChange={(next) => void handleToggleWhatsApp('whatsappConfirmationEnabled', next)}
                  disabled={!whatsappAvailable || subscriptionLoading || whatsappSaving !== null}
                  trackColor={{ false: colors.border, true: '#128c7e55' }}
                  thumbColor={whatsappConfirmation ? '#128c7e' : colors.outline ?? '#fff'}
                />
              </View>

              <View style={s.whatsappDivider} />

              <View style={s.whatsappOption}>
                <View style={s.whatsappOptionCopy}>
                  <Text style={s.whatsappOptionTitle}>2 saat kala hatırlatma</Text>
                  <Text style={s.whatsappOptionText}>Onaylı randevuyu yaklaşık 2 saat önce hatırlatır.</Text>
                </View>
                <Switch
                  value={whatsappReminder}
                  onValueChange={(next) => void handleToggleWhatsApp('whatsappReminderEnabled', next)}
                  disabled={!whatsappAvailable || subscriptionLoading || whatsappSaving !== null}
                  trackColor={{ false: colors.border, true: '#128c7e55' }}
                  thumbColor={whatsappReminder ? '#128c7e' : colors.outline ?? '#fff'}
                />
              </View>
            </View>
          </>
        )}

        {/* ── Diğer Ayarlar ── */}
        <Text style={s.sectionLabel}>İŞLETME AYARLARI</Text>
        <View style={s.card}>
          {SETTINGS.map((item, i) => (
            <View key={item.title}>
              <SettingRow item={item} />
              {i < SETTINGS.length - 1 && <View style={s.divider} />}
            </View>
          ))}
        </View>

        <Text style={s.version}>Randvy v0.1.0</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },

  content: { padding: spacing[4], paddingBottom: 60 },

  // Auto-confirm card
  autoCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[4],
    borderWidth: 2,
    borderColor: colors.border + '40',
    marginBottom: spacing[4],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  autoCardActive: {
    borderColor: '#10b98155',
    backgroundColor: '#10b98108',
  },
  autoCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  autoIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  autoSub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  autoInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: spacing[3],
    paddingTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: colors.border + '30',
  },
  autoInfoText: { flex: 1, fontSize: 11, color: colors.textTertiary, lineHeight: 16 },

  whatsappCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: '#128c7e33',
    marginBottom: spacing[4],
  },
  whatsappHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginBottom: spacing[3],
  },
  whatsappIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#128c7e18',
  },
  whatsappTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  whatsappSubtitle: { marginTop: 2, fontSize: fontSize.xs, color: colors.textSecondary },
  whatsappLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    padding: spacing[3],
    borderRadius: radius.md,
    backgroundColor: '#fffbeb',
    marginBottom: spacing[2],
  },
  whatsappLockedText: { flex: 1, fontSize: fontSize.xs, color: '#92400e' },
  whatsappOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
  },
  whatsappOptionCopy: { flex: 1 },
  whatsappOptionTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  whatsappOptionText: { marginTop: 2, fontSize: 11, lineHeight: 16, color: colors.textTertiary },
  whatsappDivider: { height: 1, backgroundColor: colors.border + '55', marginVertical: spacing[1] },

  sectionLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textTertiary,
    letterSpacing: 1.2,
    marginBottom: spacing[2],
    paddingHorizontal: spacing[1],
  },

  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: 15,
    gap: spacing[3],
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTexts: { flex: 1 },
  rowTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  rowSub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border + '33', marginLeft: 72 },

  version: {
    textAlign: 'center',
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[6],
  },
});
