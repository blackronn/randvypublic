/**
 * SwipeNavigator
 * ---------------
 * Yatay swipe ile business-panel tab'ları arasında geçiş.
 * Bugün → Takvim → Müşteriler → Menü sırası.
 *
 * Reanimated worklet KULLANMAZ — Gesture.Pan().runOnJS(true) ile
 * doğrudan JS thread'inde çalışır. Bu, reanimated kurulum
 * problemlerine karşı dayanıklıdır.
 */
import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  GestureDetector,
  Gesture,
} from 'react-native-gesture-handler';

export type PanelTab = 'index' | 'calendar' | 'musteriler' | 'menu';

// Tab sırası — sağa kaydırma = ÖNCEKİ tab; sola kaydırma = SONRAKİ tab
const TAB_ORDER: PanelTab[] = ['index', 'calendar', 'musteriler', 'menu'];

const ROUTE_MAP: Record<PanelTab, string> = {
  index: '/business-panel',
  calendar: '/business-panel/calendar',
  musteriler: '/business-panel/musteriler',
  menu: '/business-panel/menu',
};

interface Props {
  current: PanelTab;
  children: React.ReactNode;
  /** Yatay swipe eşiği (px) — bu kadar çekildikten sonra geçiş tetiklenir */
  threshold?: number;
}

export function SwipeNavigator({ current, children, threshold = 60 }: Props) {
  const router = useRouter();
  const idx = TAB_ORDER.indexOf(current);

  const handleSwipe = useCallback(
    (dx: number, vx: number) => {
      if (Math.abs(dx) < threshold && Math.abs(vx) < 500) return;
      if (dx > 0 && idx > 0) {
        const tab = TAB_ORDER[idx - 1];
        router.navigate(ROUTE_MAP[tab] as any);
      } else if (dx < 0 && idx < TAB_ORDER.length - 1) {
        const tab = TAB_ORDER[idx + 1];
        router.navigate(ROUTE_MAP[tab] as any);
      }
    },
    [idx, router, threshold],
  );

  // Pan jesti — JS modunda çalışır (worklet kurulumuna bağımlı değil)
  const pan = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-12, 12])
    .runOnJS(true)
    .onEnd((e) => {
      handleSwipe(e.translationX, e.velocityX);
    });

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.container}>{children}</View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
