import { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';

function TabIcon({
  name,
  color,
}: {
  name: keyof typeof Feather.glyphMap;
  color: string;
}) {
  return <Feather name={name} size={22} color={color} />;
}

export default function BusinessPanelLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { canAccessPanel, isLoading, businessId } = useOwnedBusiness();
  const role = useAuthStore((s) => s.user?.role);
  const isOwner = role === 'BUSINESS_OWNER';

  const bottomPad = Math.max(insets.bottom, 8);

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
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.textPrimary, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: [styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }],
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color }) => <TabIcon name="home" color={color} />,
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Takvim',
          tabBarIcon: ({ color }) => <TabIcon name="calendar" color={color} />,
        }}
      />
      <Tabs.Screen
        name="appointments"
        options={{
          title: 'Randevular',
          tabBarIcon: ({ color }) => <TabIcon name="list" color={color} />,
        }}
      />
      <Tabs.Screen
        name="staff"
        options={{
          title: 'Personel',
          href: isOwner ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="users" color={color} />,
        }}
      />
      <Tabs.Screen
        name="services"
        options={{
          title: 'Hizmetler',
          href: isOwner ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="scissors" color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Saatler',
          tabBarIcon: ({ color }) => <TabIcon name="clock" color={color} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.background,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  tabLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium },
});
