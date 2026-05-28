import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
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
    iconBg: '#6C47FF',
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
        <View style={s.card}>
          {SETTINGS.map((item, i) => (
            <View key={item.title}>
              <SettingRow item={item} />
              {i < SETTINGS.length - 1 && <View style={s.divider} />}
            </View>
          ))}
        </View>

        <Text style={s.version}>Appointly v0.1.0</Text>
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
