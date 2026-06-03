import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { OtpInput } from '@/components/auth/OtpInput';
import { Button } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { usePendingBusiness } from '@/stores/pending-business.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, spacing } from '@/constants/theme';

const RESEND_COOLDOWN = 60;

export default function VerifyEmailScreen() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const displayEmail = email ?? 'e-posta adresinize';

  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  const { data: pendingBiz, clearPending } = usePendingBusiness();

  const handleVerify = async () => {
    if (otp.length !== 6) {
      setError('6 haneli kodu girin');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      // 1. Email verify
      await authService.verifyEmail(otp);

      // 2. Pending business varsa → otomatik login + işletme oluştur
      if (pendingBiz) {
        try {
          // Email + şifre ile otomatik login
          // authService.verifyEmail backend'de auto-login token döndürmüyorsa kullanıcıyı
          // login ekranına yönlendir, oradan giriş yaptıktan sonra işletme oluşur.
          // Ama eğer email zaten doğrulandıysa direkt /api/businesses POST eden yere atalım.
          // Burada en güvenlisi: pending data'yı koruyup login'e gönder; login sonrası
          // BusinessOwner ise pending business'i oluştur.
          // Şu an pending'i koruyoruz, login'e atıyoruz.
          router.replace({
            pathname: '/(auth)/login',
            params: { verified: '1', email: email ?? '', createBusiness: '1' },
          });
        } catch {
          // Hata olursa da login'e at
          router.replace({
            pathname: '/(auth)/login',
            params: { verified: '1', email: email ?? '' },
          });
        }
        return;
      }

      // 3. Normal customer akışı
      router.replace({
        pathname: '/(auth)/login',
        params: { verified: '1' },
      });
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || !email) return;
    try {
      const result = await authService.resendVerification(email);
      setResendMessage(result.message);
      setCountdown(RESEND_COOLDOWN);
    } catch (err) {
      setResendMessage(getApiError(err).message);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <AuthScreenHeader
            title="E-posta Doğrula"
            subtitle="Hesabını aktifleştirmek için kodu gir"
          />
          <Text style={styles.info}>
            <Text style={styles.emailBold}>{displayEmail}</Text> adresine doğrulama kodu gönderdik.
          </Text>

          <OtpInput value={otp} onChange={setOtp} error={error ?? undefined} />

          <Button
            title="Kodu Doğrula"
            onPress={handleVerify}
            loading={isSubmitting}
            disabled={isSubmitting || otp.length !== 6}
            fullWidth
            size="lg"
            style={styles.verifyBtn}
          />

          <View style={styles.resendWrap}>
            <Button
              title={
                countdown > 0 ? `Kodu Tekrar Gönder (${countdown}s)` : 'Kodu Tekrar Gönder'
              }
              variant="ghost"
              onPress={handleResend}
              disabled={countdown > 0}
              fullWidth
            />
            {resendMessage ? <Text style={styles.resendOk}>{resendMessage}</Text> : null}
          </View>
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
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
  },
  info: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    lineHeight: 24,
    marginBottom: spacing[6],
  },
  emailBold: { color: colors.textPrimary, fontWeight: '600' },
  verifyBtn: { marginTop: spacing[6], minHeight: 56 },
  resendWrap: { marginTop: spacing[6], gap: spacing[2] },
  resendOk: { fontSize: fontSize.sm, color: colors.success, textAlign: 'center' },
});
