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
  const { business, businessId } = useOwnedBusiness();
  // Owner işletme GENELİ otomatik onayı; personel yalnızca KENDİ randevuları için açar.
  const role = useAuthStore((st) => st.user?.role);
  const isOwner = role === 'BUSINESS_OWNER';

  // Owner: işletme detayından oku. Personel: kendi staff kaydından oku.
  const { data: detail } = useApiQuery<{ autoConfirmAppointments?: boolean }>(
    ['business-detail-settings', businessId],
    `/api/businesses/${businessId}`,
    { enabled: !!businessId && isOwner },
  );
  const { data: staffSelf } = useApiQuery<{ id: string; autoConfirmAppointments?: boolean }[]>(
    ['staff-self-autoconfirm', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && !isOwner },
  );
  const myStaff = staffSelf?.[0];

  const [autoConfirm, setAutoConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const val = isOwner ? detail?.autoConfirmAppointments : myStaff?.autoConfirmAppointments;
    if (val !== undefined) setAutoConfirm(val);
  }, [isOwner, detail?.autoConfirmAppointments, myStaff?.autoConfirmAppointments]);

  const handleToggleAutoConfirm = async (next: boolean) => {
    if (!businessId) return;
    if (!isOwner && !myStaff?.id) {
      Toast.show({ type: 'error', text1: 'Personel profili bulunamadı' });
      return;
    }
    setAutoConfirm(next); // optimistic
    setSaving(true);
    try {
      if (isOwner) {
        await api.put(`/api/businesses/${businessId}`, { autoConfirmAppointments: next });
      } else {
        await api.patch(`/api/businesses/${businessId}/staff/${myStaff!.id}/auto-confirm`, {
          autoConfirmAppointments: next,
        });
      }
      void qc.invalidateQueries({ queryKey: ['business-detail-settings'] });
      void qc.invalidateQueries({ queryKey: ['staff-self-autoconfirm'] });
      void qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] });
      Toast.show({
        type: 'success',
        text1: next ? 'Otomatik onay AÇIK' : 'Otomatik onay KAPALI',
        text2: isOwner
          ? (next ? 'İşletmeye gelen randevular otomatik onaylanacak' : 'Randevuları manuel onaylayacaksın')
          : (next ? 'Sana gelen randevular otomatik onaylanacak' : 'Kendi randevularını manuel onaylayacaksın'),
      });
    } catch {
      setAutoConfirm(!next); // rollback
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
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
              <Text style={s.autoTitle}>
                {isOwner ? 'Otomatik Randevu Onayı' : 'Otomatik Onay (Bana Özel)'}
              </Text>
              <Text style={s.autoSub}>
                {isOwner
                  ? (autoConfirm ? 'İşletmeye gelen randevular otomatik onaylanıyor' : 'Randevuları manuel onaylıyorsun')
                  : (autoConfirm ? 'Sana gelen randevular otomatik onaylanıyor' : 'Kendi randevularını manuel onaylıyorsun')}
              </Text>
            </View>
            <Switch
              value={autoConfirm}
              onValueChange={handleToggleAutoConfirm}
              disabled={saving || !businessId}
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
