import { useState, useEffect } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useAuthStore } from '@/stores/auth.store';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';

interface MenuItem {
  icon: keyof typeof Feather.glyphMap;
  iconBg?: string;
  label: string;
  subtitle?: string;
  href?: string;
  onPress?: () => void;
  badge?: string;
  danger?: boolean;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

function Row({ item }: { item: MenuItem }) {
  const router = useRouter();

  const handlePress = () => {
    if (item.onPress) { item.onPress(); return; }
    if (item.href) router.push(item.href as any);
  };

  const bgColor = item.iconBg
    ? item.iconBg + '18'
    : item.danger
      ? colors.error + '15'
      : colors.primaryLight + '22';
  const iconColor = item.iconBg ?? (item.danger ? colors.error : colors.primary);

  return (
    <TouchableOpacity style={s.row} activeOpacity={0.65} onPress={handlePress}>
      <View style={[s.rowIcon, { backgroundColor: bgColor }]}>
        <Feather name={item.icon} size={18} color={iconColor} />
      </View>
      <View style={s.rowTexts}>
        <Text style={[s.rowLabel, item.danger && { color: colors.error }]}>{item.label}</Text>
        {item.subtitle && <Text style={s.rowSub}>{item.subtitle}</Text>}
      </View>
      {item.badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{item.badge}</Text>
        </View>
      )}
      {!item.danger && (
        <Feather name="chevron-right" size={16} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

// ─── Auto-confirm switch (kompakt, raporların üstünde) ───────────────────────
function AutoConfirmToggle() {
  const { businessId, staffId, staffProfile } = useOwnedBusiness();
  const qc = useQueryClient();

  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (staffProfile?.autoConfirmAppointments !== undefined) {
      setEnabled(staffProfile.autoConfirmAppointments);
    }
  }, [staffProfile?.autoConfirmAppointments]);

  const handleToggle = async (next: boolean) => {
    if (!businessId || !staffId) {
      Toast.show({ type: 'error', text1: 'Personel profili bulunamadı' });
      return;
    }
    setEnabled(next); // optimistic
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/auto-confirm`, {
        autoConfirmAppointments: next,
      });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
      Toast.show({
        type: 'success',
        text1: next ? 'Otomatik onay AÇIK' : 'Otomatik onay KAPALI',
        text2: next ? 'Sana alınan randevular otomatik onaylanacak' : 'Manuel onaylama gerekecek',
      });
    } catch {
      setEnabled(!next);
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.autoConfirmCard}>
      <View style={[s.autoConfirmIcon, { backgroundColor: enabled ? '#10b981' : colors.primary }]}>
        <Feather name="zap" size={14} color={colors.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.autoConfirmTitle}>Otomatik Onay</Text>
        <Text style={s.autoConfirmSub}>
          {enabled ? 'Gelen randevular direkt onaylanır' : 'Randevuları manuel onaylıyorsun'}
        </Text>
      </View>
      <Switch
        value={enabled}
        disabled={saving || !businessId || !staffId}
        onValueChange={handleToggle}
        trackColor={{ false: colors.border, true: '#10b98155' }}
        thumbColor={enabled ? '#10b981' : (colors.outline ?? '#fff')}
      />
    </View>
  );
}

export default function MenuScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { business } = useOwnedBusiness();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isOwner = user?.role === 'BUSINESS_OWNER';
  const isStaff = user?.role === 'STAFF';

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '';

  const handleLogout = () => {
    Alert.alert('Çıkış Yap', 'Hesabından çıkmak istiyor musun?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Çıkış',
        style: 'destructive',
        onPress: async () => {
          await logout();
          qc.clear();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const goToHome = () => {
    router.replace({ pathname: '/(tabs)', params: { tab: 'index' } });
  };

  const sections: MenuSection[] = [
    {
      title: 'Raporlar',
      items: [
        { icon: 'bar-chart-2', iconBg: '#6366f1', label: 'Gelir Raporu', subtitle: 'Günlük, haftalık ve aylık gelir takibi', href: '/business-panel/rapor' },
        { icon: 'list', iconBg: '#3b82f6', label: 'Tüm Randevular', subtitle: 'Geçmiş ve gelecek randevuları gör', href: '/business-panel/appointments' },
        { icon: 'shopping-bag', iconBg: '#10b981', label: 'Adisyon & Satışlar', subtitle: 'Satış oluştur, tahsilat al ve geçmişi gör', href: '/business-panel/checkout' },
        { icon: 'trending-down', iconBg: '#ef4444', label: 'Masraflar', subtitle: 'Gider ekle, kategorilere ayır ve takip et', href: '/business-panel/masraflar' },
        { icon: 'dollar-sign', iconBg: '#0ea5e9', label: 'Kasa Raporu', subtitle: 'Gelir, masraf ve net kasa özeti', href: '/business-panel/kasa-raporu' },
      ],
    },
    ...(isOwner
      ? [
          {
            title: 'İşletme Yönetimi',
            items: [
              { icon: 'credit-card', iconBg: '#f59e0b', label: 'Borç Takibi', subtitle: 'Borcu olan müşteriler ve tahsilat', href: '/business-panel/borc-takibi' },
              { icon: 'zap', iconBg: '#8b5cf6', label: 'Entegrasyonlar', subtitle: 'Otomatik onay, mesaj bildirimleri ve takvim', href: '/business-panel/entegrasyonlar' },
              { icon: 'message-square', iconBg: '#14b8a6', label: 'Müşteri Geri Bildirimleri', subtitle: 'Yorumları ve puanları incele', href: '/business-panel/geri-bildirimler' },
              { icon: 'scissors', iconBg: '#0c8a5c', label: 'Hizmetler Kurulumu', subtitle: 'Hizmet ekle, düzenle ve kategorilere ayır', href: '/business-panel/services' },
              { icon: 'gift', iconBg: '#8b5cf6', label: 'Paketler', subtitle: 'Seans paketleri oluştur, sat ve müşteri paketlerini yönet', href: '/business-panel/paketler' },
              { icon: 'tag', iconBg: '#e11d48', label: 'Kampanyalar', subtitle: 'Süreli indirim ve hizmet kampanyaları oluştur', href: '/business-panel/campaigns' },
              { icon: 'clock', iconBg: '#10b981', label: 'Çalışma Saatleri', subtitle: 'Açılış saatlerini ve tatil günlerini ayarla', href: '/business-panel/settings' },
              { icon: 'users', iconBg: '#f59e0b', label: 'Personel Yönetimi', subtitle: 'Personel ekle, düzenle ve izinleri yönet', href: '/business-panel/staff' },
              { icon: 'umbrella', iconBg: '#ef4444', label: 'İzinler & Tatiller', subtitle: 'Tatil günlerini işaretle, randevu alınmasını engelle', href: '/business-panel/time-off' },
              { icon: 'briefcase', iconBg: '#3b82f6', label: 'İşletme Bilgileri & Galeri', subtitle: 'İşletme adı, adres, iletişim ve fotoğraflar', href: '/business-panel/profile' },
              { icon: 'grid', iconBg: '#0ea5e9', label: 'Online Randevu Sistemi', subtitle: 'QR kodun ve randevu linkin — kopyala, paylaş', href: '/business-panel/online-randevu' },
              { icon: 'share-2', iconBg: '#ec4899', label: 'Sosyal Medya', subtitle: 'Instagram, TikTok, Facebook ve diğer hesaplar', href: '/business-panel/social-media' },
            ] as MenuItem[],
          },
          {
            title: 'Abonelik & Ödeme',
            items: [
              { icon: 'credit-card', iconBg: '#8b5cf6', label: 'Abonelik', subtitle: 'Plan detayları, bitiş tarihi ve ödeme geçmişi', href: '/business-panel/abonelik' },
            ] as MenuItem[],
          },
        ]
      : []),
    ...(isStaff
      ? [
          {
            title: 'Personel',
            items: [
              { icon: 'user', iconBg: '#0c8a5c', label: 'Profilim', subtitle: 'Bio, hizmetler ve çalışma saatlerini düzenle', href: '/business-panel/my-profile' },
            ] as MenuItem[],
          },
        ]
      : []),
    {
      title: 'Hesap',
      items: [
        {
          icon: 'home',
          iconBg: '#0c8a5c',
          label: 'Ana Sayfaya Geç',
          subtitle: 'İşletme hesabından çıkmadan normal ana sayfaya dön',
          onPress: goToHome,
        },
        {
          icon: 'help-circle',
          iconBg: '#14b8a6',
          label: 'Yardım & Destek',
          subtitle: 'Destek kaydı oluştur, sık sorulanları gör',
          href: '/business-panel/profile-help',
        },
        {
          icon: 'log-out',
          label: 'Çıkış Yap',
          onPress: handleLogout,
          danger: true,
        },
      ],
    },
  ];

  return (
    <ScrollView
      style={[s.container, { paddingTop: insets.top }]}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
    >
      {/* ── Profil Kartı ── */}
      <View style={s.profileCard}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initials}</Text>
        </View>
        <View style={s.profileInfo}>
          <Text style={s.profileName}>
            {user?.firstName} {user?.lastName}
          </Text>
          <Text style={s.profileRole}>
            {isOwner ? 'İşletme Sahibi' : 'Personel'}
          </Text>
          {business?.name ? (
            <Text style={s.profileBiz}>{business.name}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          style={s.editBtn}
          onPress={() => router.push(isStaff ? '/business-panel/my-profile' as any : '/business-panel/profile' as any)}
        >
          <Feather name="edit-2" size={15} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* ── Otomatik Onay Switch (kompakt — raporların üstünde) ── */}
      {/* Otomatik onay ayari Entegrasyonlar ekranina tasindi; burada ikinci
          bir kopyasi tutulmuyor. */}

      {/* ── Menü Bölümleri ── */}
      {sections.map((section) => (
        <View key={section.title} style={s.section}>
          <Text style={s.sectionTitle}>{section.title.toUpperCase()}</Text>
          <View style={s.sectionCard}>
            {section.items.map((item, i) => (
              <View key={item.label}>
                <Row item={item} />
                {i < section.items.length - 1 && <View style={s.divider} />}
              </View>
            ))}
          </View>
        </View>
      ))}

      {/* ── Versiyon ── */}
      <Text style={s.version}>Randvy v0.1.0</Text>

      <View style={{ height: 80 }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing[4] },

  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[4],
    gap: spacing[3],
    marginBottom: spacing[4],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },

  // Otomatik onay kompakt kart
  autoConfirmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[3],
    paddingVertical: 10,
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border + '40',
  },
  autoConfirmIcon: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  autoConfirmTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  autoConfirmSub: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: colors.primaryLight + '44',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: fontWeight.bold, color: colors.primary },
  profileInfo: { flex: 1 },
  profileName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  profileRole: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.medium, marginTop: 2 },
  profileBiz: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  editBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.primaryLight + '33',
    alignItems: 'center', justifyContent: 'center',
  },

  section: { marginBottom: spacing[4] },
  sectionTitle: {
    fontSize: 11, fontWeight: fontWeight.semibold,
    color: colors.textTertiary, letterSpacing: 0.8,
    marginBottom: spacing[2], marginLeft: spacing[1],
  },
  sectionCard: {
    backgroundColor: colors.white, borderRadius: radius.xl,
    overflow: 'hidden', borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing[4], paddingVertical: 14, gap: spacing[3],
  },
  rowIcon: {
    width: 38, height: 38, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  rowTexts: { flex: 1 },
  rowLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  rowSub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  badge: {
    backgroundColor: colors.primary, borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  badgeText: { fontSize: 11, color: '#fff', fontWeight: fontWeight.bold },
  divider: { height: 1, backgroundColor: colors.border + '33', marginLeft: 68 },

  version: {
    textAlign: 'center', fontSize: fontSize.xs,
    color: colors.textTertiary, marginTop: spacing[2],
  },
});
