import { Tabs, router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/stores/auth.store';
import { colors, fontSize, fontWeight } from '@/constants/theme';

function TabIcon({
  name,
  color,
  badge,
}: {
  name: keyof typeof Feather.glyphMap;
  color: string;
  badge?: number;
}) {
  return (
    <View>
      <Feather name={name} size={22} color={color} />
      {badge && badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const isBusinessPanelUser = role === 'BUSINESS_OWNER' || role === 'STAFF';
  const unread = useAuthStore((s) => s.unreadNotifications);
  const guestMode = !isAuthenticated;

  // Safe area aware tab bar: 52pt visible area + bottom inset (home indicator / gesture bar)
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        // SwipeNavigator kendi geçiş animasyonunu yapıyor; Tabs 'shift' onunla
        // çakışıp animasyon kesilmesine + leaked translateX'e (boş ekran) sebep oluyor.
        animation: 'none',
        tabBarActiveTintColor: colors.heroDark,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: [styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }],
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Keşfet',
          tabBarIcon: ({ color }) => <TabIcon name="compass" color={color} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Ara',
          tabBarIcon: ({ color }) => <TabIcon name="search" color={color} />,
        }}
      />
      <Tabs.Screen
        name="appointments"
        options={{
          title: 'Randevularım',
          // İşletme sahibi/personel kendi business-panel'ini kullanır,
          // bu sekme sadece müşterilere gösterilir.
          href: guestMode || isBusinessPanelUser ? null : undefined,
          tabBarIcon: ({ color }) => <TabIcon name="calendar" color={color} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Bildirimler',
          href: guestMode ? null : undefined,
          tabBarIcon: ({ color }) => <TabIcon name="bell" color={color} badge={unread} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: guestMode ? 'Giriş' : 'Profil',
          href: isBusinessPanelUser ? null : undefined,
          tabBarIcon: ({ color }) => (
            <TabIcon name={guestMode ? 'log-in' : 'user'} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="business-tab"
        options={{
          title: 'İşletmem',
          href: isBusinessPanelUser ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="briefcase" color={color} />,
        }}
        listeners={
          isBusinessPanelUser
            ? {
                tabPress: (e) => {
                  e.preventDefault();
                  router.push('/business-panel');
                },
              }
            : undefined
        }
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.background,
    borderTopColor: colors.border,
    paddingTop: 8,
    // height ve paddingBottom dinamik olarak hesaplanır (useSafeAreaInsets)
    // Sabit height tanımlanmıyor — home indicator / gesture bar için yer bırakır
  },
  tabLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: colors.white, fontSize: 9, fontWeight: fontWeight.bold },
});
