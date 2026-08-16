import '../global.css';
import { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AppProviders } from '@/providers/AppProviders';
import { LoadingSpinner } from '@/components/ui';
import { useAuthStore } from '@/stores/auth.store';
import { applyGlobalFont } from '@/constants/global-font';
import { RandvySplashAnimation } from '@/components/brand/RandvySplashAnimation';
import { AppUpdateGate } from '@/components/system/AppUpdateGate';
import { StatusBarBackdrop } from '@/components/StatusBarBackdrop';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Plus Jakarta Sans'i tüm <Text>/<TextInput>'lere uygula (ilk render'dan önce).
applyGlobalFont();
import { getGuestAuthRedirect, isGuestAllowedSegments } from '@/lib/navigation-auth';
import Toast from 'react-native-toast-message';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useTheme } from '@/providers/ThemeProvider';
import { hydrateLocale } from '@/i18n';

SplashScreen.preventAutoHideAsync();

const BUSINESS_ROLES = new Set(['BUSINESS_OWNER', 'STAFF']);

function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const mustChangePassword = useAuthStore((s) => s.user?.mustChangePassword);
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!isHydrated) return;

    // Geçici şifreyle giren personel: hangi ekranda olursa olsun zorunlu şifre ekranına
    // (login replace yarışı / swipe-back ile atlatılamasın diye tek-nokta guard).
    if (isAuthenticated && mustChangePassword && segments[0] !== 'change-password') {
      router.replace({ pathname: '/change-password', params: { forced: '1' } });
      return;
    }

    const inAuthGroup = segments[0] === '(auth)';
    const inBusinessPanel = segments[0] === 'business-panel';
    const segmentList = segments as string[];

    if (!isAuthenticated) {
      const authRedirect = getGuestAuthRedirect(segmentList);
      if (authRedirect) {
        router.replace(authRedirect);
      } else if (!inAuthGroup && !isGuestAllowedSegments(segmentList)) {
        router.replace('/(tabs)');
      }
    } else if (isAuthenticated && inAuthGroup) {
      // İşletme kaydı, giriş yapmış kullanıcı için de geçerli bir ekran:
      // müşteri hesabının üzerine işletme açılabiliyor. Buradan atılırsa
      // "İşletme Kaydı Aç" hiçbir yere gitmiyormuş gibi görünüyor.
      if (segmentList[1] === 'register-business') return;

      // Redirect business users straight to their panel after login
      if (role && BUSINESS_ROLES.has(role)) {
        router.replace('/business-panel');
      } else {
        router.replace('/(tabs)');
      }
    }
  }, [isAuthenticated, isHydrated, segments, router, role, mustChangePassword]);

  if (!isHydrated) {
    return <LoadingSpinner fullScreen message="Yükleniyor..." />;
  }

  return <>{children}</>;
}

/**
 * Toast'u durum çubuğu şeridinin altından başlatır.
 *
 * Kütüphanenin varsayılan `topOffset` değeri 40; çentikli cihazlarda üst
 * güvenli alan bundan büyük olduğu için bildirim şeridin altına giriyor ve
 * metnin üst kısmı görünmüyordu. Güvenli alan kadar aşağı alınır.
 *
 * `SafeAreaProvider` içinde kalması gerektiği için ayrı bileşen.
 */
function AppToast() {
  const insets = useSafeAreaInsets();
  return <Toast topOffset={insets.top + 8} />;
}

function ThemedNavigator() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'slide_from_right', gestureEnabled: true }}>
      <Stack.Screen name="index" /><Stack.Screen name="(auth)" /><Stack.Screen name="(tabs)" />
      <Stack.Screen name="business" /><Stack.Screen name="appointment" /><Stack.Screen name="business-panel" />
      <Stack.Screen name="email-change" /><Stack.Screen name="change-password" /><Stack.Screen name="profile-help" />
    </Stack>
  );
}

export default function RootLayout() {
  const [showBrandSplash, setShowBrandSplash] = useState(true);
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  usePushNotifications();

  useEffect(() => {
    void hydrateLocale();
    if (fontsLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <AppProviders>
      <AppUpdateGate>
        <AuthGate>
          <ThemedNavigator />
        </AuthGate>
      </AppUpdateGate>
      {/* Durum çubuğu zemini en üstte kalsın diye navigator'dan sonra render edilir. */}
      <StatusBarBackdrop />
      {showBrandSplash && <RandvySplashAnimation onFinish={() => setShowBrandSplash(false)} />}
      <AppToast />
    </AppProviders>
  );
}
