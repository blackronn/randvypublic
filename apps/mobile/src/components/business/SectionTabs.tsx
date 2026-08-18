/**
 * SectionTabs — musteri tarafindaki bolum seridi.
 *
 *   [Tümü 21] [• Erkek Bölümü 12] [• Kadın Bölümü 9]
 *
 * Panel seridinin (SectionStrip) sade akrabasi: surukle-birak hedefi yok,
 * gizli bolum yok, "+" yok. Ayirt edicilik yine RENKLE saglanir — bolumun
 * kendi rengi chip'in basindaki nokta olur, emoji ikon kullanilmaz.
 *
 * Serit yalnizca `buildSectionTabs` dolu bir dizi dondurdugunde cizilir; tek
 * kovali listelerde hic gorunmez.
 */
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { ALL_SECTIONS_KEY, type SectionTab } from '@/lib/service-sections';

interface SectionTabsProps {
  tabs: SectionTab[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Serit ile altindaki icerik arasindaki bosluk. */
  style?: object;
}

export function SectionTabs({ tabs, activeKey, onSelect, style }: SectionTabsProps) {
  if (tabs.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={[styles.wrap, style]}
      keyboardShouldPersistTaps="handled"
    >
      {tabs.map((tab) => {
        const active = tab.key === activeKey;
        const tint = tab.color ?? colors.primary;
        return (
          <TouchableOpacity
            key={tab.key}
            activeOpacity={0.75}
            onPress={() => onSelect(tab.key)}
            style={[styles.chip, active && styles.chipActive, active && { borderColor: tint }]}
          >
            {tab.key !== ALL_SECTIONS_KEY && (
              <View style={[styles.dot, { backgroundColor: tab.color ?? colors.outline }]} />
            )}
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
              {tab.label}
            </Text>
            <Text style={[styles.count, active && styles.countActive]}>{tab.count}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Yatay ScrollView dikey listenin icinde: yuksekligi icerik belirlesin diye
  // flexGrow kapali, aksi halde kalan alani kapliyor.
  wrap: { flexGrow: 0, marginBottom: spacing[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingRight: spacing[2] },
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
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: fontSize.sm, color: colors.textSecondary, flexShrink: 1 },
  labelActive: { color: colors.textPrimary, fontWeight: fontWeight.semibold },
  count: { fontSize: fontSize.xs, color: colors.textTertiary, marginLeft: 2 },
  countActive: { color: colors.primary, fontWeight: fontWeight.semibold },
});
