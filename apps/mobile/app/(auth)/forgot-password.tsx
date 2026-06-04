import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const schema = z.object({
  email: z.string().email('Geçerli e-posta girin'),
});

type FormData = z.infer<typeof schema>;

export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<'form' | 'sent'>('form');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
    mode: 'onChange',
  });

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      await authService.forgotPassword(data.email);
      setSubmittedEmail(data.email);
      setStep('sent');
    } catch (err) {
      setApiError(getApiError(err).message);
    }
  };

  if (step === 'sent') {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.sentWrap}>
          <LinearGradient
            colors={['#0c8a5c', '#0a6b49']}
            style={styles.sentGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Feather name="mail" size={48} color={colors.white} />
          </LinearGradient>
          <Text style={styles.sentTitle}>E-posta gönderildi</Text>
          <Text style={styles.sentDesc}>
            <Text style={styles.emailBold}>{submittedEmail}</Text> adresine şifre sıfırlama
            bağlantısı gönderdik. Gelen kutunu ve spam klasörünü kontrol et.
          </Text>
          <Button title="Girişe Dön" onPress={() => router.replace('/(auth)/login')} fullWidth />
          <Button
            title="Farklı e-posta dene"
            variant="ghost"
            onPress={() => setStep('form')}
            fullWidth
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        footer={
          <Button
            title="Sıfırlama Bağlantısı Gönder"
            onPress={handleSubmit(onSubmit)}
            loading={isSubmitting}
            disabled={isSubmitting}
            fullWidth
            size="lg"
          />
        }
      >
        <AuthScreenHeader
          title="Şifre Sıfırla"
          subtitle="Kayıtlı e-posta adresine bağlantı göndereceğiz"
        />
        {apiError ? <Text style={styles.apiError}>{apiError}</Text> : null}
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
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing[4] },
  apiError: { color: colors.error, fontSize: fontSize.sm, marginBottom: spacing[3] },
  sentWrap: {
    flex: 1,
    paddingHorizontal: spacing[6],
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing[4],
  },
  sentGradient: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[2],
  },
  sentTitle: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sentDesc: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing[4],
  },
  emailBold: { fontWeight: fontWeight.semibold, color: colors.textPrimary },
});
