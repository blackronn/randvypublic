import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, spacing } from '@/constants/theme';

const schema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
  })
  .refine((d) => d.newPassword === d.passwordConfirm, {
    message: 'Şifreler eşleşmiyor',
    path: ['passwordConfirm'],
  });

type FormData = z.infer<typeof schema>;

export default function ResetPasswordScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: '', passwordConfirm: '' },
    mode: 'onChange',
  });

  const newPassword = watch('newPassword');

  const onSubmit = async (data: FormData) => {
    if (!token) {
      setApiError('Geçersiz sıfırlama bağlantısı');
      return;
    }
    setApiError(null);
    try {
      await authService.resetPassword(token, data.newPassword);
      router.replace({
        pathname: '/(auth)/login',
        params: { verified: '0' },
      });
    } catch (err) {
      setApiError(getApiError(err).message);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        footer={
          <Button
            title="Şifreyi Güncelle"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={isSubmitting || !token}
            fullWidth
            size="lg"
          />
        }
      >
        <AuthScreenHeader title="Yeni Şifre" subtitle="Güçlü bir şifre belirle" />
        {!token ? (
          <Text style={styles.apiError}>Sıfırlama token'ı bulunamadı. E-postadaki linki kullanın.</Text>
        ) : null}
        {apiError ? <Text style={styles.apiError}>{apiError}</Text> : null}

        <View style={styles.form}>
          <Controller
            control={control}
            name="newPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <View>
                <Input
                  label="Yeni şifre"
                  placeholder="••••••••"
                  secureTextEntry
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.newPassword?.message}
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
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing[4] },
  form: { gap: spacing[4], paddingTop: spacing[2] },
  apiError: {
    color: colors.error,
    fontSize: fontSize.sm,
    marginBottom: spacing[3],
    textAlign: 'center',
  },
});
