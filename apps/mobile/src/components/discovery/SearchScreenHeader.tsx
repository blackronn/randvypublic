import { Animated, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useMemo } from 'react';

interface SearchScreenHeaderProps {
  searchText: string;
  onSearchChange: (text: string) => void;
  city: string;
  onCityChange: (city: string) => void;
  onFilterPress: () => void;
  onWhenPress: () => void;
  filtersActive: boolean;
  whenActive?: boolean;
  scrollY?: Animated.Value;
}

export function SearchScreenHeader({
  searchText,
  onSearchChange,
  city,
  onCityChange,
  onFilterPress,
  onWhenPress,
  filtersActive,
  whenActive = false,
  scrollY,
}: SearchScreenHeaderProps) {
  const insets = useSafeAreaInsets();

  // Animasyon interpolation değerleri
  const titleOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [0, 60],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const titleHeight = useMemo(() => {
    if (!scrollY) return undefined;
    return scrollY.interpolate({
      inputRange: [0, 60],
      outputRange: [80, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const filterRowOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [40, 100],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const filterRowHeight = useMemo(() => {
    if (!scrollY) return undefined;
    return scrollY.interpolate({
      inputRange: [40, 100],
      outputRange: [44, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const searchMarginBottom = useMemo(() => {
    if (!scrollY) return spacing[3];
    return scrollY.interpolate({
      inputRange: [0, 100],
      outputRange: [spacing[3], 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  return (
    <Animated.View style={[styles.wrap, { paddingTop: insets.top + spacing[2] }]}>
      {/* Başlık Bölümü - Kaybolacak */}
      <Animated.View
        style={[
          styles.titleSection,
          scrollY && {
            opacity: titleOpacity,
            height: titleHeight,
            overflow: 'hidden',
          }
        ]}
      >
        <Text style={styles.title}>Güzelliğini keşfet</Text>
        <Text style={styles.subtitle}>
          Yakınındaki kuaför ve güzellik profesyonellerini bul, randevunu al
        </Text>
      </Animated.View>

      {/* Arama Input - Sabit kalacak */}
      <Animated.View style={[styles.searchRow, scrollY && { marginBottom: searchMarginBottom }]}>
        <View style={styles.searchInputWrap}>
          <Feather name="search" size={18} color={colors.textSecondary} />
          <TextInput
            placeholder="Hizmet veya işletme ara"
            placeholderTextColor={colors.textTertiary}
            style={styles.searchInput}
            value={searchText}
            onChangeText={onSearchChange}
            returnKeyType="search"
          />
          {searchText.length > 0 ? (
            <TouchableOpacity onPress={() => onSearchChange('')} hitSlop={8}>
              <Feather name="x" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </Animated.View>

      {/* Filtre Satırı - Kaybolacak */}
      <Animated.View
        style={[
          styles.filterRow,
          scrollY && {
            opacity: filterRowOpacity,
            height: filterRowHeight,
            overflow: 'hidden',
          }
        ]}
      >
        <View style={[styles.smallInputWrap, styles.flexInput]}>
          <Feather name="map-pin" size={16} color={colors.textSecondary} />
          <TextInput
            placeholder="Şehir veya ilçe"
            placeholderTextColor={colors.textTertiary}
            style={styles.smallInput}
            value={city}
            onChangeText={onCityChange}
          />
          {city.length > 0 ? (
            <TouchableOpacity onPress={() => onCityChange('')} hitSlop={8}>
              <Feather name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={[styles.whenBtn, whenActive && styles.whenBtnActive]}
          onPress={onWhenPress}
          activeOpacity={0.8}
        >
          <Feather name="clock" size={16} color={whenActive ? colors.white : colors.textSecondary} />
          <Text style={[styles.whenText, whenActive && styles.whenTextActive]}>Ne zaman?</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.filterIconBtn} onPress={onFilterPress} activeOpacity={0.8}>
          <Feather
            name="sliders"
            size={20}
            color={filtersActive ? colors.accent : colors.textOnDark}
          />
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.heroDark,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
  },
  titleSection: {
    marginBottom: spacing[3],
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textOnDark,
    marginBottom: spacing[1],
  },
  subtitle: {
    fontSize: fontSize.sm,
    color: colors.textOnDarkMuted,
    lineHeight: 20,
  },
  searchRow: {
    marginBottom: spacing[3],
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[4],
    height: 52,
    gap: spacing[2],
  },
  searchInput: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.textPrimary,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  flexInput: {
    flex: 1,
  },
  smallInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    height: 44,
    gap: spacing[2],
  },
  smallInput: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
  },
  whenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    height: 44,
    gap: spacing[2],
  },
  whenBtnActive: {
    backgroundColor: colors.primary,
  },
  whenText: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
  },
  whenTextActive: {
    color: colors.white,
    fontWeight: fontWeight.medium,
  },
  filterIconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
