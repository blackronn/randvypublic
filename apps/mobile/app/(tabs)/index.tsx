import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useApiQuery } from '@/hooks/useApi';
import { useUserLocation } from '@/hooks/useUserLocation';
import { BusinessCard } from '@/components/business/BusinessCard';
import { ExploreHero } from '@/components/discovery/ExploreHero';
import { SectionHeader } from '@/components/discovery/SectionHeader';
import { getApiConnectionHint, resolveApiBaseUrl } from '@/utils/api-config';

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface Business {
  id: string;
  name: string;
  slug: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  category?: { id: string; name: string; slug: string } | null;
  address?: { city: string; district?: string } | null;
  avgRating: number;
  reviewCount: number;
  distance?: number;
}

interface BusinessListResponse {
  items: Business[];
  total: number;
}

function buildBusinessesUrl(options: {
  coords: { latitude: number; longitude: number } | null;
  categorySlug: string;
  limit: number;
  radiusKm?: number;
}): string {
  const params = new URLSearchParams({ limit: String(options.limit) });
  if (options.coords) {
    params.set('lat', String(options.coords.latitude));
    params.set('lng', String(options.coords.longitude));
    params.set('radius', String(options.radiusKm ?? 150));
  }
  if (options.categorySlug !== 'all') {
    params.set('category', options.categorySlug);
  }
  return `/api/businesses?${params.toString()}`;
}

export default function ExploreScreen() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const scrollY = useRef(new Animated.Value(0)).current;
  
  const {
    coords,
    permissionStatus,
    isLoading: locationLoading,
    errorMessage: locationError,
    locationLabel,
    requestLocation,
  } = useUserLocation();

  const apiHint = useMemo(() => getApiConnectionHint(), []);

  const { data: categoriesData, refetch: refetchCategories, isError: categoriesError } =
    useApiQuery<Category[]>(['categories'], '/api/categories');

  const businessesUrl = buildBusinessesUrl({
    coords,
    categorySlug: selectedCategory,
    limit: 12,
    radiusKm: 150,
  });

  const {
    data: businessesData,
    isLoading: businessesLoading,
    isError: businessesError,
    error: businessesQueryError,
    refetch: refetchBusinesses,
  } = useApiQuery<BusinessListResponse>(
    ['explore-businesses', coords, selectedCategory],
    businessesUrl,
  );

  const {
    data: popularData,
    isLoading: popularLoading,
    isError: popularError,
    refetch: refetchPopular,
  } = useApiQuery<BusinessListResponse>(['popular-businesses'], '/api/businesses?limit=8');

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetchCategories(), refetchBusinesses(), refetchPopular()]);
    setRefreshing(false);
  }, [refetchCategories, refetchBusinesses, refetchPopular]);

  const categories = categoriesData || [];
  const recommended = businessesData?.items ?? [];
  const popular = popularData?.items ?? [];
  const listLoading = businessesLoading && !businessesData;
  const apiFailed = businessesError || popularError || categoriesError;

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: false }
  );

  const searchButtonOpacity = useMemo(() => {
    return scrollY.interpolate({
      inputRange: [0, 50],
      outputRange: [0, 1],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const searchButtonTop = useMemo(() => {
    return scrollY.interpolate({
      inputRange: [0, 250],
      outputRange: [300, 60],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  const bodyMarginTop = useMemo(() => {
    return scrollY.interpolate({
      inputRange: [0, 250],
      outputRange: [-spacing[4], -250],
      extrapolate: 'clamp',
    });
  }, [scrollY]);

  return (
    <View style={styles.container}>
      <ExploreHero
        locationLabel={locationLabel}
        locationHint={locationError ?? apiHint}
        showLocationButton={permissionStatus === 'denied'}
        onEnableLocation={() => void requestLocation()}
        categories={categories}
        selectedCategorySlug={selectedCategory}
        onCategoryPress={setSelectedCategory}
        onProfilePress={() =>
          router.push(isAuthenticated ? '/(tabs)/profile' : '/(auth)/login')
        }
        userName={user?.firstName}
        scrollY={scrollY}
      />

      {/* Sticky Arama Butonu */}
      <Animated.View
        style={[
          styles.stickySearch,
          {
            opacity: searchButtonOpacity,
            top: searchButtonTop,
          }
        ]}
      >
        <TouchableOpacity
          style={styles.searchPill}
          activeOpacity={0.9}
          onPress={() => router.push('/(tabs)/search')}
        >
          <Feather name="search" size={20} color={colors.textSecondary} />
          <Text style={styles.searchPlaceholder}>Hizmet veya işletme ara</Text>
        </TouchableOpacity>
      </Animated.View>

      <Animated.ScrollView
        style={[styles.body, { marginTop: bodyMarginTop }]}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {apiFailed ? (
          <View style={styles.errorBox}>
            <Feather name="wifi-off" size={28} color={colors.error} />
            <Text style={styles.errorTitle}>Veriler yüklenemedi</Text>
            <Text style={styles.errorText}>
              API: {resolveApiBaseUrl()}
              {'\n'}
              {apiHint ?? 'pnpm run dev ile sunucuyu başlat.'}
            </Text>
            {businessesQueryError instanceof Error ? (
              <Text style={styles.errorDetail}>{businessesQueryError.message}</Text>
            ) : null}
            <TouchableOpacity style={styles.retryBtn} onPress={() => void onRefresh()}>
              <Text style={styles.retryText}>Tekrar dene</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <SectionHeader title="Önerilen" onSeeAll={() => router.push('/(tabs)/search')} />

        {listLoading && locationLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing[6] }} />
        ) : recommended.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="map-pin" size={32} color={colors.textTertiary} />
            <Text style={styles.emptyText}>
              {coords
                ? 'Yakında işletme yok. Aşağıdaki popüler listeye bak veya aramayı dene.'
                : 'Henüz işletme yok. Seed çalıştır: pnpm --filter @appointly/database prisma:seed'}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            nestedScrollEnabled
            contentContainerStyle={styles.hScroll}
            style={styles.horizontalList}
          >
            {recommended.map((item) => (
              <BusinessCard key={item.id} business={item} variant="featured" />
            ))}
          </ScrollView>
        )}

        <SectionHeader title="Popüler" />

        {popularLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing[6] }} />
        ) : popular.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>İşletme bulunamadı.</Text>
          </View>
        ) : (
          <View style={styles.popularGrid}>
            {popular.map((item) => (
              <View key={item.id} style={styles.gridCell}>
                <BusinessCard business={item} variant="compact" />
              </View>
            ))}
          </View>
        )}

        <View style={{ height: spacing[10] }} />
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  stickySearch: {
    position: 'absolute',
    left: spacing[4],
    right: spacing[4],
    zIndex: 100,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.full,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    gap: spacing[3],
    ...Platform.select({
      ios: {
        shadowColor: colors.primaryContainer,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.textTertiary,
  },
  body: {
    flex: 1,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  horizontalList: {
    minHeight: 300,
    flexGrow: 0,
  },
  hScroll: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[2],
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing[3],
  },
  gridCell: {
    width: '50%',
    padding: spacing[1],
  },
  empty: {
    alignItems: 'center',
    padding: spacing[8],
    paddingHorizontal: spacing[5],
  },
  emptyText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing[2],
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    margin: spacing[4],
    padding: spacing[4],
    backgroundColor: '#FEF2F2',
    borderRadius: radius.lg,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.error,
    marginTop: spacing[2],
  },
  errorText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
    lineHeight: 20,
  },
  errorDetail: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing[2],
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: colors.primary,
    borderRadius: radius.full,
  },
  retryText: {
    color: colors.white,
    fontWeight: fontWeight.semibold,
    fontSize: fontSize.sm,
  },
});
