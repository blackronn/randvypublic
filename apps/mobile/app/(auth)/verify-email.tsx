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
import { useAuth } from '@/hooks/useAuth';
import Toast from 'react-native-toast-message';
import { usePendingBusiness } from '@/stores/pending-business.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

const RESEND_COOLDOWN = 60;

function formatDisplayPhone(phone?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  const local = digits.length >= 10 ? digits.slice(-10) : digits;
  if (local.length !== 10) return phone;
  return `+90 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 8)} ${local.slice(8)}`;
}

export default function VerifyEmailScreen() {
  const { email, phone } = useLocalSearchParams<{ email: string; phone?: string }>();
  const displayEmail = email ?? 'e-posta adresin';
  const displayPhone = formatDisplayPhone(phone);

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
  const { login } = useAuth();

  const handleVerify = async () => {
    if (otp.length !== 6) {
      setError('6 haneli kodu girin');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const auth = await authService.verifyEmail(otp, email ?? '');

      // Backend auto-login token döndürüyorsa → doğrudan giriş yap (tekrar login yok)
      if (auth?.accessToken && auth?.user) {
        await login({ user: auth.user, accessToken: auth.accessToken, refreshToken: auth.refreshToken });

        // İşletme kaydı bekliyorsa otomatik oluştur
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
          } catch (bizErr) {
            Toast.show({
              type: 'error',
              text1: 'İşletme oluşturulamadı',
              text2: getApiError(bizErr).message,
            });
            router.replace('/(tabs)');
          }
          return;
        }

        router.replace('/(tabs)');
        return;
      }

      // Fallback (eski backend, token yok): login ekranına yönlendir
      router.replace({
        pathname: '/(auth)/login',
        params: { verified: '1', email: email ?? '', ...(pendingBiz ? { createBusiness: '1' } : {}) },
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
            title="Hesabini Dogrula"
            subtitle="Hesabini aktiflestirmek icin kodu gir"
          />
          {displayPhone ? (
            <Text style={styles.info}>
              Doğrulama kodunu{' '}
              <Text style={styles.contactBold}>{displayPhone}</Text>{' '}
              numarasına WhatsApp ile gönderdik. WhatsApp ile ulaştırılamazsa kodu{' '}
              <Text style={styles.contactBold}>{displayEmail}</Text>{' '}
              adresine e-posta ile gönderiyoruz.
            </Text>
          ) : (
            <Text style={styles.info}>
              Doğrulama kodunu{' '}
              <Text style={styles.contactBold}>{displayEmail}</Text>{' '}
              adresine gönderdik.
            </Text>
          )}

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
  contactBold: { color: colors.textPrimary, fontWeight: fontWeight.bold },
  verifyBtn: { marginTop: spacing[6], minHeight: 56 },
  resendWrap: { marginTop: spacing[6], gap: spacing[2] },
  resendOk: { fontSize: fontSize.sm, color: colors.success, textAlign: 'center' },
});
