import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { colors } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';

export default function BusinessPanelLayout() {
  const router = useRouter();
  const { canAccessPanel, isLoading, businessId } = useOwnedBusiness();

  useEffect(() => {
    if (!isLoading && !canAccessPanel) {
      router.replace('/(tabs)');
    }
  }, [isLoading, canAccessPanel, router]);

  if (isLoading) {
    return <LoadingSpinner fullScreen message="Yükleniyor..." />;
  }

  if (!canAccessPanel || !businessId) {
    return <LoadingSpinner fullScreen message="İşletme bulunamadı" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.textPrimary },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Dashboard' }} />
      <Stack.Screen name="appointments" options={{ title: 'Randevular' }} />
      <Stack.Screen name="calendar" options={{ title: 'Takvim' }} />
      <Stack.Screen name="services" options={{ title: 'Hizmetler' }} />
      <Stack.Screen name="staff" options={{ title: 'Personel' }} />
    </Stack>
  );
}
