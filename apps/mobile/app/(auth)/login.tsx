import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SafeAreaView } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { usePendingBusiness } from '@/stores/pending-business.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

const schema = z.object({
  email: z.string().email('Geçerli e-posta girin'),
  password: z.string().min(1, 'Şifre zorunlu'),
});

type FormData = z.infer<typeof schema>;

export default function LoginScreen() {
  const { login } = useAuth();
  const { verified, email: emailParam, returnTo, fromWelcome, businessMode } = useLocalSearchParams<{
    verified?: string;
    email?: string;
    returnTo?: string;
    fromWelcome?: string;
    businessMode?: string;
  }>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [showVerifiedBanner, setShowVerifiedBanner] = useState(verified === '1');

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: emailParam ?? '', password: '' },
    mode: 'onChange',
  });

  const emailValue = watch('email');

  useEffect(() => {
    if (verified === '1') {
      const t = setTimeout(() => setShowVerifiedBanner(false), 5000);
      return () => clearTimeout(t);
    }
  }, [verified]);

  const { data: pendingBiz, clearPending } = usePendingBusiness();

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      const result = await authService.login(data);
      await login(result);

      // Geçici şifreyle giriş → zorunlu yeni şifre belirleme (personel ilk giriş)
      if (result.user?.mustChangePassword) {
        router.replace({ pathname: '/change-password', params: { forced: '1' } });
        return;
      }

      // Pending business varsa: işletmeyi otomatik oluştur
      if (pendingBiz) {
        try {
          await api.post('/api/businesses', pendingBiz);
          clearPending();
          Toast.show({
            type: 'success',
            text1: 'İşletmen oluşturuldu! 🎉',
            text2: 'İşletme panelin kullanıma hazır',
          });
          router.replace('/business-panel');
          return;
        } catch (bizErr) {
          // İşletme oluşturma başarısız olsa bile login başarılı, akışa devam
          const { message } = getApiError(bizErr);
          Toast.show({
            type: 'error',
            text1: 'İşletme oluşturulamadı',
            text2: message,
          });
          // pending'i koruyarak business-panel'e atalım — orada tekrar deneyebilir
          router.replace('/(tabs)');
          return;
        }
      }

      if (returnTo && returnTo.startsWith('/')) {
        router.replace(returnTo as `/${string}`);
      } else {
        router.replace('/(tabs)');
      }
    } catch (err) {
      const { status, message } = getApiError(err);
      if (status === 401) {
        setApiError('Email veya şifre hatalı');
      } else if (status === 403) {
        setApiError('Email doğrulanmamış. Lütfen önce e-postanı doğrula.');
      } else {
        setApiError(message);
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <AuthScreenHeader
            title={businessMode === '1' ? 'İşletme Girişi' : 'Giriş Yap'}
            subtitle={businessMode === '1' ? 'İşletme hesabınla giriş yap' : 'Hesabına giriş yap'}
            onBack={
              fromWelcome === '1'
                ? () => router.replace({ pathname: '/(auth)/welcome', params: { allowBack: '1' } })
                : undefined
            }
          />

          {showVerifiedBanner ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>Hesabın doğrulandı, giriş yapabilirsin.</Text>
            </View>
          ) : null}

          {apiError ? (
            <View style={styles.errorBox}>
              <Text style={styles.apiError}>{apiError}</Text>
              {apiError.includes('doğrulanmamış') ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/(auth)/verify-email',
                      params: { email: emailValue || emailParam || '' },
                    })
                  }
                >
                  <Text style={styles.verifyLink}>Doğrulama ekranına git →</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.form}>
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
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Şifre"
                  placeholder="••••••••"
                  secureTextEntry
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.password?.message}
                  returnKeyType="go"
                  onSubmitEditing={handleSubmit(onSubmit)}
                />
              )}
            />
            <Pressable onPress={() => router.push('/(auth)/forgot-password')} style={styles.link}>
              <Text style={styles.linkText}>Şifremi unuttum</Text>
            </Pressable>

            <Button
              title="Giriş Yap"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              disabled={isSubmitting}
              fullWidth
              size="lg"
              style={styles.loginBtn}
            />
          </View>

          <Pressable
            onPress={() => router.push(
              businessMode === '1' ? '/(auth)/register-business' : '/(auth)/register',
            )}
            style={styles.registerRow}
          >
            <Text style={styles.footerText}>
              {businessMode === '1' ? 'İşletme hesabın yok mu? ' : 'Hesabın yok mu? '}
              <Text style={styles.footerBold}>
                {businessMode === '1' ? 'İşletme kaydı oluştur' : 'Kayıt ol'}
              </Text>
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[8],
  },
  form: { gap: spacing[4], paddingTop: spacing[2] },
  link: { alignSelf: 'flex-end' },
  linkText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.medium },
  loginBtn: {
    marginTop: spacing[4],
    minHeight: 56,
  },
  registerRow: {
    alignItems: 'center',
    paddingVertical: spacing[6],
    marginTop: spacing[2],
  },
  footerText: { fontSize: fontSize.sm, color: colors.textSecondary },
  footerBold: { color: colors.primary, fontWeight: fontWeight.semibold },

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
    marginTop: spacing[2],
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
  banner: {
    backgroundColor: colors.primaryLight,
    padding: spacing[3],
    borderRadius: 10,
    marginBottom: spacing[4],
  },
  bannerText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.medium },
  errorBox: {
    backgroundColor: '#FEE2E2',
    padding: spacing[3],
    borderRadius: 10,
    marginBottom: spacing[4],
    gap: spacing[2],
  },
  apiError: { color: colors.error, fontSize: fontSize.sm },
  verifyLink: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
});
