import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
// Sabit surum yazisi kaldirildi: Profil sekmesiyle ayni kaynaktan okunur; aksi
// halde ayni akista "v1.0.4" ve "Sürüm 0.1.0" gibi iki farkli surum gorunuyordu.
import { APP_VERSION } from '@/constants/app-version';

export default function AboutScreen() {
  const insets = useSafeAreaInsets();

  const links: { icon: keyof typeof Feather.glyphMap; label: string; url: string }[] = [
    { icon: 'globe', label: 'Web Sitesi', url: 'https://randvy.com' },
    { icon: 'shield', label: 'Gizlilik Politikası', url: 'https://randvy.com/legal/privacy' },
    { icon: 'file-text', label: 'Kullanım Koşulları', url: 'https://randvy.com/legal/terms' },
    { icon: 'credit-card', label: 'İşletme Abonelik Sözleşmesi', url: 'https://randvy.com/legal/distance-sales' },
  ];

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Hakkında</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={s.body}>
        <View style={s.brand}>
          <View style={s.logo}>
            <Feather name="check" size={32} color={colors.white} />
          </View>
          <Text style={s.appName}>Randvy</Text>
          <Text style={s.version}>Sürüm {APP_VERSION}</Text>
          <Text style={s.tagline}>Türkiye'nin yeni nesil randevu platformu</Text>
        </View>

        <View style={s.card}>
          {links.map((l, i) => (
            <View key={l.label}>
              <TouchableOpacity style={s.row} onPress={() => void WebBrowser.openBrowserAsync(l.url)} activeOpacity={0.7}>
                <View style={[s.rowIcon, { backgroundColor: colors.primary + '12' }]}>
                  <Feather name={l.icon} size={18} color={colors.primary} />
                </View>
                <Text style={s.rowLabel}>{l.label}</Text>
                <Feather name="external-link" size={16} color={colors.textTertiary} />
              </TouchableOpacity>
              {i < links.length - 1 && <View style={s.divider} />}
            </View>
          ))}
        </View>

        <Text style={s.copy}>© 2026 Randvy. Tüm hakları saklıdır.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingVertical: spacing[3],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  body: { padding: spacing[4], paddingTop: spacing[2] },
  brand: { alignItems: 'center', paddingVertical: spacing[6] },
  logo: {
    width: 72, height: 72, borderRadius: 20, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', marginBottom: spacing[3],
  },
  appName: { fontSize: 24, fontWeight: fontWeight.extrabold, color: colors.textPrimary },
  version: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: 2 },
  tagline: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: spacing[2], textAlign: 'center' },
  card: {
    backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border + '40',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  divider: { height: 1, backgroundColor: colors.border + '30', marginLeft: 60 },
  copy: { fontSize: fontSize.xs, color: colors.textTertiary, textAlign: 'center', marginTop: spacing[6] },
});
