/**
 * SwipeNavigator
 * ---------------
 * Yatay swipe ile sekmeler arası geçiş + parmak takip eden smooth animasyon.
 *
 * Reanimated worklet kullanır: parmak sürüklenirken ekran translateX ile
 * birlikte kayar (peek), bırakınca eşik aşılmışsa o yöndeki sekmeye geçer,
 * aşılmamışsa spring ile geri yaslanır.
 *
 * Generic — TAB_ORDER + ROUTE_MAP prop'larıyla hem business-panel hem
 * user-tabs için kullanılır.
 */
import React, { useCallback } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  Easing,
} from 'react-native-reanimated';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
// Parmak sürüklendiğinde maks ne kadar takip etsin (kullanıcı diğer ekrana doğru kaydığını hisseder)
const MAX_PEEK = SCREEN_WIDTH * 0.35;
// Eşik (px) — bu kadar aşıldıysa sekme geçişi tetiklenir
const SWITCH_THRESHOLD = SCREEN_WIDTH * 0.22;
// Velocity eşiği (px/s) — flick ile düşük mesafede de geçiş
const VELOCITY_THRESHOLD = 600;

// İşletme paneli için varsayılan sıra/route — geriye uyum için props'suz kullanım
export type PanelTab = 'index' | 'calendar' | 'musteriler' | 'menu';
const DEFAULT_PANEL_ORDER: PanelTab[] = ['index', 'calendar', 'musteriler', 'menu'];
const DEFAULT_PANEL_ROUTES: Record<string, string> = {
  index: '/business-panel',
  calendar: '/business-panel/calendar',
  musteriler: '/business-panel/musteriler',
  menu: '/business-panel/menu',
};

interface Props {
  current: string;
  children: React.ReactNode;
  /** Sekme sırası (varsayılan: business-panel) */
  tabs?: string[];
  /** key → route eşlemesi (varsayılan: business-panel) */
  routes?: Record<string, string>;
}

export function SwipeNavigator({
  current,
  children,
  tabs = DEFAULT_PANEL_ORDER,
  routes = DEFAULT_PANEL_ROUTES,
}: Props) {
  const router = useRouter();
  const idx = tabs.indexOf(current);
  const translateX = useSharedValue(0);

  const navigateTo = useCallback(
    (tabKey: string) => {
      const route = routes[tabKey];
      if (route) router.navigate(route as never);
    },
    [router, routes],
  );

  // Worklet'ten JS thread'e geç: animasyon snap'ten sonra navigate et
  const goToTab = (direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= tabs.length) return;
    navigateTo(tabs[targetIdx]);
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      // Sınırlardaki sekmelerde kenar yönüne sürüklenince direnç (rubber-band) ver
      const atLeftEdge = idx === 0;
      const atRightEdge = idx === tabs.length - 1;
      let dx = e.translationX;
      if ((atLeftEdge && dx > 0) || (atRightEdge && dx < 0)) {
        dx = dx * 0.35; // direnç
      }
      // Maksimum peek mesafesiyle sınırla
      if (dx > MAX_PEEK) dx = MAX_PEEK;
      if (dx < -MAX_PEEK) dx = -MAX_PEEK;
      translateX.value = dx;
    })
    .onEnd((e) => {
      const dx = e.translationX;
      const vx = e.velocityX;
      const meetsThreshold =
        Math.abs(dx) > SWITCH_THRESHOLD || Math.abs(vx) > VELOCITY_THRESHOLD;

      if (meetsThreshold) {
        // Hangi yöne? sağa kaydırma (dx > 0) → ÖNCEKİ sekme; sola → SONRAKİ
        const dir: -1 | 1 = dx > 0 ? -1 : 1;
        const targetIdx = idx + dir;
        const inRange = targetIdx >= 0 && targetIdx < tabs.length;

        if (inRange) {
          // Görsel olarak diğer ekrana doğru kaydır, sonra navigate
          const exitX = dir === 1 ? -SCREEN_WIDTH * 0.4 : SCREEN_WIDTH * 0.4;
          translateX.value = withTiming(
            exitX,
            { duration: 140, easing: Easing.out(Easing.cubic) },
            (finished) => {
              if (finished) {
                runOnJS(goToTab)(dir);
                // Yeni ekran yüklenince translateX hızla 0'a — yumuşak görünüm
                translateX.value = withTiming(0, { duration: 1 });
              }
            },
          );
          return;
        }
      }
      // Eşik aşılmadı veya kenardayız: spring ile orijinal pozisyona dön
      translateX.value = withSpring(0, { damping: 18, stiffness: 220, mass: 0.6 });
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.container, animatedStyle]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
