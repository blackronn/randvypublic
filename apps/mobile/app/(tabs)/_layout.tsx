/**
 * Custom Tabs Layout — react-native-pager-view tabanlı.
 *
 * Önceki yapıda her tab ayrı route + expo-router Tabs idi; swipe ile komşu
 * ekranı GÖRMEK mümkün değildi (cache'lenmiş başka route'lar).
 *
 * Yeni yapı: tek bir parent layout, içinde PagerView ile 5 ekran HER ZAMAN
 * render edilir (native UIPageViewController / ViewPager2). Parmakla yan
 * tarafa kaydırınca komşu ekran GERÇEKTEN GÖRÜNÜR — Booksy/Instagram tarzı.
 *
 * - SwipeNavigator wrap'ları artık gerekmiyor (her tab dosyasından çıkarıldı).
 * - URL navigation: TabRouterContext üzerinden `goTo(tab)` ile pager.setPage'e
 *   bağlanır. router.push('/(tabs)') hâlâ index'i açar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/stores/auth.store';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import {
  TabRouterContext,
  USER_TAB_INDEX,
  type UserTab,
} from '@/hooks/useTabRouter';

// Tab dosyalarını component olarak import et (route değil — pager içine giriyor)
import IndexScreen from './index';
import SearchScreen from './search';
import AppointmentsScreen from './appointments';
import NotificationsScreen from './notifications';
import ProfileScreen from './profile';

interface TabDef {
  key: UserTab;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  guestHidden?: boolean;
  businessOnly?: boolean;
}

const ALL_TABS: TabDef[] = [
  { key: 'index', label: 'Keşfet', icon: 'compass' },
  { key: 'search', label: 'Ara', icon: 'search' },
  { key: 'appointments', label: 'Randevular', icon: 'calendar', guestHidden: true },
  { key: 'notifications', label: 'Bildirimler', icon: 'bell', guestHidden: true },
  { key: 'profile', label: 'Profil', icon: 'user' },
  { key: 'business-tab', label: 'İşletmem', icon: 'briefcase', businessOnly: true },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const pagerRef = useRef<PagerView>(null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const isBusinessUser = role === 'BUSINESS_OWNER' || role === 'STAFF';
  const guestMode = !isAuthenticated;
  const unread = useAuthStore((s) => s.unreadNotifications);

  // Görünür tab seti (role-aware)
  const visibleTabs = ALL_TABS.filter((t) => {
    if (t.businessOnly && !isBusinessUser) return false;
    if (t.guestHidden && guestMode) return false;
    // Isletme sahibi de musteri tarafinda profil sahibi: favorileri, yorumlari
    // ve randevulari var. Profil sekmesi Isletmem'in yanindan kaldirilmaz.
    return true;
  });

  // URL'den initial tab al (/(tabs)?tab=search)
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTabKey = params.tab as UserTab | undefined;
  const initialIndex = initialTabKey
    ? visibleTabs.findIndex((t) => t.key === initialTabKey)
    : 0;
  const [currentIndex, setCurrentIndex] = useState(initialIndex >= 0 ? initialIndex : 0);
  const currentTab = visibleTabs[currentIndex]?.key ?? 'index';

  const syncUrl = (idx: number) => {
    const tab = visibleTabs[idx]?.key;
    if (tab) router.setParams({ tab });
  };

  const goTo = (tab: UserTab) => {
    // İşletme tab'ı → kendi paneline yönlendir (pager içinde değil)
    if (tab === 'business-tab') {
      // push degil replace: panel kullanici sekmelerinin ustune binerse geri tusu
      // (ve iOS'ta kenardan kaydirma) kullanici paneline donuyor.
      router.replace('/business-panel');
      return;
    }
    const idx = visibleTabs.findIndex((t) => t.key === tab);
    if (idx < 0) return;
    pagerRef.current?.setPage(idx);
    setCurrentIndex(idx);
    syncUrl(idx);
  };

  /**
   * Android donanım geri tuşu.
   *
   * Sekmeler pager içinde olduğu için gezinme geçmişi yok; varsayılan davranış
   * hangi sekmede olursan ol uygulamadan çıkmak. Beklenen davranış: önce Keşfet'e
   * dön, Keşfet'teyken çık.
   *
   * useFocusEffect şart: üste bir ekran push edildiğinde (işletme detayı vb.)
   * geri tuşu o ekranı kapatmalı, sekme değiştirmemeli.
   */
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (currentIndex === 0) return false; // Keşfet: varsayılan davranış → çıkış
        goTo('index');
        return true;
      });

      return () => subscription.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentIndex]),
  );

  // URL'den tab değiştiyse pager'ı senkron tut
  useEffect(() => {
    if (initialTabKey && initialIndex >= 0 && initialIndex !== currentIndex) {
      pagerRef.current?.setPage(initialIndex);
      setCurrentIndex(initialIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTabKey]);

  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <TabRouterContext.Provider value={{ goTo, current: currentTab }}>
      <View style={styles.container}>
        <PagerView
          ref={pagerRef}
          style={styles.pager}
          initialPage={currentIndex}
          onPageSelected={(e) => {
            const i = e.nativeEvent.position;
            setCurrentIndex(i);
            syncUrl(i);
          }}
          offscreenPageLimit={1}
        >
          {visibleTabs.map((t) => (
            <View key={t.key} style={styles.page} collapsable={false}>
              {t.key === 'index' && <IndexScreen />}
              {t.key === 'search' && <SearchScreen />}
              {t.key === 'appointments' && <AppointmentsScreen />}
              {t.key === 'notifications' && <NotificationsScreen />}
              {t.key === 'profile' && <ProfileScreen />}
              {/* business-tab pager'da değil, goTo() üzerinde direkt yönlendirir */}
            </View>
          ))}
        </PagerView>

        {/* Custom bottom tab bar */}
        <View style={[styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }]}>
          {ALL_TABS.filter((t) => {
            if (t.businessOnly && !isBusinessUser) return false;
            if (t.guestHidden && guestMode) return false;
            return true;
          }).map((t) => {
            const active = t.key === currentTab;
            const showBadge = t.key === 'notifications' && unread > 0;
            const label =
              t.key === 'profile' && guestMode
                ? 'Giriş'
                : t.key === 'profile' && guestMode === false
                  ? 'Profil'
                  : t.label;
            const iconName =
              t.key === 'profile' && guestMode ? 'log-in' : t.icon;
            return (
              <TouchableOpacity
                key={t.key}
                activeOpacity={0.7}
                style={styles.tabItem}
                onPress={() => {
                  goTo(t.key);
                  // Sekme çubuğundan Ara'ya basınca da arama kutusu odaklansın;
                  // token'ı search.tsx dinler. goTo içine koymadık: programatik
                  // geçişlerin (geri tuşu vb.) hepsi klavye açmamalı.
                  if (t.key === 'search') router.setParams({ focusSearch: String(Date.now()) });
                }}
              >
                <View>
                  <Feather
                    name={iconName}
                    size={22}
                    color={active ? colors.heroDark : colors.textTertiary}
                  />
                  {showBadge && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? colors.heroDark : colors.textTertiary },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </TabRouterContext.Provider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  pager: { flex: 1 },
  page: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.04, shadowRadius: 6 },
      android: { elevation: 8 },
    }),
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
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
