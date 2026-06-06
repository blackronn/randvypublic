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
 *
 * GÜVENLİK: 3 katmanlı reset (boş-ekran sorununa karşı)
 *  1) onBegin'de cancelAnimation + translateX=0 → mid-anim yeni gesture race'i
 *  2) çıkış animasyonu callback'inde finished durumuna bakmadan translateX=0
 *  3) useFocusEffect ile her focus/blur'da translateX=0 (cache'li ekran sigortası)
 */
import React, { useCallback } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const MAX_PEEK = SCREEN_WIDTH * 0.35;
const SWITCH_THRESHOLD = SCREEN_WIDTH * 0.22;
const VELOCITY_THRESHOLD = 600;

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
  tabs?: string[];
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

  const goToTab = (direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= tabs.length) return;
    navigateTo(tabs[targetIdx]);
  };

  // ── Katman 3 (sigorta): Ekran her focus/blur olduğunda translateX'i sıfırla.
  // Tabs default cache'li olduğundan, leak değer kalsa bile burası temizler.
  useFocusEffect(
    useCallback(() => {
      translateX.value = 0;
      return () => {
        cancelAnimation(translateX);
        translateX.value = 0;
      };
    }, [translateX]),
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-12, 12])
    // ── Katman 1: Yeni gesture başlarken eski animasyonları öldür.
    .onBegin(() => {
      'worklet';
      cancelAnimation(translateX);
      translateX.value = 0;
    })
    .onUpdate((e) => {
      const atLeftEdge = idx === 0;
      const atRightEdge = idx === tabs.length - 1;
      let dx = e.translationX;
      if ((atLeftEdge && dx > 0) || (atRightEdge && dx < 0)) {
        dx = dx * 0.35;
      }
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
        const dir: -1 | 1 = dx > 0 ? -1 : 1;
        const targetIdx = idx + dir;
        const inRange = targetIdx >= 0 && targetIdx < tabs.length;

        if (inRange) {
          const exitX = dir === 1 ? -SCREEN_WIDTH * 0.4 : SCREEN_WIDTH * 0.4;
          translateX.value = withTiming(
            exitX,
            { duration: 140, easing: Easing.out(Easing.cubic) },
            (finished) => {
              'worklet';
              // ── Katman 2: finished durumuna BAKMA, her durumda 0'a SET.
              // Eski kod sadece finished=true'da reset ediyordu → kesilirse leak.
              translateX.value = 0;
              if (finished) {
                runOnJS(goToTab)(dir);
              }
            },
          );
          return;
        }
      }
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
