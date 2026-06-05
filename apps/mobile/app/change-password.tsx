import { useState } from 'react';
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
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { authService } from '@/services/auth.service';
import { useAuthStore } from '@/stores/auth.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export default function ChangePasswordScreen() {
  const insets = useSafeAreaInsets();
  const { forced } = useLocalSearchParams<{ forced?: string }>();
  const isForced = forced === '1';
  const setTokens = useAuthStore((st) => st.setTokens);
  const updateUser = useAuthStore((st) => st.updateUser);
  const role = useAuthStore((st) => st.user?.role);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError(null);
    if (!current) return setError('Mevcut şifrenizi girin');
    if (next.length < 8) return setError('Yeni şifre en az 8 karakter olmalı');
    if (!/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/\d/.test(next)) {
      return setError('Yeni şifre büyük harf, küçük harf ve rakam içermeli');
    }
    if (next !== confirm) return setError('Yeni şifreler eşleşmiyor');
    setSubmitting(true);
    try {
      const tokens = await authService.changePassword(current, next);
      await setTokens(tokens.accessToken, tokens.refreshToken);
      await updateUser({ mustChangePassword: false });
      Toast.show({ type: 'success', text1: 'Şifren güncellendi' });
      if (isForced) {
        router.replace(role === 'BUSINESS_OWNER' || role === 'STAFF' ? '/business-panel' : '/(tabs)');
      } else {
        router.back();
      }
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        {isForced ? (
          <View style={{ width: 22 }} />
        ) : (
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        )}
        <Text style={s.title}>Şifre Değiştir</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {isForced && (
            <View style={s.notice}>
              <Feather name="shield" size={16} color={colors.primary} />
              <Text style={s.noticeText}>Güvenliğin için geçici şifreni değiştirmen gerekiyor.</Text>
            </View>
          )}
          {error ? (
            <View style={s.errorBox}>
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          <Field label={isForced ? 'Geçici Şifre' : 'Mevcut Şifre'} value={current} onChangeText={setCurrent} />
          <Field label="Yeni Şifre" value={next} onChangeText={setNext} />
          <Field label="Yeni Şifre (Tekrar)" value={confirm} onChangeText={setConfirm} />

          <Text style={s.hint}>En az 8 karakter, bir büyük harf, bir küçük harf ve bir rakam.</Text>

          <TouchableOpacity style={[s.btn, submitting && { opacity: 0.6 }]} onPress={submit} disabled={submitting} activeOpacity={0.85}>
            <Text style={s.btnText}>{submitting ? 'Kaydediliyor...' : 'Şifreyi Güncelle'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, value, onChangeText }: { label: string; value: string; onChangeText: (v: string) => void }) {
  return (
    <View style={{ marginBottom: spacing[4] }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry
        autoCapitalize="none"
        placeholder="••••••••"
        placeholderTextColor={colors.textTertiary}
      />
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
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.primary + '10', borderRadius: radius.lg,
    padding: spacing[3], marginBottom: spacing[4],
  },
  noticeText: { flex: 1, fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
  errorBox: { backgroundColor: '#FEE2E2', borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[4] },
  errorText: { color: colors.error, fontSize: fontSize.sm },
  label: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: colors.white, borderRadius: radius.lg,
    paddingHorizontal: spacing[3], paddingVertical: 14,
    fontSize: fontSize.md, color: colors.textPrimary,
    borderWidth: 1, borderColor: colors.border + '60',
  },
  hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginBottom: spacing[4] },
  btn: { backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 16, alignItems: 'center' },
  btnText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
