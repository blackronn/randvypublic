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

export default function ProfileEditScreen() {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((st) => st.user);
  const updateUser = useAuthStore((st) => st.updateUser);

  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError(null);
    if (!firstName.trim()) return setError('Ad zorunludur');
    if (!lastName.trim()) return setError('Soyad zorunludur');
    setSaving(true);
    try {
      const updated = await authService.updateMe({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim() || null,
      });
      await updateUser({
        firstName: updated.firstName,
        lastName: updated.lastName,
        phone: updated.phone,
      });
      Toast.show({ type: 'success', text1: 'Profilin güncellendi' });
      router.back();
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Profili Düzenle</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {error ? (
            <View style={s.errorBox}>
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          <Field label="Ad" value={firstName} onChangeText={setFirstName} autoCapitalize="words" />
          <Field label="Soyad" value={lastName} onChangeText={setLastName} autoCapitalize="words" />
          <Field label="Telefon" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+90 5XX XXX XX XX" />

          <View style={s.readonly}>
            <Text style={s.label}>E-posta</Text>
            <Text style={s.readonlyValue}>{user?.email}</Text>
          </View>

          <TouchableOpacity style={[s.btn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving} activeOpacity={0.85}>
            <Text style={s.btnText}>{saving ? 'Kaydediliyor...' : 'Kaydet'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({
  label, value, onChangeText, autoCapitalize = 'sentences', keyboardType = 'default', placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  autoCapitalize?: 'none' | 'sentences' | 'words';
  keyboardType?: 'default' | 'phone-pad';
  placeholder?: string;
}) {
  return (
    <View style={{ marginBottom: spacing[4] }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        placeholder={placeholder}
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
  errorBox: { backgroundColor: '#FEE2E2', borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[4] },
  errorText: { color: colors.error, fontSize: fontSize.sm },
  label: { fontSize: fontSize.xs, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: colors.white, borderRadius: radius.lg,
    paddingHorizontal: spacing[3], paddingVertical: 14,
    fontSize: fontSize.md, color: colors.textPrimary,
    borderWidth: 1, borderColor: colors.border + '60',
  },
  readonly: { marginBottom: spacing[5] },
  readonlyValue: { fontSize: fontSize.md, color: colors.textTertiary, paddingVertical: 4 },
  btn: { backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 16, alignItems: 'center' },
  btnText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
