/**
 * SectionDrag
 * -----------
 * Hizmet satirini kendi kabindan cikarip ekranin ustundeki bolum seridine
 * birakma altyapisi.
 *
 * Neden DraggableList degil: o bilesen KATEGORI ICINDE siralama icin yazildi.
 * Sabit satir yuksekligi ve sol tutamakla calisir, satir hicbir zaman kendi
 * listesinin disina cikmaz. Buradaki is farkli — satir serbest surukleniyor ve
 * birakma hedefi baska bir bilesende (serit) duruyor. Iki mekanizma bilerek
 * ayri tutuldu ki mevcut siralama davranisi hic degismesin.
 *
 * Calisma mantigi:
 *  - Satira BASILI TUT (LongPress) surukleme kipini acar. Basili tutma sarti
 *    listenin normal kaydirmasini bozmamak icin var.
 *  - Ayni anda calisan Pan manuel aktivasyonludur: yalnizca kip acikken
 *    devreye girer, aksi halde dokunus listeye kalir.
 *  - Serit chipleri kendi PENCERE dikdortgenlerini `zones`a yazar. Her karede
 *    parmagin altindaki chip bulunup `hover`a konur; chip kendini vurgular.
 *  - Parmak birakilinca hedef chip'in anahtariyla onDrop cagrilir.
 *
 * Yeni bagimlilik yok: react-native-gesture-handler + react-native-reanimated
 * projede zaten kurulu.
 */
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

/** Serit ince oldugu icin dikeyde bu kadar tasma da hedef sayilir. */
const DROP_SLOP = 14;

/** Hayalet parmagin solunda ve ustunde durur; parmak icerigi kapatmasin. */
const GHOST_GRAB_X = 40;
const GHOST_GRAB_Y = 52;

/** Birakma hedefinin pencere koordinatlarindaki dikdortgeni. */
export interface DropZoneRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Suruklenen satirin hayaletinde gosterilecek ozet. */
export interface DragPayload {
  id: string;
  title: string;
  subtitle?: string;
}

export interface SectionDragState {
  /** Chip anahtari -> pencere dikdortgeni. Seridi cizen bilesen doldurur. */
  zones: SharedValue<Record<string, DropZoneRect>>;
  /** Parmagin altindaki chip anahtari; hedef yoksa null. */
  hover: SharedValue<string | null>;
  pointerX: SharedValue<number>;
  pointerY: SharedValue<number>;
  /** Hayaletin konumlandigi kokun pencere ofseti. */
  originX: SharedValue<number>;
  originY: SharedValue<number>;
  /** Suruklenen hizmet; null = surukleme yok. Liste kaydirmasi buna bakar. */
  payload: DragPayload | null;
  setPayload: (next: DragPayload | null) => void;
  /** Kok gorunumun pencere ofsetini kaydeder. */
  setOrigin: (x: number, y: number) => void;
}

/**
 * Surukleme durumu tek bir ekranda yasar; context yerine acik prop gecisi
 * tercih edildi — durumu tutan ekran ayni zamanda listeyi de yonetiyor.
 */
export function useSectionDragState(): SectionDragState {
  const zones = useSharedValue<Record<string, DropZoneRect>>({});
  const hover = useSharedValue<string | null>(null);
  const pointerX = useSharedValue(0);
  const pointerY = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const [payload, setPayload] = useState<DragPayload | null>(null);

  const setOrigin = useCallback(
    (x: number, y: number) => {
      originX.value = x;
      originY.value = y;
    },
    [originX, originY],
  );

  return { zones, hover, pointerX, pointerY, originX, originY, payload, setPayload, setOrigin };
}

/** Parmak noktasini iceren chip'i bulur. Dikeyde biraz tolerans birakilir. */
function hitTest(zones: Record<string, DropZoneRect>, x: number, y: number): string | null {
  'worklet';
  const keys = Object.keys(zones);
  for (let i = 0; i < keys.length; i += 1) {
    const zone = zones[keys[i]];
    if (!zone) continue;
    if (
      x >= zone.x &&
      x <= zone.x + zone.width &&
      y >= zone.y - DROP_SLOP &&
      y <= zone.y + zone.height + DROP_SLOP
    ) {
      return keys[i];
    }
  }
  return null;
}

interface DraggableServiceRowProps {
  drag: SectionDragState;
  payload: DragPayload;
  /** Kapaliyken satir hic gesture almaz (sahip degil, secim/siralama kipi vb.). */
  enabled: boolean;
  /** Hedef chip anahtariyla cagrilir. Ayni bolume birakma cagiran tarafta elenir. */
  onDrop: (serviceId: string, zoneKey: string) => void;
  children: ReactNode;
}

export function DraggableServiceRow({
  drag,
  payload,
  enabled,
  onDrop,
  children,
}: DraggableServiceRowProps) {
  const { zones, hover, pointerX, pointerY, setPayload } = drag;
  // Kip acik mi — LongPress acar, Pan buna bakip aktive olur.
  const armed = useSharedValue(false);
  // Pan gercekten aktive oldu mu. LongPress parmak kayinca iptal olabiliyor;
  // temizligi ona birakirsak surukleme ortasinda kip kapanirdi.
  const panActive = useSharedValue(false);
  const lift = useSharedValue(0);

  const begin = useCallback(() => setPayload(payload), [setPayload, payload]);
  const clear = useCallback(() => setPayload(null), [setPayload]);

  const longPress = Gesture.LongPress()
    .enabled(enabled)
    .minDuration(240)
    .maxDistance(16)
    .shouldCancelWhenOutside(false)
    .onStart((event) => {
      armed.value = true;
      panActive.value = false;
      pointerX.value = event.absoluteX;
      pointerY.value = event.absoluteY;
      hover.value = hitTest(zones.value, event.absoluteX, event.absoluteY);
      lift.value = withTiming(1, { duration: 120 });
      runOnJS(begin)();
    })
    .onFinalize((_event, success) => {
      // success=false => LongPress IPTAL oldu, bitmedi. Basili tutma
      // tamamlandiktan sonraki ilk hareket maxDistance'i asinca burasi
      // calisiyor; kipi kapatirsak Pan bir daha aktive olamaz ve surukleme
      // sessizce olurdu (hayalet kaybolur, istek atilmaz, hata gorunmez).
      // Kip acik birakilir, devir Pan'a gecer; temizligi pan.onFinalize
      // yapar (parmak kalkinca armed hâlâ acikken o da calisir).
      if (!success) return;
      // Basili tutulup hic kimildamadan birakildi: Pan hic aktive olmadi,
      // kipi burada kapatmazsak hayalet ekranda asili kalirdi.
      if (!armed.value || panActive.value) return;
      armed.value = false;
      hover.value = null;
      lift.value = withTiming(0, { duration: 120 });
      runOnJS(clear)();
    });

  // Pan'in kendini FAIL edecegi kaydirma esigi. LongPress.maxDistance(16) ile
  // ayni: parmak bu mesafeyi asarsa basili tutma zaten iptal oluyor, yani
  // surukleme kipi hicbir zaman acilamayacak bir dokunusu rehin tutmayalim.
  const touchStart = useSharedValue({ x: 0, y: 0 });

  const pan = Gesture.Pan()
    .enabled(enabled)
    // Manuel aktivasyon: kip acilmadan pan aktive olmaz.
    .manualActivation(true)
    .onTouchesDown((event) => {
      const touch = event.allTouches[0];
      if (touch) touchStart.value = { x: touch.absoluteX, y: touch.absoluteY };
    })
    .onTouchesMove((event, stateManager) => {
      if (armed.value) {
        stateManager.activate();
        return;
      }
      // Kip acilmadan belirgin hareket = bu bir KAYDIRMA. Pan'i acikca FAIL
      // etmezsek Android'de dokunus BEGAN durumunda rehin kaliyor ve saran
      // SectionList kaydirmayi hic devralamiyor: liste hizmet kartlarindan
      // kaydirilamiyor, yalnizca jestsiz alanlardan (bolum/kategori basligi)
      // kaydirilabiliyordu. iOS'ta zararsiz; kaydirmayi native taraf zaten
      // devraliyor.
      const touch = event.allTouches[0];
      if (!touch) return;
      const dx = touch.absoluteX - touchStart.value.x;
      const dy = touch.absoluteY - touchStart.value.y;
      if (dx * dx + dy * dy > 16 * 16) stateManager.fail();
    })
    .onStart(() => {
      panActive.value = true;
    })
    .onUpdate((event) => {
      if (!armed.value) return;
      pointerX.value = event.absoluteX;
      pointerY.value = event.absoluteY;
      hover.value = hitTest(zones.value, event.absoluteX, event.absoluteY);
    })
    .onEnd(() => {
      if (!armed.value) return;
      const target = hover.value;
      if (target) runOnJS(onDrop)(payload.id, target);
    })
    .onFinalize(() => {
      if (!armed.value) return;
      armed.value = false;
      panActive.value = false;
      hover.value = null;
      lift.value = withTiming(0, { duration: 120 });
      runOnJS(clear)();
    });

  const gesture = Gesture.Simultaneous(longPress, pan);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - lift.value * 0.65,
    transform: [{ scale: 1 - lift.value * 0.02 }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={animatedStyle}>{children}</Animated.View>
    </GestureDetector>
  );
}

/**
 * Parmagi izleyen hayalet satir. Kok gorunumun icinde mutlak konumlanir;
 * dokunuslari yutmasin diye pointerEvents kapali.
 */
export function SectionDragGhost({ drag }: { drag: SectionDragState }) {
  const { payload, pointerX, pointerY, originX, originY } = drag;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pointerX.value - originX.value - GHOST_GRAB_X },
      { translateY: pointerY.value - originY.value - GHOST_GRAB_Y },
    ],
  }));

  if (!payload) return null;

  return (
    <Animated.View pointerEvents="none" style={[styles.ghost, animatedStyle]}>
      <Feather name="move" size={16} color={colors.primary} />
      <View style={styles.ghostText}>
        <Text style={styles.ghostTitle} numberOfLines={1}>
          {payload.title}
        </Text>
        {!!payload.subtitle && (
          <Text style={styles.ghostSubtitle} numberOfLines={1}>
            {payload.subtitle}
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ghost: {
    position: 'absolute',
    left: 0,
    top: 0,
    maxWidth: 260,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceBright,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 10,
    zIndex: 999,
  },
  ghostText: { flexShrink: 1 },
  ghostTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  ghostSubtitle: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 1 },
});
