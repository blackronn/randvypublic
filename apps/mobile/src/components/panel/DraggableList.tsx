/**
 * DraggableList
 * -------------
 * Sabit satir yuksekligi ile calisan, surukle-birak siralama listesi.
 *
 * Neden hazir kutuphane degil: react-native-draggable-flatlist Reanimated 2'nin
 * useAnimatedGestureHandler API'sine bagli; projede Reanimated 4 var ve o API
 * kaldirildi. Bu yuzden Gesture API + shared value ile minimal bir uygulama.
 *
 * Calisma mantigi: surukleme yalnizca soldaki tutamaktan baslar (icerige
 * dokunmak listeyi kaydirmaya devam eder). Suruklenen satir parmagi takip
 * eder, aradaki satirlar bir satir boyu asagi/yukari kayarak yer acar.
 * Parmak birakildiginda hedef indeks hesaplanip liste yeniden siralanir.
 */
import { useCallback, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';
import { colors, radius, spacing } from '@/constants/theme';

/** Satirlar arasindaki dikey bosluk; rowHeight'in icinden dusulur. */
const ROW_GAP = 8;

export interface DraggableItem {
  id: string;
}

interface DraggableListProps<T extends DraggableItem> {
  data: T[];
  /** Her satirin sabit yuksekligi — indeks hesabi buna dayanir. */
  rowHeight: number;
  renderItem: (item: T) => ReactNode;
  /** Yeni sira ile cagrilir; kaydetme sorumlulugu cagirana aittir. */
  onReorder: (next: T[]) => void;
  /**
   * Listeyi saran kaydirilabilir alanin ref'i. Verilirse surukleme sirasinda
   * o alanin kaydirmasi bloklanir — aksi halde parmak hem satiri suruklerken
   * hem listeyi kaydirir.
   */
  scrollRef?: RefObject<unknown>;
}

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

export function DraggableList<T extends DraggableItem>({
  data,
  rowHeight,
  renderItem,
  onReorder,
  scrollRef,
}: DraggableListProps<T>) {
  // -1 => surukleme yok. Worklet'ten okunur, bu yuzden shared value.
  const activeIndex = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const commit = useCallback(
    (from: number, to: number) => {
      if (from === to) return;
      const next = [...data];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      onReorder(next);
    },
    [data, onReorder],
  );

  return (
    <View style={{ height: data.length * rowHeight }}>
      {data.map((item, index) => (
        <DraggableRow
          key={item.id}
          index={index}
          count={data.length}
          rowHeight={rowHeight}
          activeIndex={activeIndex}
          dragY={dragY}
          dragging={draggingId === item.id}
          scrollRef={scrollRef}
          onDragStart={() => setDraggingId(item.id)}
          onDragEnd={(from, to) => {
            setDraggingId(null);
            commit(from, to);
          }}
        >
          {renderItem(item)}
        </DraggableRow>
      ))}
    </View>
  );
}

interface DraggableRowProps {
  index: number;
  count: number;
  rowHeight: number;
  activeIndex: SharedValue<number>;
  dragY: SharedValue<number>;
  dragging: boolean;
  scrollRef?: RefObject<unknown>;
  onDragStart: () => void;
  onDragEnd: (from: number, to: number) => void;
  children: ReactNode;
}

function DraggableRow({
  index,
  count,
  rowHeight,
  activeIndex,
  dragY,
  dragging,
  scrollRef,
  onDragStart,
  onDragEnd,
  children,
}: DraggableRowProps) {
  // Birakildiktan sonra satir hedef yuvasina otururken true kalir. onFinalize'in
  // bu animasyonu yarida kesip satiri eski yerine atmasini engeller.
  const settling = useSharedValue(false);

  let pan = Gesture.Pan()
    .onBegin(() => {
      activeIndex.value = index;
      dragY.value = 0;
      settling.value = false;
      runOnJS(onDragStart)();
    })
    .onUpdate((event) => {
      dragY.value = event.translationY;
    })
    .onEnd(() => {
      const target = clamp(index + Math.round(dragY.value / rowHeight), 0, count - 1);
      settling.value = true;

      // Satiri once hedef yuvaya oturt, ancak animasyon bitince activeIndex'i
      // birak. Aksi halde satir eski yerine geri ucar, ardindan JS tarafindaki
      // yeni siralama gelince bir kez daha ziplardi.
      dragY.value = withTiming(
        (target - index) * rowHeight,
        { duration: 140 },
        (finished) => {
          'worklet';
          if (!finished) return;
          runOnJS(onDragEnd)(index, target);
          activeIndex.value = -1;
          dragY.value = 0;
          settling.value = false;
        },
      );
    })
    .onFinalize(() => {
      // Gesture iptal edilirse (ornegin parmak ekran disina cikarsa) durumu sifirla.
      // Oturma animasyonu suruyorsa dokunma.
      if (!settling.value && activeIndex.value === index) {
        activeIndex.value = -1;
        dragY.value = 0;
      }
    });

  // Tutamaktan surukleme basladiginda saran ScrollView kaydirmayi birakir.
  if (scrollRef) {
    pan = pan.blocksExternalGesture(scrollRef as never);
  }

  const animatedStyle = useAnimatedStyle(() => {
    const from = activeIndex.value;

    if (from === index) {
      return { transform: [{ translateY: dragY.value }], zIndex: 20 };
    }
    if (from < 0) {
      // Surukleme bitti: veri artik yeni sirada, satirlar dogru yuvada duruyor.
      // Burada animasyon yapmak komsu satirlarin geri kayip tekrar oturmasina
      // yol aciyordu; ofseti animasyonsuz sifirla.
      return { transform: [{ translateY: 0 }], zIndex: 0 };
    }

    const to = clamp(from + Math.round(dragY.value / rowHeight), 0, count - 1);
    let shift = 0;
    if (from < index && index <= to) shift = -rowHeight;
    else if (to <= index && index < from) shift = rowHeight;

    return {
      transform: [{ translateY: withTiming(shift, { duration: 160 }) }],
      zIndex: 0,
    };
  });

  return (
    <Animated.View
      style={[
        styles.row,
        // Satirlar mutlak konumlu oldugu icin bosluk margin ile degil,
        // yukseklikten dusulerek verilir.
        { top: index * rowHeight, height: rowHeight - ROW_GAP },
        animatedStyle,
        dragging && styles.rowDragging,
      ]}
    >
      <GestureDetector gesture={pan}>
        <View style={styles.handle} hitSlop={8}>
          <Feather name="menu" size={18} color={colors.textTertiary} />
        </View>
      </GestureDetector>
      <View style={styles.content}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceBright,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingRight: spacing[3],
  },
  rowDragging: {
    borderColor: colors.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 8,
  },
  handle: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flex: 1 },
});
