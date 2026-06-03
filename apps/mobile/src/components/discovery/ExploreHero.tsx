import { useMemo } from 'react';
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

// ─── Sabitler ────────────────────────────────────────────────────────────────
/** Hero'nun tam (açık) yüksekliği */
export const HERO_FULL_HEIGHT = 340;
/** Compact header'ın safeArea-bağımsız taban yüksekliği */
const COMPACT_BASE = 62;

// ─── Tipler ──────────────────────────────────────────────────────────────────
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
  /** Compact search bar'a tıklandığında */
  onSearchPress?: () => void;
  /** Harita ikonuna tıklandığında */
  onMapPress?: () => void;
  userName?: string;
  scrollY?: Animated.Value;
}

// ─── Bileşen ─────────────────────────────────────────────────────────────────
export function ExploreHero({
  locationLabel,
  categories,
  selectedCategorySlug,
  onCategoryPress,
  onProfilePress,
  onSearchPress,
  onMapPress,
  userName,
  locationHint,
  showLocationButton,
  onEnableLocation,
  scrollY,
}: ExploreHeroProps) {
  const insets = useSafeAreaInsets();

  // Compact header yüksekliği (status bar dahil)
  const COMPACT_HEIGHT = COMPACT_BASE + insets.top;
  // Toplam daralma mesafesi
  const SCROLL_RANGE = HERO_FULL_HEIGHT - COMPACT_HEIGHT;

  const allCategories: CategoryChip[] = [
    { id: 'all', name: 'Tümü', slug: 'all' },
    ...categories,
  ];

  // ── Hero container yüksekliği ──────────────────────────────────────────────
  const heroHeight = useMemo(() => {
    if (!scrollY) return undefined;
    return scrollY.interpolate({
      inputRange: [0, SCROLL_RANGE],
      outputRange: [HERO_FULL_HEIGHT, COMPACT_HEIGHT],
      extrapolate: 'clamp',
    });
  }, [scrollY, COMPACT_HEIGHT, SCROLL_RANGE]);

  // ── Ana içerik (başlık + konum) → erken solar ─────────────────────────────
  const contentOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [0, SCROLL_RANGE * 0.42],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY, SCROLL_RANGE]);

  // ── Kategori satırı → ortada solar ────────────────────────────────────────
  const categoryOpacity = useMemo(() => {
    if (!scrollY) return 1;
    return scrollY.interpolate({
      inputRange: [SCROLL_RANGE * 0.28, SCROLL_RANGE * 0.62],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
  }, [scrollY, SCROLL_RANGE]);

  // ── Compact search bar → sonda belirir ────────────────────────────────────
  const compactSearchOpacity = useMemo(() => {
    if (!scrollY) return 0;
    return scrollY.interpolate({
      inputRange: [SCROLL_RANGE * 0.62, SCROLL_RANGE],
      outputRange: [0, 1],
      extrapolate: 'clamp',
    });
  }, [scrollY, SCROLL_RANGE]);

  return (
    <Animated.View style={[styles.wrap, { height: heroHeight ?? HERO_FULL_HEIGHT }]}>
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
          {/* ── Üst satır (her zaman görünür) ─────────────────────────── */}
          <View style={styles.topRow}>
            <Text style={styles.logo}>appointly</Text>

            {/* Compact search pill — hero daralınca belirir */}
            <Animated.View
              pointerEvents="box-none"
              style={[styles.compactSearchWrap, { opacity: compactSearchOpacity }]}
            >
              <TouchableOpacity
                style={styles.compactSearchPill}
                onPress={onSearchPress}
                activeOpacity={0.85}
              >
                <Feather name="search" size={15} color="rgba(241,239,255,0.6)" />
                <Text style={styles.compactSearchText} numberOfLines={1}>
                  Hizmet veya işletme ara
                </Text>
              </TouchableOpacity>
            </Animated.View>

            {/* Harita ikonu — yanına */}
            {onMapPress ? (
              <TouchableOpacity onPress={onMapPress} hitSlop={12} activeOpacity={0.8} style={styles.mapIconBtn}>
                <Feather name="map" size={20} color={colors.textOnDark} />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity onPress={onProfilePress} hitSlop={12} activeOpacity={0.8}>
              <Feather name="user" size={22} color={colors.textOnDark} />
            </TouchableOpacity>
          </View>

          {/* ── Başlık + alt başlık ────────────────────────────────────── */}
          <Animated.View style={{ opacity: contentOpacity }}>
            <Text style={styles.headline}>
              {userName ? `Merhaba ${userName},` : 'Güzelliğini keşfet'}
            </Text>
            <Text style={styles.subheadline}>
              Yakınındaki kuaför ve güzellik profesyonellerini bul, randevunu al
            </Text>
          </Animated.View>

          {/* ── Konum bilgisi ──────────────────────────────────────────── */}
          <Animated.View style={{ opacity: contentOpacity }}>
            <View style={styles.locationRow}>
              <Feather name="map-pin" size={14} color={colors.textOnDarkMuted} />
              <Text style={styles.locationText}>{locationLabel}</Text>
            </View>
            {showLocationButton && onEnableLocation ? (
              <TouchableOpacity
                style={styles.locationBtn}
                onPress={onEnableLocation}
                activeOpacity={0.8}
              >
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

          {/* ── Kategori satırı ────────────────────────────────────────── */}
          <Animated.View style={[styles.categoryWrap, { opacity: categoryOpacity }]}>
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

// ─── Stiller ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    overflow: 'hidden',
    backgroundColor: colors.heroDark,
  },
  bg: {
    height: HERO_FULL_HEIGHT,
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
    alignItems: 'center',
    marginBottom: spacing[5],
  },
  logo: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textOnDark,
    letterSpacing: -0.5,
  },
  // Compact search (logo ile profil ikonu arasını doldurur)
  compactSearchWrap: {
    flex: 1,
    marginHorizontal: spacing[3],
  },
  mapIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing[2],
  },
  compactSearchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.full,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2] + 2,
    gap: spacing[2],
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  compactSearchText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: 'rgba(241,239,255,0.65)',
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
  categoryWrap: {
    marginTop: spacing[4],
  },
  categoryRow: {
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
