import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

type Platform_ = 'INSTAGRAM' | 'TIKTOK' | 'FACEBOOK' | 'TWITTER' | 'YOUTUBE' | 'WEBSITE';

interface SocialLink { id: string; platform: Platform_; url: string }

const PLATFORMS: { key: Platform_; label: string; icon: keyof typeof Feather.glyphMap; color: string; placeholder: string }[] = [
  { key: 'INSTAGRAM', label: 'Instagram', icon: 'instagram', color: '#e1306c', placeholder: '@kullaniciad veya tam URL' },
  { key: 'TIKTOK',    label: 'TikTok',    icon: 'music',     color: '#010101', placeholder: '@kullaniciad' },
  { key: 'FACEBOOK',  label: 'Facebook',  icon: 'facebook',  color: '#1877f2', placeholder: 'facebook.com/sayfaniz' },
  { key: 'TWITTER',   label: 'X / Twitter', icon: 'twitter', color: '#1da1f2', placeholder: '@kullaniciad' },
  { key: 'YOUTUBE',   label: 'YouTube',   icon: 'youtube',   color: '#ff0000', placeholder: '@kanalad veya tam URL' },
  { key: 'WEBSITE',   label: 'Website',   icon: 'globe',     color: '#0c8a5c', placeholder: 'https://sirketiniz.com' },
];

function SocialMediaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { businessId } = useOwnedBusiness();
  const [values, setValues] = useState<Record<Platform_, string>>({
    INSTAGRAM: '', TIKTOK: '', FACEBOOK: '', TWITTER: '', YOUTUBE: '', WEBSITE: '',
  });
  const [saving, setSaving] = useState(false);

  const { data: existing } = useApiQuery<SocialLink[]>(
    ['social-links', businessId],
    `/api/businesses/${businessId}/social-links`,
    { enabled: !!businessId },
  );

  useEffect(() => {
    if (!existing) return;
    const map: Record<string, string> = {};
    existing.forEach((l) => { map[l.platform] = l.url; });
    setValues((prev) => ({ ...prev, ...map }));
  }, [existing]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const links = PLATFORMS
        .filter((p) => values[p.key].trim())
        .map((p) => ({ platform: p.key, url: values[p.key].trim() }));
      await api.put(`/api/businesses/${businessId}/social-links`, { links });
      void qc.invalidateQueries({ queryKey: ['social-links', businessId] });
      void qc.invalidateQueries({ queryKey: ['business'] });
      Toast.show({ type: 'success', text1: 'Sosyal medya linkleri kaydedildi' });
      router.back();
    } catch (e: any) {
      Toast.show({ type: 'error', text1: e?.message ?? 'Kaydedilemedi' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Sosyal Medya</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
      >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        <Text style={s.hint}>
          Müşteriler işletme profilinizde bu linkleri görecek. @kullanıcıadı veya tam URL girebilirsiniz.
        </Text>

        <View style={s.card}>
          {PLATFORMS.map((p, i) => (
            <View key={p.key}>
              <View style={s.row}>
                <View style={[s.iconBox, { backgroundColor: p.color + '18' }]}>
                  <Feather name={p.icon} size={20} color={p.color} />
                </View>
                <View style={s.inputWrap}>
                  <Text style={s.platformLabel}>{p.label}</Text>
                  <TextInput
                    style={s.input}
                    value={values[p.key]}
                    onChangeText={(t) => setValues((prev) => ({ ...prev, [p.key]: t }))}
                    placeholder={p.placeholder}
                    placeholderTextColor={colors.textTertiary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType={p.key === 'WEBSITE' ? 'url' : 'default'}
                  />
                </View>
                {values[p.key].trim() ? (
                  <TouchableOpacity onPress={() => setValues((prev) => ({ ...prev, [p.key]: '' }))}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Feather name="x" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                ) : null}
              </View>
              {i < PLATFORMS.length - 1 && <View style={s.divider} />}
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={[s.saveBtn, saving && { opacity: 0.7 }]}
          onPress={handleSave}
          disabled={saving}
        >
          <Feather name="save" size={18} color={colors.white} />
          <Text style={s.saveBtnText}>{saving ? 'Kaydediliyor...' : 'Kaydet'}</Text>
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingBottom: spacing[3],
    backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  content: { padding: spacing[4], paddingBottom: 60, gap: spacing[3] },
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 },
  card: {
    backgroundColor: colors.white, borderRadius: radius.xl, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing[3], gap: spacing[3] },
  iconBox: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  inputWrap: { flex: 1 },
  platformLabel: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.textTertiary, marginBottom: 4 },
  input: { fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  divider: { height: 1, backgroundColor: colors.border + '33', marginLeft: 60 },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], backgroundColor: colors.primary, borderRadius: radius.lg,
    paddingVertical: spacing[4],
    ...Platform.select({
      ios: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  saveBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.white },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(SocialMediaScreen, {
  any: [PERM.SOCIAL_MANAGE],
  title: 'Sosyal Medya',
});
