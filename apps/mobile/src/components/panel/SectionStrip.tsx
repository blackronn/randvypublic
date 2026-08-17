/**
 * SectionStrip
 * ------------
 * Ekranin ustunde her zaman duran bolum seridi:
 *
 *   [Tumu] [• Erkek Bolumu · 12] [• Kadin Bolumu · 8] [• Genel · 3] [+]
 *
 * Ayirt edicilik RENKLE saglanir: her chip'in basindaki nokta bolumun rengidir.
 * Emoji ikon yok — kullanici bolum eklerken emoji secmeye zorlanmiyor.
 *
 * Bolum bir ALAN degil, bir BAGLAM: kullanici bir chip'e dokunup "o bolumun
 * icine girer" ve orada calisir. Hizmet eklerken bolum SECILMEZ, zaten
 * icindedir.
 *
 * Serit ayni zamanda surukle-birak hedefidir. Her chip kendi PENCERE
 * dikdortgenini SectionDragState.zones'a yazar; oradaki hit-test parmagin
 * altindaki chip'i bulur. Chip layout'u yatay ScrollView'in icerigine gore
 * geldigi icin pencere konumu = serit ofseti + chip ofseti - kaydirma.
 */
import { useCallback, useMemo, useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutRectangle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { DropZoneRect, SectionDragState } from './SectionDrag';

/** "Tumu" chip'i: bolum degil, filtre kapatma. Birakma hedefi degildir. */
export const ALL_SECTION_KEY = '__all__';
/** Bolumu olmayan hizmetlerin toplandigi chip. Birakma hedefi = sectionId null. */
export const GENERAL_SECTION_KEY = '__general__';

export interface SectionChip {
  key: string;
  label: string;
  color?: string | null;
  count: number;
  /** Uzerine hizmet birakilabilir mi ("Tumu" haric hepsi). */
  droppable: boolean;
  /** Musteriye kapali bolum — seritte soluk gorunur. */
  hidden?: boolean;
}

interface SectionStripProps {
  chips: SectionChip[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** "+" chip'i — hazir bolum katalogunu acar. */
  onAdd?: () => void;
  drag: SectionDragState;
  /**
   * Coklu secimde chip'ler filtre degil TASIMA hedefi gibi davranir; serit
   * bunu yalnizca gorsel olarak belli eder, karari cagiran verir.
   */
  moveMode?: boolean;
}

export function SectionStrip({
  chips,
  activeKey,
  onSelect,
  onAdd,
  drag,
  moveMode = false,
}: SectionStripProps) {
  const wrapRef = useRef<View>(null);
  const layouts = useRef<Record<string, LayoutRectangle>>({});
  const origin = useRef({ x: 0, y: 0 });
  const scrollX = useRef(0);

  const droppableKeys = useMemo(
    () => chips.filter((c) => c.droppable).map((c) => c.key),
    [chips],
  );

  /** Chip pencere dikdortgenlerini yeniden hesaplar (layout / kaydirma degisince). */
  const syncZones = useCallback(() => {
    const next: Record<string, DropZoneRect> = {};
    droppableKeys.forEach((key) => {
      const layout = layouts.current[key];
      if (!layout) return;
      next[key] = {
        x: origin.current.x + layout.x - scrollX.current,
        y: origin.current.y + layout.y,
        width: layout.width,
        height: layout.height,
      };
    });
    drag.zones.value = next;
  }, [droppableKeys, drag.zones]);

  const measureWrap = useCallback(() => {
    wrapRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
      syncZones();
    });
  }, [syncZones]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollX.current = event.nativeEvent.contentOffset.x;
      syncZones();
    },
    [syncZones],
  );

  return (
    <View ref={wrapRef} style={styles.wrap} onLayout={measureWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onContentSizeChange={measureWrap}
      >
        {chips.map((chip) => (
          <StripChip
            key={chip.key}
            chip={chip}
            active={chip.key === activeKey}
            moveMode={moveMode}
            drag={drag}
            onPress={() => onSelect(chip.key)}
            onLayout={(layout) => {
              layouts.current[chip.key] = layout;
              syncZones();
            }}
          />
        ))}
        {!!onAdd && (
          <TouchableOpacity style={styles.addChip} onPress={onAdd} hitSlop={6}>
            <Feather name="plus" size={16} color={colors.primary} />
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

interface StripChipProps {
  chip: SectionChip;
  active: boolean;
  moveMode: boolean;
  drag: SectionDragState;
  onPress: () => void;
  onLayout: (layout: LayoutRectangle) => void;
}

function StripChip({ chip, active, moveMode, drag, onPress, onLayout }: StripChipProps) {
  const { hover } = drag;

  // Vurgu UI ipliginde: parmagin altindaki chip aninda buyur ve renklenir.
  const hoverStyle = useAnimatedStyle(() => {
    const isHovered = chip.droppable && hover.value === chip.key;
    return {
      transform: [{ scale: withTiming(isHovered ? 1.06 : 1, { duration: 110 }) }],
      borderColor: isHovered ? colors.primary : 'transparent',
      backgroundColor: isHovered ? colors.primaryLight : 'transparent',
    };
  });

  const tint = chip.color ?? colors.primary;

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      onLayout={(event) => onLayout(event.nativeEvent.layout)}
    >
      <Animated.View style={[styles.chipHalo, hoverStyle]}>
        <View
          style={[
            styles.chip,
            active && styles.chipActive,
            active && { borderColor: tint },
            chip.hidden && styles.chipHidden,
          ]}
        >
          {chip.key !== ALL_SECTION_KEY && (
            <View style={[styles.dot, { backgroundColor: chip.color ?? colors.outline }]} />
          )}
          <Text
            style={[styles.chipText, active && styles.chipTextActive]}
            numberOfLines={1}
          >
            {chip.label}
          </Text>
          <Text style={[styles.chipCount, active && styles.chipCountActive]}>{chip.count}</Text>
          {moveMode && chip.droppable && (
            <Feather name="corner-down-right" size={12} color={colors.primary} />
          )}
        </View>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    alignItems: 'center',
    gap: spacing[2],
  },
  // Vurgu cercevesi chip'in disinda durur; olcek animasyonu yaziyi bulaniklastirmasin.
  chipHalo: {
    borderRadius: radius.full,
    borderWidth: 2,
    padding: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    maxWidth: 220,
  },
  chipActive: { backgroundColor: colors.primaryLight, borderWidth: 1.5 },
  chipHidden: { opacity: 0.55 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontSize: fontSize.sm, color: colors.textSecondary, flexShrink: 1 },
  chipTextActive: { color: colors.textPrimary, fontWeight: fontWeight.semibold },
  chipCount: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginLeft: 2,
  },
  chipCountActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  addChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
