import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Keyboard,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import GorhomBottomSheet from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { BusinessResultCard } from '@/components/business/BusinessResultCard';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { getSecureItem, setSecureItem } from '@/utils/secure-storage';
import * as Location from 'expo-location';
import { SearchScreenHeader } from '@/components/discovery/SearchScreenHeader';
import { CategoryTabBar } from '@/components/discovery/CategoryTabBar';
import { ServicePills } from '@/components/discovery/ServicePills';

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

const RECENT_SEARCHES_KEY = 'appointly_recent_searches';

const SORT_LABELS: Record<'proximity' | 'rating' | 'reviews', string> = {
  rating: 'Önerilen',
  reviews: 'En çok yorum',
  proximity: 'En yakın',
};

export default function SearchScreen() {
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [headerCity, setHeaderCity] = useState('');
  const [appliedCity, setAppliedCity] = useState('');
  const [selectedService, setSelectedService] = useState<string | undefined>();
  const [sortBy, setSortBy] = useState<'proximity' | 'rating' | 'reviews'>('rating');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  const bottomSheetRef = useRef<GorhomBottomSheet>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    async function getLoc() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({});
          setCoords({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
          });
        }
      } catch {
        // silent
      }
    }
    void getLoc();
  }, []);

  useEffect(() => {
    async function loadRecent() {
      try {
        const json = await getSecureItem(RECENT_SEARCHES_KEY);
        if (json) setRecentSearches(JSON.parse(json) as string[]);
      } catch {
        // silent
      }
    }
    void loadRecent();
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchText);
      if (searchText.trim().length > 0) {
        void saveRecentSearch(searchText.trim());
      }
    }, 450);
    return () => clearTimeout(handler);
  }, [searchText]);

  useEffect(() => {
    const t = setTimeout(() => setAppliedCity(headerCity.trim()), 500);
    return () => clearTimeout(t);
  }, [headerCity]);

  const saveRecentSearch = async (term: string) => {
    const updated = [term, ...recentSearches.filter((s) => s !== term)].slice(0, 5);
    setRecentSearches(updated);
    await setSecureItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  };

  const removeRecentSearch = async (term: string) => {
    const updated = recentSearches.filter((s) => s !== term);
    setRecentSearches(updated);
    await setSecureItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  };

  const { data: categoriesData, isLoading: categoriesLoading, error: categoriesError } = useApiQuery<Category[]>(['categories'], '/api/categories');
  
  // Debug categories
  console.log('🔍 Categories:', {
    data: categoriesData,
    count: categoriesData?.length || 0,
    isLoading: categoriesLoading,
    error: categoriesError,
  });
  
  // Debug category details
  if (categoriesData) {
    console.log('🔍 Category Details:', categoriesData.map(c => ({ name: c.name, slug: c.slug })));
  }

  const effectiveSearch = selectedService ?? debouncedSearch;
  const showResults =
    effectiveSearch.length > 0 || Boolean(selectedCategorySlug) || Boolean(appliedCity);

  let queryUrl = '/api/businesses?limit=50&';
  if (effectiveSearch) queryUrl += `search=${encodeURIComponent(effectiveSearch)}&`;
  if (selectedCategorySlug) queryUrl += `category=${selectedCategorySlug}&`;
  if (appliedCity) queryUrl += `city=${encodeURIComponent(appliedCity)}&`;
  if (coords && sortBy === 'proximity') {
    queryUrl += `lat=${coords.latitude}&lng=${coords.longitude}&radius=150&`;
  }

  // Debug logging
  console.log('🔍 Search Query:', {
    queryUrl,
    effectiveSearch,
    selectedCategorySlug,
    appliedCity,
    showResults,
  });

  const { data: searchResultsData, isLoading: searchResultsLoading } = useApiQuery<{ items: Business[] }>(
    ['search-results', effectiveSearch, selectedCategorySlug, appliedCity, coords, sortBy],
    queryUrl,
    { enabled: showResults },
  );

  // Debug response
  console.log('🔍 Search Results:', {
    data: searchResultsData,
    itemsCount: searchResultsData?.items?.length || 0,
    isLoading: searchResultsLoading,
  });

  const categories = categoriesData || [];
  let businesses = searchResultsData?.items || [];

  if (sortBy === 'rating') {
    businesses = [...businesses].sort((a, b) => b.avgRating - a.avgRating);
  } else if (sortBy === 'reviews') {
    businesses = [...businesses].sort((a, b) => b.reviewCount - a.reviewCount);
  }

  const filtersActive =
    Boolean(appliedCity) || sortBy !== 'rating' || Boolean(selectedCategorySlug);

  const cycleSort = () => {
    const order: Array<'rating' | 'reviews' | 'proximity'> = coords
      ? ['rating', 'reviews', 'proximity']
      : ['rating', 'reviews'];
    const idx = order.indexOf(sortBy);
    setSortBy(order[(idx + 1) % order.length]!);
  };

  const handleOpenFilters = () => {
    Keyboard.dismiss();
    bottomSheetRef.current?.expand();
  };

  const handleApplyFilters = () => {
    setAppliedCity(filterCity);
    bottomSheetRef.current?.close();
  };

  const handleClearFilters = () => {
    setFilterCity('');
    setHeaderCity('');
    setAppliedCity('');
    setSortBy('rating');
    setSelectedCategorySlug('');
    setSelectedService(undefined);
    setSearchText('');
    bottomSheetRef.current?.close();
  };

  const handleServiceSelect = (service: string) => {
    setSelectedService((prev) => (prev === service ? undefined : service));
    setSearchText('');
  };

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: false }
  );

  return (
    <View style={styles.container}>
      <SearchScreenHeader
        searchText={searchText}
        onSearchChange={(t) => {
          setSearchText(t);
          if (t) setSelectedService(undefined);
        }}
        city={headerCity}
        onCityChange={setHeaderCity}
        onFilterPress={handleOpenFilters}
        filtersActive={filtersActive}
        scrollY={scrollY}
      />

      <CategoryTabBar
        categories={categories}
        selectedSlug={selectedCategorySlug}
        onSelect={(slug) => {
          console.log('🔍 Category Selected:', slug);
          setSelectedCategorySlug(slug);
        }}
        scrollY={scrollY}
      />

      <View style={styles.whiteBody}>
        {showResults ? (
          <>
            <Text style={styles.sectionTitle}>Popüler hizmetler</Text>
            <ServicePills selected={selectedService} onSelect={handleServiceSelect} />

            <View style={styles.toolbar}>
              <TouchableOpacity style={styles.toolbarBtn} onPress={handleOpenFilters}>
                <Feather name="sliders" size={16} color={colors.textPrimary} />
                <Text style={styles.toolbarBtnText}>Filtreler</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sortBtn} onPress={cycleSort}>
                <Text style={styles.sortLabel}>Sırala: </Text>
                <Text style={styles.sortValue}>{SORT_LABELS[sortBy]}</Text>
                <Feather name="chevron-down" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {searchResultsLoading ? (
              <View style={styles.centered}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            ) : (
              <>
                <View style={styles.resultsHeader}>
                  <Text style={styles.resultsTitle}>
                    Sonuçlar ({businesses.length})
                  </Text>
                </View>
                {businesses.length === 0 ? (
                  <View style={styles.centered}>
                    <Feather name="search" size={48} color={colors.textTertiary} />
                    <Text style={styles.emptyTitle}>Sonuç bulunamadı</Text>
                    <Button
                      title="Filtreleri temizle"
                      variant="outline"
                      size="sm"
                      style={{ marginTop: spacing[4] }}
                      onPress={handleClearFilters}
                    />
                  </View>
                ) : (
                  <FlashList
                    data={businesses}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item }) => <BusinessResultCard business={item} />}
                    contentContainerStyle={styles.list}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={handleScroll}
            scrollEventThrottle={16}
          >
            <Text style={styles.sectionTitle}>Popüler hizmetler</Text>
            <ServicePills selected={selectedService} onSelect={handleServiceSelect} />

            {recentSearches.length > 0 ? (
              <View style={styles.recentBlock}>
                <Text style={styles.sectionTitle}>Son aramalar</Text>
                {recentSearches.map((term, index) => (
                  <View key={index} style={styles.recentRow}>
                    <TouchableOpacity
                      style={styles.recentTap}
                      onPress={() => setSearchText(term)}
                    >
                      <Feather name="clock" size={14} color={colors.textTertiary} />
                      <Text style={styles.recentText}>{term}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeRecentSearch(term)}>
                      <Feather name="x" size={14} color={colors.textTertiary} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.hintBlock}>
                <Feather name="search" size={40} color={colors.textTertiary} />
                <Text style={styles.hintTitle}>Ne arıyorsun?</Text>
                <Text style={styles.hintSub}>
                  Hizmet adı yaz veya popüler hizmetlere dokun
                </Text>
              </View>
            )}
          </ScrollView>
        )}
      </View>

      <AppBottomSheet ref={bottomSheetRef} title="Filtrele" snapPoints={['55%']}>
        <View style={styles.filterForm}>
          <Text style={styles.filterLabel}>Şehir</Text>
          <Input
            placeholder="Örn: İstanbul"
            value={filterCity}
            onChangeText={setFilterCity}
          />
          <Text style={styles.filterLabel}>Sıralama</Text>
          <View style={styles.sortRow}>
            {(
              coords
                ? (['rating', 'reviews', 'proximity'] as const)
                : (['rating', 'reviews'] as const)
            ).map((key) => (
              <TouchableOpacity
                key={key}
                style={[styles.sortChip, sortBy === key && styles.sortChipOn]}
                onPress={() => setSortBy(key)}
              >
                <Text style={[styles.sortChipText, sortBy === key && styles.sortChipTextOn]}>
                  {SORT_LABELS[key]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.filterActions}>
            <Button title="Temizle" variant="outline" style={{ flex: 1 }} onPress={handleClearFilters} />
            <Button title="Uygula" variant="primary" style={{ flex: 2 }} onPress={handleApplyFilters} />
          </View>
        </View>
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.heroDark,
  },
  whiteBody: {
    flex: 1,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    marginTop: -spacing[2],
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    paddingHorizontal: spacing[4],
    marginTop: spacing[4],
    marginBottom: spacing[1],
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toolbarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolbarBtnText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textPrimary,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sortLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  sortValue: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  resultsHeader: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    paddingBottom: spacing[2],
  },
  resultsTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  list: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[8],
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[8],
  },
  emptyTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginTop: spacing[3],
  },
  recentBlock: {
    paddingBottom: spacing[6],
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  recentTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  recentText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  hintBlock: {
    alignItems: 'center',
    padding: spacing[10],
  },
  hintTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginTop: spacing[4],
  },
  hintSub: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
  },
  filterForm: {
    gap: spacing[3],
  },
  filterLabel: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  sortChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortChipOn: {
    backgroundColor: colors.accentLight,
    borderColor: colors.accent,
  },
  sortChipText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  sortChipTextOn: {
    color: colors.accent,
    fontWeight: fontWeight.semibold,
  },
  filterActions: {
    flexDirection: 'row',
    gap: spacing[2],
    marginTop: spacing[4],
  },
});
