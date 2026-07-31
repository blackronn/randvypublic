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
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { authService } from '@/services/auth.service';
import { useAuthStore } from '@/stores/auth.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export default function EmailChangeScreen() {
  const insets = useSafeAreaInsets();
  const login = useAuthStore((st) => st.login);
  const currentEmail = useAuthStore((st) => st.user?.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [requestedEmail, setRequestedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const requestChange = async () => {
    setError(null);
    if (!newEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setError('Geçerli bir e-posta adresi girin');
      return;
    }
    if (!currentPassword) {
      setError('Mevcut şifrenizi girin');
      return;
    }
    setSubmitting(true);
    try {
      const result = await authService.requestEmailChange(currentPassword, newEmail.trim());
      setRequestedEmail(result.newEmail);
      Toast.show({ type: 'success', text1: 'Kod gönderildi', text2: 'Yeni e-postanı kontrol et.' });
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmChange = async () => {
    setError(null);
    if (code.length !== 6) {
      setError('6 haneli kodu girin');
      return;
    }
    setSubmitting(true);
    try {
      const auth = await authService.confirmEmailChange(code);
      await login(auth);
      Toast.show({ type: 'success', text1: 'E-posta güncellendi' });
      router.back();
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>E-posta Değiştir</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          <View style={s.notice}>
            <Feather name="shield" size={16} color={colors.primary} />
            <Text style={s.noticeText}>
              Yeni e-posta doğrulanmadan giriş e-postan değişmez. Kod yeni adrese gönderilir.
            </Text>
          </View>

          {currentEmail ? <Text style={s.current}>Mevcut e-posta: {currentEmail}</Text> : null}
          {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

          {!requestedEmail ? (
            <>
              <Field label="Yeni E-posta" value={newEmail} onChangeText={setNewEmail} keyboardType="email-address" secureTextEntry={false} />
              <Field label="Mevcut Şifre" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry />
              <TouchableOpacity style={[s.btn, submitting && { opacity: 0.6 }]} onPress={requestChange} disabled={submitting} activeOpacity={0.85}>
                <Text style={s.btnText}>{submitting ? 'Gönderiliyor...' : 'Doğrulama Kodu Gönder'}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={s.sentText}>
                6 haneli kodu <Text style={s.bold}>{requestedEmail}</Text> adresine gönderdik.
              </Text>
              <Field
                label="Doğrulama Kodu"
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                secureTextEntry={false}
              />
              <TouchableOpacity style={[s.btn, submitting && { opacity: 0.6 }]} onPress={confirmChange} disabled={submitting} activeOpacity={0.85}>
                <Text style={s.btnText}>{submitting ? 'Doğrulanıyor...' : 'E-postayı Güncelle'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.ghostBtn} onPress={() => { setRequestedEmail(null); setCode(''); }}>
                <Text style={s.ghostText}>E-postayı değiştir</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  secureTextEntry,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'number-pad';
}) {
  return (
    <View style={{ marginBottom: spacing[4] }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize="none"
        placeholderTextColor={colors.textTertiary}
      />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  body: { padding: spacing[4], paddingTop: spacing[2] },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: colors.primary + '10',
    borderRadius: radius.lg,
    padding: spacing[3],
    marginBottom: spacing[4],
  },
  noticeText: { flex: 1, fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
  current: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing[4] },
  sentText: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, marginBottom: spacing[4] },
  bold: { color: colors.textPrimary, fontWeight: fontWeight.semibold },
  errorBox: { backgroundColor: '#FEE2E2', borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[4] },
  errorText: { color: colors.error, fontSize: fontSize.sm },
  label: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[3],
    paddingVertical: 14,
    fontSize: fontSize.md,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border + '60',
  },
  btn: { backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 16, alignItems: 'center' },
  btnText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
  ghostBtn: { marginTop: spacing[3], paddingVertical: 12, alignItems: 'center' },
  ghostText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});
