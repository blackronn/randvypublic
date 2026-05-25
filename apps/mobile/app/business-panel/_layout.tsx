import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useAuthStore } from '@/stores/auth.store';
import { BusinessSideDrawer } from '@/components/business/BusinessSideDrawer';

function TabIcon({ name, color }: { name: keyof typeof Feather.glyphMap; color: string }) {
  return <Feather name={name} size={22} color={color} />;
}

export default function BusinessPanelLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { canAccessPanel, isLoading, isError, businessId, refetch, business } = useOwnedBusiness();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const role = user?.role;
  const isOwner = role === 'BUSINESS_OWNER';
  const [drawerOpen, setDrawerOpen] = useState(false);

  const bottomPad = Math.max(insets.bottom, 8);

  useEffect(() => {
    if (!isLoading && !isError && !canAccessPanel) {
      router.replace('/(tabs)');
    }
  }, [isLoading, isError, canAccessPanel, router]);

  if (isLoading) {
    return <LoadingSpinner fullScreen message="Yükleniyor..." />;
  }

  if (isError) {
    return (
      <View style={errorStyles.container}>
        <Feather name="wifi-off" size={48} color={colors.textTertiary} />
        <Text style={errorStyles.title}>Sunucuya Bağlanılamadı</Text>
        <Text style={errorStyles.desc}>
          API sunucusunun çalıştığından ve telefon ile aynı ağda olduğundan emin ol.
        </Text>
        <TouchableOpacity style={errorStyles.btn} onPress={() => void refetch()}>
          <Text style={errorStyles.btnText}>Yeniden Dene</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!canAccessPanel || !businessId) {
    return (
      <View style={errorStyles.container}>
        <Feather name="briefcase" size={48} color={colors.textTertiary} />
        <Text style={errorStyles.title}>İşletme Bulunamadı</Text>
        <Text style={errorStyles.desc}>Bu hesaba bağlı bir işletme yok.</Text>
      </View>
    );
  }

  // User info for drawer
  const userName = user ? `${user.firstName} ${user.lastName}` : '';
  const userInitials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '';

  const handleLogout = () => {
    Alert.alert('Çıkış Yap', 'Hesabından çıkmak istediğinden emin misin?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Çıkış Yap',
        style: 'destructive',
        onPress: async () => {
          await logout();
          queryClient.clear();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  // Shared header left: hamburger
  const headerLeft = () => (
    <TouchableOpacity
      style={styles.hamburger}
      onPress={() => setDrawerOpen(true)}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Feather name="menu" size={22} color={colors.textPrimary} />
    </TouchableOpacity>
  );

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: colors.white },
          headerTintColor: colors.primary,
          headerTitleStyle: {
            color: colors.textPrimary,
            fontSize: fontSize.md,
            fontWeight: fontWeight.semibold,
          },
          headerShadowVisible: false,
          headerLeft,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textTertiary,
          tabBarStyle: [styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }],
          tabBarLabelStyle: styles.tabLabel,
        }}
      >
        {/* Dashboard */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Dashboard',
            tabBarIcon: ({ color }) => <TabIcon name="home" color={color} />,
          }}
        />

        {/* Takvim */}
        <Tabs.Screen
          name="calendar"
          options={{
            title: 'Takvim',
            tabBarIcon: ({ color }) => <TabIcon name="calendar" color={color} />,
          }}
        />

        {/* Randevular */}
        <Tabs.Screen
          name="appointments"
          options={{
            title: 'Randevular',
            tabBarIcon: ({ color }) => <TabIcon name="list" color={color} />,
          }}
        />

        {/* Personel (owner only) */}
        <Tabs.Screen
          name="staff"
          options={{
            title: 'Personel',
            href: isOwner ? undefined : null,
            tabBarIcon: ({ color }) => <TabIcon name="users" color={color} />,
          }}
        />

        {/* Hizmetler (owner only) */}
        <Tabs.Screen
          name="services"
          options={{
            title: 'Hizmetler',
            href: isOwner ? undefined : null,
            tabBarIcon: ({ color }) => <TabIcon name="scissors" color={color} />,
          }}
        />

        {/* Profil & Hesap — replaces old Settings tab in the tab bar */}
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profil',
            tabBarIcon: ({ color }) => <TabIcon name="user" color={color} />,
          }}
        />

        {/* Settings — hidden from tab bar, accessible via Profil or drawer */}
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Çalışma Saatleri',
            href: null, // hidden from tab bar
          }}
        />
      </Tabs>

      {/* ── Side Drawer (Booksy style) ── */}
      <BusinessSideDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        isOwner={isOwner}
        businessName={business?.name}
        userName={userName}
        userInitials={userInitials}
        onLogout={handleLogout}
      />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.white,
    borderTopColor: colors.border + '44',
    paddingTop: 8,
  },
  tabLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
  },
  hamburger: {
    marginLeft: 16,
    padding: 4,
  },
});

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  desc: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  btn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: colors.primary,
    borderRadius: 12,
  },
  btnText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
});
