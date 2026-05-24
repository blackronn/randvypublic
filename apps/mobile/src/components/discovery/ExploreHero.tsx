import {
  Animated,
  ImageBackground,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useMemo } from 'react';

interface CategoryChip {
  id: string;
  name: string;
  slug: string;
}

interface ExploreHeroProps {
  locationLabel: string;
  locationHint?: string | null;
  showLocationButton?: boolean;
  onEnableLocation?: () => void;
  categories: CategoryChip[];
  selectedCategorySlug: string;
  onCategoryPress: (slug: string) => void;
  onProfilePress: () => void;
  userName?: string;
  scrollY?: Animated.Value;
}

export function ExploreHero({
  locationLabel,
  categories,
  selectedCategorySlug,
  onCategoryPress,
  onProfilePress,
  userName,
  locationHint,
  showLocationButton,
  onEnableLocation,
  scrollY,
}: ExploreHeroProps) {
  const insets = useSafeAreaInsets();
  const allCategories: CategoryChip[] = [
    { id: 'all', name: 'Tümü', slug: 'all' },
    ...categories,
  ];

  // Animasyon interpolation değerleri
  const headerOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [0, 80],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const headerTranslateY = useMemo(() => {
    if (!scrollY) return 0;
    return scrollY.interpolate({
      inputRange: [0, 250],
      outputRange: [0, -250],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const categoryOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [80, 150],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const categoryHeight = useMemo(() => {
    if (!scrollY) return undefined;
    return scrollY.interpolate({
      inputRange: [80, 150],
      outputRange: [60, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  return (
    <Animated.View style={[styles.wrap, scrollY && { transform: [{ translateY: headerTranslateY }] }]}>
      <ImageBackground
        source={require('@/assets/images/placeholder-cover.png')}
        style={styles.bg}
        imageStyle={styles.bgImage}
      >
        <LinearGradient
          colors={['rgba(26,26,46,0.55)', 'rgba(26,26,46,0.92)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.inner, { paddingTop: insets.top + spacing[3] }]}>
          {/* Top Row - Sabit */}
          <View style={styles.topRow}>
            <Text style={styles.logo}>appointly</Text>
            <TouchableOpacity onPress={onProfilePress} hitSlop={12} activeOpacity={0.8}>
              <Feather name="user" size={22} color={colors.textOnDark} />
            </TouchableOpacity>
          </View>

          {/* Başlık ve Alt Başlık - Kaybolacak */}
          <Animated.View style={scrollY && { opacity: headerOpacity }}>
            <Text style={styles.headline}>
              {userName ? `Merhaba ${userName},` : 'Güzelliğini keşfet'}
            </Text>
            <Text style={styles.subheadline}>
              Yakınındaki kuaför ve güzellik profesyonellerini bul, randevunu al
            </Text>
          </Animated.View>

          {/* Konum Bilgisi - Kaybolacak */}
          <Animated.View style={scrollY && { opacity: headerOpacity }}>
            <View style={styles.locationRow}>
              <Feather name="map-pin" size={14} color={colors.textOnDarkMuted} />
              <Text style={styles.locationText}>{locationLabel}</Text>
            </View>
            {showLocationButton && onEnableLocation ? (
              <TouchableOpacity style={styles.locationBtn} onPress={onEnableLocation} activeOpacity={0.8}>
                <Feather name="navigation" size={14} color={colors.textOnDark} />
                <Text style={styles.locationBtnText}>Konumu aç</Text>
              </TouchableOpacity>
            ) : null}
            {locationHint ? (
              <Text style={styles.locationHint} numberOfLines={2}>
                {locationHint}
              </Text>
            ) : null}
          </Animated.View>

          {/* Kategori Satırı - Kaybolacak */}
          <Animated.View
            style={[
              scrollY && {
                opacity: categoryOpacity,
                height: categoryHeight,
                overflow: 'hidden',
              }
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryRow}
            >
            {allCategories.map((cat) => {
              const active = selectedCategorySlug === cat.slug;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => onCategoryPress(cat.slug)}
                  style={styles.categoryLink}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                    {cat.name}
                  </Text>
                  {active ? <View style={styles.categoryUnderline} /> : null}
                </TouchableOpacity>
              );
            })}
            </ScrollView>
          </Animated.View>
        </View>
      </ImageBackground>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.heroDark,
  },
  bg: {
    minHeight: 340,
  },
  bgImage: {
    opacity: 0.85,
  },
  inner: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[5],
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing[5],
  },
  logo: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textOnDark,
    letterSpacing: -0.5,
  },
  headline: {
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    color: colors.textOnDark,
    lineHeight: 36,
  },
  subheadline: {
    fontSize: fontSize.md,
    color: colors.textOnDarkMuted,
    marginTop: spacing[2],
    lineHeight: 22,
    maxWidth: 320,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.full,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    marginTop: spacing[5],
    gap: spacing[3],
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.textTertiary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing[3],
    gap: spacing[1],
  },
  locationText: {
    fontSize: fontSize.sm,
    color: colors.textOnDarkMuted,
    flex: 1,
  },
  locationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing[1],
    marginTop: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.full,
  },
  locationBtnText: {
    fontSize: fontSize.sm,
    color: colors.textOnDark,
    fontWeight: fontWeight.semibold,
  },
  locationHint: {
    fontSize: fontSize.xs,
    color: colors.textOnDarkMuted,
    marginTop: spacing[2],
    lineHeight: 16,
  },
  categoryRow: {
    marginTop: spacing[4],
    gap: spacing[5],
    paddingRight: spacing[4],
  },
  categoryLink: {
    alignItems: 'center',
    paddingBottom: spacing[1],
  },
  categoryText: {
    fontSize: fontSize.sm,
    color: colors.textOnDarkMuted,
    fontWeight: fontWeight.medium,
  },
  categoryTextActive: {
    color: colors.textOnDark,
    fontWeight: fontWeight.semibold,
  },
  categoryUnderline: {
    marginTop: spacing[1],
    height: 2,
    width: '100%',
    backgroundColor: colors.textOnDark,
    borderRadius: 1,
  },
});
