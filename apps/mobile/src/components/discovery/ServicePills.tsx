import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export interface ServiceItem {
  label: string;
  icon: keyof typeof Feather.glyphMap;
}

export const DEFAULT_SERVICES: ServiceItem[] = [
  { label: 'Saç Kesimi',   icon: 'scissors' },
  { label: 'Manikür',      icon: 'droplet'  },
  { label: 'Masaj',        icon: 'activity' },
  { label: 'Sakal Tıraşı', icon: 'feather'  },
  { label: 'Cilt Bakımı',  icon: 'sun'      },
  { label: 'Kaş & Kirpik', icon: 'eye'      },
  { label: 'Saç Boyama',   icon: 'edit-2'   },
  { label: 'Pedikür',      icon: 'anchor'   },
];

interface ServicePillsProps {
  selectedLabel?: string;
  onSelect: (label: string) => void;
  onClear?: () => void;
  services?: ServiceItem[];
}

export function ServicePills({
  selectedLabel,
  onSelect,
  onClear,
  services = DEFAULT_SERVICES,
}: ServicePillsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
      style={styles.scrollWrap}
    >
      <TouchableOpacity
        onPress={onClear}
        disabled={!onClear}
        style={[styles.pill, !selectedLabel && styles.pillActive]}
        activeOpacity={0.8}
      >
        <Text style={[styles.pillText, !selectedLabel && styles.pillTextActive]}>Tümü</Text>
      </TouchableOpacity>
      {services.map((item) => {
        const active = selectedLabel === item.label;
        return (
          <TouchableOpacity
            key={item.label}
            onPress={() => onSelect(item.label)}
            style={[styles.pill, active && styles.pillActive]}
            activeOpacity={0.8}
          >
            <View style={styles.pillInner}>
              <Feather
                name={item.icon}
                size={13}
                color={active ? colors.white : colors.textSecondary}
              />
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {item.label}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // flexGrow:0 → ScrollView yüksekliği içeriğiyle sınırlı kalır, asla şişmez
  scrollWrap: {
    flexGrow: 0,
    flexShrink: 0,
  },
  scroll: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    gap: spacing[2],
  },
  pill: {
    paddingHorizontal: spacing[3],
    height: 36,
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    marginRight: spacing[2],
  },
  pillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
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
