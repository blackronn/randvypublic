/**
 * Business-panel — PagerView master sayfa.
 *
 * 4 ana sekme (Bugün/Takvim/Müşteriler/Menü) burada PagerView içinde
 * her zaman mount edilmiş halde render edilir. Parmakla sürüklerken komşu
 * sayfa GERÇEKTEN görünür (native iOS UIPageViewController / Android ViewPager2).
 *
 * Eski dosyalar (_today.tsx, _calendar.tsx, _musteriler.tsx, _menu.tsx)
 * underscore ile başladığı için expo-router'da route DEĞİL — sadece
 * component olarak import edilirler.
 *
 * Gizli ekranlar (staff, services, settings, ...) Stack içinde ayrı route
 * olarak kalır; menu'den `router.push('/business-panel/staff')` ile açılır.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight } from '@/constants/theme';

import TodayScreen from './_today';
import CalendarScreen from './_calendar';
import CustomersScreen from './_musteriler';
import MenuScreen from './_menu';

type PanelTab = 'index' | 'calendar' | 'musteriler' | 'menu';

interface TabDef {
  key: PanelTab;
  label: string;
  icon: keyof typeof Feather.glyphMap;
}

const TABS: TabDef[] = [
  { key: 'index', label: 'Bugün', icon: 'sun' },
  { key: 'calendar', label: 'Takvim', icon: 'calendar' },
  { key: 'musteriler', label: 'Müşteriler', icon: 'users' },
  { key: 'menu', label: 'Menü', icon: 'menu' },
];

export default function BusinessPanelMaster() {
  const insets = useSafeAreaInsets();
  const pagerRef = useRef<PagerView>(null);

  // URL'den initial tab al (/business-panel?tab=calendar)
  const params = useLocalSearchParams<{ tab?: string; focusAt?: string; focusNonce?: string }>();
  const initialTabKey = params.tab as PanelTab | undefined;
  const initialIndex = initialTabKey
    ? TABS.findIndex((t) => t.key === initialTabKey)
    : 0;
  const [currentIndex, setCurrentIndex] = useState(initialIndex >= 0 ? initialIndex : 0);

  const syncUrl = (idx: number) => {
    // Stack history'ye doğru URL kaydet — alt ekrandan swipe-back doğru tab'a döner
    const tab = TABS[idx]?.key;
    if (tab) router.setParams({ tab });
  };

  const goTo = (i: number) => {
    pagerRef.current?.setPage(i);
    setCurrentIndex(i);
    syncUrl(i);
  };

  /**
   * Android donanım geri tuşu.
   *
   * Panel sekmeleri pager içinde, aralarında gezinme geçmişi yok. Beklenen
   * davranış: önce Bugün sekmesine dön, Bugün'deyken uygulamadan çık.
   *
   * Bugün'de exitApp çağırıyoruz çünkü varsayılan davranış kullanıcı sekmelerine
   * geri dönmek olurdu; işletme kullanıcısı için panel ana ekran sayılıyor.
   */
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (currentIndex !== 0) {
          goTo(0);
          return true;
        }
        BackHandler.exitApp();
        return true;
      });

      return () => subscription.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentIndex]),
  );

  // URL tab parametresi değiştiyse pager'ı senkron tut
  useEffect(() => {
    if (initialTabKey && initialIndex >= 0 && initialIndex !== currentIndex) {
      pagerRef.current?.setPage(initialIndex);
      setCurrentIndex(initialIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTabKey]);

  const bottomPad = Math.max(insets.bottom, 8);

  return (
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
        <View key="today" style={styles.page} collapsable={false}>
          <TodayScreen />
        </View>
        <View key="calendar" style={styles.page} collapsable={false}>
          <CalendarScreen focusAt={params.focusAt} focusNonce={params.focusNonce} />
        </View>
        <View key="customers" style={styles.page} collapsable={false}>
          <CustomersScreen />
        </View>
        <View key="menu" style={styles.page} collapsable={false}>
          <MenuScreen />
        </View>
      </PagerView>

      {/* Custom bottom tab bar */}
      <View style={[styles.tabBar, { height: 52 + bottomPad, paddingBottom: bottomPad }]}>
        {TABS.map((t, i) => {
          const active = i === currentIndex;
          return (
            <TouchableOpacity
              key={t.key}
              activeOpacity={0.7}
              style={styles.tabItem}
              onPress={() => goTo(i)}
            >
              <Feather
                name={t.icon}
                size={22}
                color={active ? colors.primary : colors.textTertiary}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: active ? colors.primary : colors.textTertiary },
                ]}
                numberOfLines={1}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  pager: { flex: 1 },
  page: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border + '44',
    paddingTop: 8,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 8 },
    }),
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: fontSize.xs, fontWeight: fontWeight.medium },
});
