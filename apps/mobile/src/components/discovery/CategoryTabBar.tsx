import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, fontSize, fontWeight, spacing } from '@/constants/theme';
import { useMemo } from 'react';

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface CategoryTabBarProps {
  categories: Category[];
  selectedSlug: string;
  onSelect: (slug: string) => void;
  scrollY?: Animated.Value;
}

export function CategoryTabBar({ categories, selectedSlug, onSelect, scrollY }: CategoryTabBarProps) {
  const tabs = [{ id: 'all', name: 'Tümü', slug: '' }, ...categories];

  // Animasyon interpolation değerleri
  const categoryOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [60, 120],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const categoryHeight = useMemo(() => {
    if (!scrollY) return undefined;
    return scrollY.interpolate({
      inputRange: [60, 120],
      outputRange: [50, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  return (
    <Animated.View
      style={[
        styles.wrap,
        scrollY && {
          opacity: categoryOpacity,
          height: categoryHeight,
          overflow: 'hidden',
        }
      ]}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {tabs.map((tab) => {
          const active = selectedSlug === tab.slug;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => onSelect(tab.slug)}
              style={styles.tab}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.name}</Text>
              {active ? <View style={styles.indicator} /> : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.heroDark,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    minHeight: 50,  // Minimum yükseklik ekle
  },
  scroll: {
    paddingHorizontal: spacing[4],
    gap: spacing[5],
  },
  tab: {
    paddingVertical: spacing[3],
    alignItems: 'center',
  },
  tabText: {
    fontSize: fontSize.sm,
    color: 'rgba(255,255,255,0.6)',  // Daha görünür yap
    fontWeight: fontWeight.medium,
  },
  tabTextActive: {
    color: '#FFFFFF',  // Beyaz yap
    fontWeight: fontWeight.semibold,
  },
  indicator: {
    marginTop: spacing[2],
    height: 3,  // Daha kalın yap
    width: '100%',
    backgroundColor: '#FFFFFF',  // Beyaz yap
    borderRadius: 1,
  },
});
