import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';

export default function SubscriptionSuccessScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { businessId } = useOwnedBusiness();
  const params = useLocalSearchParams<{ session_id?: string; plan?: string }>();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [errorMsg, setErrorMsg] = useState('');
  const didVerify = useRef(false);

  useEffect(() => {
    if (!businessId || !params.session_id || !params.plan || didVerify.current) return;
    didVerify.current = true;

    const verify = async () => {
      try {
        await api.post(`/api/businesses/${businessId}/subscription/verify`, {
          sessionId: params.session_id,
          plan: params.plan,
        });
        await qc.invalidateQueries({ queryKey: ['business-subscription', businessId] });
        setStatus('success');
        Toast.show({ type: 'success', text1: 'Odeme tamamlandi', text2: 'Aboneliginiz aktiflestirildi' });

        // 2 saniye sonra abonelik sayfasina yonlendir
        setTimeout(() => {
          router.replace('/business-panel/abonelik');
        }, 2000);
      } catch (e: any) {
        const msg = e?.response?.data?.message ?? e?.message ?? 'Dogrulama basarisiz';
        setErrorMsg(msg);
        setStatus('error');

        setTimeout(() => {
          router.replace('/business-panel/abonelik');
        }, 3000);
      }
    };

    void verify();
  }, [businessId, params.session_id, params.plan]);

  return (
    <View style={s.container}>
      {status === 'verifying' && (
        <>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.title}>Odeme dogrulanıyor...</Text>
          <Text style={s.subtitle}>Lutfen bekleyin</Text>
        </>
      )}

      {status === 'success' && (
        <>
          <View style={s.iconCircle}>
            <Feather name="check" size={40} color="#fff" />
          </View>
          <Text style={s.title}>Odeme Basarili!</Text>
          <Text style={s.subtitle}>Aboneliginiz aktiflestirildi. Yonlendiriliyorsunuz...</Text>
        </>
      )}

      {status === 'error' && (
        <>
          <View style={[s.iconCircle, { backgroundColor: colors.error }]}>
            <Feather name="x" size={40} color="#fff" />
          </View>
          <Text style={s.title}>Dogrulama Hatasi</Text>
          <Text style={s.subtitle}>{errorMsg}</Text>
          <Text style={[s.subtitle, { marginTop: spacing[2] }]}>Abonelik sayfasina yonlendiriliyorsunuz...</Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[6],
    gap: spacing[4],
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
});
