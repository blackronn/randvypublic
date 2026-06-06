import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { getApiBaseUrl } from '@/utils/api-config';

// ─── Layout ───────────────────────────────────────────────────────────────────
export default function BusinessPanelLayout() {
  const insets = useSafeAreaInsets();
  const { canAccessPanel, isLoading, isError, refetch } = useOwnedBusiness();

  const bottomPad = Math.max(insets.bottom, 8);

  if (isLoading) return <LoadingSpinner fullScreen message="Yükleniyor..." />;

  if (isError || (!isLoading && !canAccessPanel)) {
    const apiUrl = getApiBaseUrl();
    return (
      <View style={err.container}>
        <Feather name={isError ? 'wifi-off' : 'briefcase'} size={48} color={colors.textTertiary} />
        <Text style={err.title}>{isError ? 'Sunucuya Bağlanılamadı' : 'İşletme Bulunamadı'}</Text>
        {isError && (
          <>
            <Text style={err.hint}>
              Telefonun aynı Wi-Fi'de olduğundan emin ol{'\n'}
              ve API'nin çalıştığını kontrol et.
            </Text>
            <Text style={err.url}>{apiUrl}</Text>
            <TouchableOpacity style={err.btn} onPress={() => void refetch()}>
              <Text style={err.btnText}>Yeniden Dene</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          // SwipeNavigator kendi geçiş animasyonunu yapıyor; Tabs 'shift' onunla
          // çakışıp animasyon kesilmesine + leaked translateX'e (boş ekran) sebep oluyor.
          animation: 'none',
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textTertiary,
          tabBarStyle: [styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }],
          tabBarLabelStyle: styles.tabLabel,
        }}
      >
        {/* 1 — Bugün */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Bugün',
            tabBarIcon: ({ color }) => <Feather name="sun" size={22} color={color} />,
          }}
        />

        {/* 2 — Takvim */}
        <Tabs.Screen
          name="calendar"
          options={{
            title: 'Takvim',
            tabBarIcon: ({ color }) => <Feather name="calendar" size={22} color={color} />,
          }}
        />

        {/* 3 — Müşteriler (yeni gizli) */}
        <Tabs.Screen name="yeni" options={{ href: null }} />

        {/* 4 — Müşteriler */}
        <Tabs.Screen
          name="musteriler"
          options={{
            title: 'Müşteriler',
            tabBarIcon: ({ color }) => <Feather name="users" size={22} color={color} />,
          }}
        />

        {/* 5 — Menü */}
        <Tabs.Screen
          name="menu"
          options={{
            title: 'Menü',
            tabBarIcon: ({ color }) => <Feather name="menu" size={22} color={color} />,
          }}
        />

        {/* Gizli (tab'da görünmez, link olarak erişilebilir) */}
        <Tabs.Screen name="appointments"  options={{ href: null }} />
        <Tabs.Screen name="staff"         options={{ href: null }} />
        <Tabs.Screen name="services"      options={{ href: null }} />
        <Tabs.Screen name="profile"       options={{ href: null }} />
        <Tabs.Screen name="settings"      options={{ href: null }} />
        <Tabs.Screen name="rapor"         options={{ href: null }} />
        <Tabs.Screen name="ayarlar"       options={{ href: null }} />
        <Tabs.Screen name="abonelik"      options={{ href: null }} />
        <Tabs.Screen name="checkout"      options={{ href: null }} />
        <Tabs.Screen name="my-profile"    options={{ href: null }} />
        <Tabs.Screen name="social-media"  options={{ href: null }} />
        <Tabs.Screen name="time-off"      options={{ href: null }} />
      </Tabs>

    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.white,
    borderTopColor: colors.border + '44',
    paddingTop: 8,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 8 },
    }),
  },
  tabLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium },
});

const err = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, textAlign: 'center' },
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  url: { fontSize: fontSize.xs, color: colors.textTertiary, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }), marginTop: 4 },
  btn: { marginTop: 8, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: colors.primary, borderRadius: 12 },
  btnText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});
