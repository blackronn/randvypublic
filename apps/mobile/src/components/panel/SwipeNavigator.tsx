/**
 * SwipeNavigator
 * ---------------
 * Yatay swipe ile business-panel tab'ları arasında geçiş.
 * Bugün → Takvim → Müşteriler → Menü sırası.
 *
 * Kullanım:
 *   <SwipeNavigator current="index">
 *     <BugunScreen />
 *   </SwipeNavigator>
 */
import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import {
  GestureDetector,
  Gesture,
} from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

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

  const goTo = useCallback(
    (tab: PanelTab) => {
      const target = ROUTE_MAP[tab];
      if (target) {
        // replace yerine navigate kullan ki tab state korunsun
        router.navigate(target as any);
      }
    },
    [router],
  );

  // Pan jesti — sadece yatay (dikey scroll bozulmasın)
  const pan = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-12, 12])
    .onEnd((e) => {
      'worklet';
      // Hızlı/yeterince çekildi mi?
      const dx = e.translationX;
      const vx = e.velocityX;
      if (Math.abs(dx) < threshold && Math.abs(vx) < 500) return;

      if (dx > 0 && idx > 0) {
        // Sağa kaydır → önceki tab
        runOnJS(goTo)(TAB_ORDER[idx - 1]);
      } else if (dx < 0 && idx < TAB_ORDER.length - 1) {
        // Sola kaydır → sonraki tab
        runOnJS(goTo)(TAB_ORDER[idx + 1]);
      }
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
