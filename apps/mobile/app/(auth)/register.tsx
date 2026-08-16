import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

const CUSTOMER_TERMS_VERSION = '2026-07-10';

// TODO: i18n
const registerSchema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName: z.string().min(2, 'En az 2 karakter'),
    email: z.string().email('Geçerli email girin'),
    phone: z
      .string()
      .min(1, 'Telefon zorunludur')
      .refine((v) => v.replace(/\D/g, '').length >= 10, 'Geçerli bir telefon girin'),
    password: z
      .string()
      .min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
  })
  .refine((d) => d.password === d.passwordConfirm, {
    message: 'Şifreler eşleşmiyor',
    path: ['passwordConfirm'],
  });

type RegisterForm = z.infer<typeof registerSchema>;

function formatPhoneInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

function toE164(phone: string | undefined): string | undefined {
  if (!phone?.trim()) return undefined;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return undefined;
  return `+90${digits.slice(-10)}`;
}

export default function RegisterScreen() {
  const { fromWelcome } = useLocalSearchParams<{ fromWelcome?: string }>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      passwordConfirm: '',
    },
    mode: 'onChange',
  });

  const onSubmit = async (data: RegisterForm) => {
    setApiError(null);
    if (!termsAccepted) {
      setApiError('Kullanım Koşulları kabul edilmelidir.');
      return;
    }
    try {
      const normalizedPhone = toE164(data.phone);
      await authService.register({
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: data.password,
        phone: normalizedPhone,
        role: 'CUSTOMER',
        termsAccepted: true,
        termsVersion: CUSTOMER_TERMS_VERSION,
      });
      router.push({
        pathname: '/(auth)/verify-email',
        params: { email: data.email, phone: normalizedPhone ?? '' },
      });
    } catch (err) {
      const { status, message } = getApiError(err);
      if (status === 409) {
        setApiError(message.includes('telefon') ? message : 'Bu e-posta zaten kayıtlı');
      } else {
        setApiError(message);
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        footer={
          <Button
            title="Kayıt Ol"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={isSubmitting || !termsAccepted}
            fullWidth
            size="lg"
          />
        }
      >
        <AuthScreenHeader
          title="Hesap Oluştur"
          subtitle="Randvy'ye katıl"
          onBack={
            fromWelcome === '1'
              ? () => router.replace({ pathname: '/(auth)/welcome', params: { allowBack: '1' } })
              : undefined
          }
        />
        {apiError ? <Text style={styles.apiError}>{apiError}</Text> : null}

        <View style={styles.form}>
          <Controller
            control={control}
            name="firstName"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Ad"
                placeholder="Adınız"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.firstName?.message}
                autoCapitalize="words"
              />
            )}
          />
          <Controller
            control={control}
            name="lastName"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Soyad"
                placeholder="Soyadınız"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.lastName?.message}
                autoCapitalize="words"
              />
            )}
          />
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="E-posta"
                placeholder="ornek@email.com"
                keyboardType="email-address"
                autoCapitalize="none"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Telefon"
                placeholder="5XX XXX XX XX"
                keyboardType="phone-pad"
                value={value}
                onChangeText={(t) => onChange(formatPhoneInput(t))}
                onBlur={onBlur}
                error={errors.phone?.message}
                leftIcon={<Text style={styles.prefix}>+90</Text>}
              />
            )}
          />
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <View>
                <Input
                  label="Şifre"
                  placeholder="••••••••"
                  secureTextEntry
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.password?.message}
                />
                <PasswordStrength password={value} />
              </View>
            )}
          />
          <Controller
            control={control}
            name="passwordConfirm"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Şifre tekrar"
                placeholder="••••••••"
                secureTextEntry
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.passwordConfirm?.message}
              />
            )}
          />
        </View>

        <View style={styles.legalBlock}>
          <Text style={styles.legalNotice}>
            Kişisel verileriniz için{' '}
            <Text
              style={styles.legalLink}
              onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/privacy')}
            >
              KVKK Aydınlatma Metni
            </Text>
            &apos;ni inceleyebilirsiniz.
          </Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: termsAccepted }}
            style={styles.termsRow}
            onPress={() => setTermsAccepted((value) => !value)}
          >
            <Feather
              name={termsAccepted ? 'check-square' : 'square'}
              size={20}
              color={termsAccepted ? colors.primary : colors.textTertiary}
            />
            <Text style={styles.termsText}>
              <Text
                style={styles.legalLink}
                onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/terms')}
              >
                Kullanım Koşulları
              </Text>
              &apos;nı okudum ve kabul ediyorum.
            </Text>
          </Pressable>
        </View>

        {/* İşletme kayıt linki */}
        <Pressable
          onPress={() => router.push('/(auth)/register-business')}
          style={styles.bizCard}
        >
          <View style={styles.bizIconWrap}>
            <Feather name="briefcase" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.bizTitle}>İşletmeniz mi var?</Text>
            <Text style={styles.bizSub}>Hemen kayıt olun, Apple ile 1 ay ücretsiz deneyin</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.primary} />
        </Pressable>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing[4], paddingBottom: spacing[4] },
  legalBlock: { gap: spacing[2], marginTop: spacing[4] },
  legalNotice: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18 },
  legalLink: { color: colors.primary, fontWeight: fontWeight.semibold },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
  termsText: { flex: 1, fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18 },
  form: { gap: spacing[4] },
  prefix: { fontSize: fontSize.md, color: colors.textSecondary, fontWeight: '500' },
  apiError: {
    color: colors.error,
    fontSize: fontSize.sm,
    marginBottom: spacing[3],
    textAlign: 'center',
  },

  // İşletme kayıt kartı
  bizCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.primary + '08',
    borderWidth: 1.5,
    borderColor: colors.primary + '25',
    borderRadius: 14,
    padding: spacing[4],
    marginTop: spacing[5],
  },
  bizIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bizTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  bizSub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
});
