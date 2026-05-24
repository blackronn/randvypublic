import '../global.css';
import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { AppProviders } from '@/providers/AppProviders';
import { LoadingSpinner } from '@/components/ui';
import { useAuthStore } from '@/stores/auth.store';
import { colors } from '@/constants/theme';
import { getGuestAuthRedirect, isGuestAllowedSegments } from '@/lib/navigation-auth';
import Toast from 'react-native-toast-message';

SplashScreen.preventAutoHideAsync();

function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!isHydrated) return;

    const inAuthGroup = segments[0] === '(auth)';
    const segmentList = segments as string[];

    if (!isAuthenticated) {
      const authRedirect = getGuestAuthRedirect(segmentList);
      if (authRedirect) {
        router.replace(authRedirect);
      } else if (!inAuthGroup && !isGuestAllowedSegments(segmentList)) {
        router.replace('/(tabs)');
      }
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isHydrated, segments, router]);

  if (!isHydrated) {
    return <LoadingSpinner fullScreen message="Yükleniyor..." />;
  }

  return <>{children}</>;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <AppProviders>
      <AuthGate>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="business" />
          <Stack.Screen name="appointment" />
          <Stack.Screen name="business-panel" />
        </Stack>
      </AuthGate>
      <StatusBar style="dark" />
      <Toast />
    </AppProviders>
  );
}
