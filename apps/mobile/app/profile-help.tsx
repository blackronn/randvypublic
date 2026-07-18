import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const FAQ = [
  { q: 'Randevumu nasıl iptal ederim?', a: 'Randevularım ekranından ilgili randevuyu açıp "İptal Et" diyebilirsin. İşletmenin iptal politikasına göre süre sınırı olabilir.' },
  { q: 'Şifremi unuttum, ne yapmalıyım?', a: 'Giriş ekranında "Şifremi unuttum" bağlantısına dokun; e-postana sıfırlama bağlantısı gönderilir.' },
  { q: 'İşletme kaydı nasıl açarım?', a: 'Profil > "İşletme Kaydı Aç" adımlarını izle. Abonelik ekranından Apple ile 1 ay ücretsiz denemeyi başlatabilirsin.' },
  { q: 'Bildirimler gelmiyor', a: 'Telefon ayarlarından Randvy bildirimlerine izin verdiğinden ve Bildirim Ayarları ekranındaki seçeneklerin açık olduğundan emin ol.' },
];

export default function HelpScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Yardım & Destek</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <Text style={s.sectionTitle}>SIKÇA SORULANLAR</Text>
        <View style={s.card}>
          {FAQ.map((f, i) => (
            <View key={f.q} style={[s.faqItem, i < FAQ.length - 1 && s.faqBorder]}>
              <Text style={s.q}>{f.q}</Text>
              <Text style={s.a}>{f.a}</Text>
            </View>
          ))}
        </View>

        <Text style={s.sectionTitle}>BİZE ULAŞ</Text>
        <View style={s.card}>
          <TouchableOpacity style={s.contactRow} onPress={() => void Linking.openURL('mailto:destek@randvy.com')}>
            <View style={[s.cIcon, { backgroundColor: colors.primary + '15' }]}>
              <Feather name="mail" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.cLabel}>E-posta</Text>
              <Text style={s.cValue}>destek@randvy.com</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
          <View style={s.divider} />
          <TouchableOpacity style={s.contactRow} onPress={() => void Linking.openURL('https://randvy.com')}>
            <View style={[s.cIcon, { backgroundColor: '#10b98115' }]}>
              <Feather name="globe" size={18} color="#10b981" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.cLabel}>Web Sitesi</Text>
              <Text style={s.cValue}>randvy.com</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  sectionTitle: {
    fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textTertiary,
    letterSpacing: 1.2, marginBottom: spacing[2], marginTop: spacing[4],
  },
  card: {
    backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border + '40',
  },
  faqItem: { padding: spacing[3] },
  faqBorder: { borderBottomWidth: 1, borderBottomColor: colors.border + '30' },
  q: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginBottom: 4 },
  a: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  cIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cValue: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border + '30', marginLeft: 60 },
});
