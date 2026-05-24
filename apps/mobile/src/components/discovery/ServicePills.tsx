import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const DEFAULT_SERVICES = [
  'Saç Kesimi',
  'Manikür',
  'Masaj',
  'Sakal Tıraşı',
  'Cilt Bakımı',
  'Kaş & Kirpik',
  'Saç Boyama',
  'Pedikür',
];

interface ServicePillsProps {
  selected?: string;
  onSelect: (service: string) => void;
  services?: string[];
}

export function ServicePills({
  selected,
  onSelect,
  services = DEFAULT_SERVICES,
}: ServicePillsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
    >
      {services.map((label) => {
        const active = selected === label;
        return (
          <TouchableOpacity
            key={label}
            onPress={() => onSelect(label)}
            style={[styles.pill, active && styles.pillActive]}
            activeOpacity={0.8}
          >
            <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  pill: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    marginRight: spacing[2],
  },
  pillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pillText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    fontWeight: fontWeight.medium,
  },
  pillTextActive: {
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },
});
