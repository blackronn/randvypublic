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
  const [emailCountdown, setEmailCountdown] = useState(0);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  useEffect(() => {
    if (emailCountdown <= 0) return;
    const t = setInterval(() => setEmailCountdown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [emailCountdown]);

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

  const handleResend = async (channel?: 'whatsapp' | 'email') => {
    if (!email) return;
    if (channel === 'email' && emailCountdown > 0) return;
    if (!channel && countdown > 0) return;

    if (channel === 'email') setIsSendingEmail(true);
    setResendMessage(null);
    try {
      const result = await authService.resendVerification(email, channel);
      setResendMessage(result.message);
      if (channel === 'email') {
        setEmailCountdown(RESEND_COOLDOWN);
      } else {
        setCountdown(RESEND_COOLDOWN);
      }
    } catch (err) {
      setResendMessage(getApiError(err).message);
    } finally {
      if (channel === 'email') setIsSendingEmail(false);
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
            title="Hesabını Doğrula"
            subtitle="Hesabını aktifleştirmek için kodu gir"
          />
          {displayPhone ? (
            <Text style={styles.info}>
              Doğrulama kodunu{' '}
              <Text style={styles.contactBold}>{displayPhone}</Text>{' '}
              numaralı hattına WhatsApp üzerinden ilettik.
            </Text>
          ) : (
            <Text style={styles.info}>
              Doğrulama kodunu kayıt sırasında verdiğin cep telefonuna WhatsApp üzerinden ilettik.
            </Text>
          )}

          <View style={styles.emailFallbackCard}>
            <Text style={styles.emailFallbackTitle}>
              ✉️ WhatsApp kullanmıyor musun ya da mesaj gelmedi mi?
            </Text>
            <Button
              title={
                isSendingEmail
                  ? 'E-posta Gönderiliyor…'
                  : emailCountdown > 0
                  ? `E-posta Gönderildi (${emailCountdown}s)`
                  : `E-posta ile Kod Al (${displayEmail})`
              }
              variant="outline"
              size="sm"
              onPress={() => handleResend('email')}
              disabled={emailCountdown > 0 || isSendingEmail}
            />
          </View>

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
                countdown > 0 ? `WhatsApp ile Tekrar Gönder (${countdown}s)` : 'WhatsApp ile Tekrar Gönder'
              }
              variant="ghost"
              onPress={() => handleResend('whatsapp')}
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
    marginBottom: spacing[3],
  },
  contactBold: { color: colors.textPrimary, fontWeight: fontWeight.bold },
  emailFallbackCard: {
    backgroundColor: '#fffbeb',
    borderColor: '#fef3c7',
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing[3],
    marginBottom: spacing[5],
    alignItems: 'center',
    gap: spacing[2],
  },
  emailFallbackTitle: {
    fontSize: fontSize.xs,
    color: '#92400e',
    fontWeight: fontWeight.medium,
    textAlign: 'center',
  },
  verifyBtn: { marginTop: spacing[6], minHeight: 56 },
  resendWrap: { marginTop: spacing[6], gap: spacing[2] },
  resendOk: { fontSize: fontSize.sm, color: colors.success, textAlign: 'center' },
});
