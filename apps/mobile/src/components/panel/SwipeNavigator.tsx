/**
 * SwipeNavigator
 * ---------------
 * Yatay swipe ile sekmeler arası geçiş + parmak takip eden smooth animasyon.
 *
 * Reanimated worklet kullanır: parmak sürüklenirken ekran translateX ile
 * birlikte kayar (peek), bırakınca eşik aşılmışsa o yöndeki sekmeye geçer,
 * aşılmamışsa spring ile geri yaslanır.
 *
 * "PEEK HINT": Kullanıcı parmakla sürüklerken yan tarafta hedef sekmenin
 * adı + ikonu + arka plan görünür — "diğer sayfayı görerek" hissi verir.
 * Gerçek route mount'u değil (cache karmaşası olmasın diye), ama Booksy/
 * Airbnb tarzı visual feedback sağlar.
 */
import React, { useCallback } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  cancelAnimation,
  Easing,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import { USER_TAB_HINTS, PANEL_TAB_HINTS } from '@/hooks/useUserTabSwipe';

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

// İki hint setini birleştir; lookup hangisinde varsa onu kullan
const ALL_HINTS = { ...PANEL_TAB_HINTS, ...USER_TAB_HINTS };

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

  const prevTab = idx > 0 ? tabs[idx - 1] : null;
  const nextTab = idx < tabs.length - 1 ? tabs[idx + 1] : null;
  const prevHint = prevTab ? ALL_HINTS[prevTab] : null;
  const nextHint = nextTab ? ALL_HINTS[nextTab] : null;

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

  // Mevcut ekranın transform stili
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  // Sol peek (parmak sağa kayınca = translateX > 0 = ÖNCEKI sekme açığa çıkar)
  const leftPeekStyle = useAnimatedStyle(() => {
    const opacity = interpolate(translateX.value, [0, MAX_PEEK], [0, 1], Extrapolation.CLAMP);
    return { opacity };
  });

  // Sağ peek (parmak sola kayınca = translateX < 0 = SONRAKI sekme açığa çıkar)
  const rightPeekStyle = useAnimatedStyle(() => {
    const opacity = interpolate(translateX.value, [-MAX_PEEK, 0], [1, 0], Extrapolation.CLAMP);
    return { opacity };
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.container}>
        {/* SOL peek hint — önceki sekme (parmak sağa kaydırınca solda görünür) */}
        {prevHint && (
          <Animated.View style={[styles.peek, styles.peekLeft, leftPeekStyle]} pointerEvents="none">
            <View style={styles.peekIconWrap}>
              <Feather name={prevHint.icon} size={22} color={colors.primary} />
            </View>
            <Text style={styles.peekLabel}>{prevHint.label}</Text>
          </Animated.View>
        )}
        {/* SAĞ peek hint — sonraki sekme */}
        {nextHint && (
          <Animated.View style={[styles.peek, styles.peekRight, rightPeekStyle]} pointerEvents="none">
            <View style={styles.peekIconWrap}>
              <Feather name={nextHint.icon} size={22} color={colors.primary} />
            </View>
            <Text style={styles.peekLabel}>{nextHint.label}</Text>
          </Animated.View>
        )}

        <Animated.View style={[styles.content, animatedStyle]}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden', backgroundColor: colors.background },
  content: { flex: 1, backgroundColor: colors.background },
  peek: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: MAX_PEEK,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surface,
    gap: 8,
  },
  peekLeft: { left: 0 },
  peekRight: { right: 0 },
  peekIconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: colors.primary + '15',
    alignItems: 'center', justifyContent: 'center',
  },
  peekLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
});
