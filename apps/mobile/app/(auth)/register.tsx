import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { RoleToggle, type AccountRole } from '@/components/auth/RoleToggle';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, spacing } from '@/constants/theme';

// TODO: i18n
const registerSchema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName: z.string().min(2, 'En az 2 karakter'),
    email: z.string().email('Geçerli email girin'),
    phone: z.string().optional(),
    password: z
      .string()
      .min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
    role: z.enum(['CUSTOMER', 'BUSINESS_OWNER']),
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
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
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
      role: 'CUSTOMER',
    },
    mode: 'onChange',
  });

  const password = watch('password');
  const role = watch('role');

  const onSubmit = async (data: RegisterForm) => {
    setApiError(null);
    try {
      await authService.register({
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: data.password,
        phone: toE164(data.phone),
        role: data.role,
      });
      router.push({
        pathname: '/(auth)/verify-email',
        params: { email: data.email },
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
            disabled={isSubmitting}
            fullWidth
            size="lg"
          />
        }
      >
        <AuthScreenHeader title="Hesap Oluştur" subtitle="Appointly'ye katıl" />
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
                label="Telefon (opsiyonel)"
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
          <RoleToggle
            value={role as AccountRole}
            onChange={(r) => setValue('role', r, { shouldValidate: true })}
          />
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing[4], paddingBottom: spacing[4] },
  form: { gap: spacing[4] },
  prefix: { fontSize: fontSize.md, color: colors.textSecondary, fontWeight: '500' },
  apiError: {
    color: colors.error,
    fontSize: fontSize.sm,
    marginBottom: spacing[3],
    textAlign: 'center',
  },
});
