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
import { addDays, format } from 'date-fns';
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
import { ServicePills } from '@/components/discovery/ServicePills';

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
  const [filterCity, setFilterCity] = useState('');
  const [headerCity, setHeaderCity] = useState('');
  const [appliedCity, setAppliedCity] = useState('');
  const [selectedPillLabel, setSelectedPillLabel] = useState<string | undefined>();
  const [filterDate, setFilterDate] = useState<Date | null>(null);
  const [filterTime, setFilterTime] = useState('');
  const [sortBy, setSortBy] = useState<'proximity' | 'rating' | 'reviews'>('rating');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  const bottomSheetRef = useRef<GorhomBottomSheet>(null);
  const whenSheetRef = useRef<GorhomBottomSheet>(null);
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
    const t = setTimeout(() => {
      const trimmed = headerCity.trim();
      if (trimmed.length >= 2 || trimmed === '') setAppliedCity(trimmed);
    }, 500);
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

  // Pill seçiliyse pill label'ı arama terimi olarak kullan, yoksa manuel girişi
  const effectiveSearch = selectedPillLabel ?? debouncedSearch;
  const showResults =
    effectiveSearch.length > 0 ||
    Boolean(appliedCity) ||
    Boolean(filterDate);

  let queryUrl = '/api/businesses?limit=50&';
  if (effectiveSearch) queryUrl += `search=${encodeURIComponent(effectiveSearch)}&`;
  if (appliedCity) queryUrl += `city=${encodeURIComponent(appliedCity)}&`;
  if (filterDate) queryUrl += `date=${format(filterDate, 'yyyy-MM-dd')}&`;
  if (filterTime) queryUrl += `time=${filterTime}&`;
  if (coords && sortBy === 'proximity') {
    queryUrl += `lat=${coords.latitude}&lng=${coords.longitude}&radius=150&`;
  }

  const { data: searchResultsData, isLoading: searchResultsLoading } = useApiQuery<{ items: Business[] }>(
    ['search-results', effectiveSearch, appliedCity, filterDate, filterTime, coords, sortBy],
    queryUrl,
    { enabled: showResults },
  );

  let businesses = searchResultsData?.items || [];

  if (sortBy === 'rating') {
    businesses = [...businesses].sort((a, b) => b.avgRating - a.avgRating);
  } else if (sortBy === 'reviews') {
    businesses = [...businesses].sort((a, b) => b.reviewCount - a.reviewCount);
  }

  const filtersActive =
    Boolean(appliedCity) || sortBy !== 'rating' || Boolean(filterDate);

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

  const handleOpenWhen = () => {
    Keyboard.dismiss();
    whenSheetRef.current?.expand();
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
    setSelectedPillLabel(undefined);
    setFilterDate(null);
    setFilterTime('');
    setSearchText('');
    bottomSheetRef.current?.close();
    whenSheetRef.current?.close();
  };

  // Pill seçince label'ı search terimi olarak kullan; tekrar basınca toggle off
  const handleServiceSelect = (label: string) => {
    const isToggleOff = selectedPillLabel === label;
    setSelectedPillLabel(isToggleOff ? undefined : label);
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
          if (t) setSelectedPillLabel(undefined);
        }}
        city={headerCity}
        onCityChange={setHeaderCity}
        onFilterPress={handleOpenFilters}
        onWhenPress={handleOpenWhen}
        filtersActive={filtersActive}
        whenActive={Boolean(filterDate)}
        scrollY={scrollY}
      />

      <View style={styles.whiteBody}>
        {showResults ? (
          // View ile sarıyoruz — Fragment yerine sınırlı layout alanı tanımlanıyor
          <View style={styles.resultsContainer}>
            {/* Sabit yükseklikte üst alan: pill + tarih göstergesi + toolbar */}
            <View style={styles.resultsHeader2}>
              <Text style={styles.sectionTitle}>Popüler hizmetler</Text>
              <ServicePills selectedLabel={selectedPillLabel} onSelect={(label) => handleServiceSelect(label)} />

              {filterDate ? (
                <View style={styles.dateFilterPill}>
                  <Feather name="calendar" size={13} color={colors.primary} />
                  <Text style={styles.dateFilterText}>
                    {format(filterDate, 'dd MMM')}{filterTime ? `, ${filterTime}` : ''} için uygun işletmeler
                  </Text>
                  <TouchableOpacity onPress={() => { setFilterDate(null); setFilterTime(''); }}>
                    <Feather name="x" size={13} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              ) : null}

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
            </View>

            {/* flex:1 ile kalan alanı list/spinner alır — FlashList artık sınırlı */}
            <View style={styles.listContainer}>
              {searchResultsLoading ? (
                <View style={styles.centered}>
                  <ActivityIndicator size="large" color={colors.primary} />
                </View>
              ) : businesses.length === 0 ? (
                <View style={styles.centered}>
                  <Feather name="search" size={32} color={colors.textTertiary} />
                  <Text style={styles.emptyTitle}>Sonuç bulunamadı</Text>
                  <Text style={styles.emptySubtitle}>Farklı bir hizmet veya şehir dene</Text>
                  <Button
                    title="Filtreleri temizle"
                    variant="outline"
                    size="sm"
                    style={{ marginTop: spacing[4] }}
                    onPress={handleClearFilters}
                  />
                </View>
              ) : (
                <>
                  <View style={styles.resultsCount}>
                    <Text style={styles.resultsTitle}>
                      Sonuçlar ({businesses.length})
                    </Text>
                  </View>
                  <FlashList
                    data={businesses}
                    keyExtractor={(item) => item.id}
                    estimatedItemSize={120}
                    renderItem={({ item }) => <BusinessResultCard business={item} />}
                    contentContainerStyle={styles.list}
                    onScroll={handleScroll}
                    scrollEventThrottle={16}
                  />
                </>
              )}
            </View>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={handleScroll}
            scrollEventThrottle={16}
          >
            <Text style={styles.sectionTitle}>Popüler hizmetler</Text>
            <ServicePills selectedLabel={selectedPillLabel} onSelect={(label) => handleServiceSelect(label)} />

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

      {/* ── Filtrele sheet (şehir + sıralama) ── */}
      <AppBottomSheet ref={bottomSheetRef} title="Filtrele" snapPoints={['50%']}>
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

      {/* ── Ne zaman? sheet (tarih + saat) ── */}
      <AppBottomSheet ref={whenSheetRef} title="Ne zaman?" snapPoints={['70%']}>
        <View style={styles.filterForm}>
          <Text style={styles.filterLabel}>Tarih seç</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
            {Array.from({ length: 7 }, (_, i) => addDays(new Date(), i)).map((day, i) => {
              const isSelected = filterDate
                ? format(filterDate, 'yyyy-MM-dd') === format(day, 'yyyy-MM-dd')
                : false;
              const TR_DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
              const label =
                i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : `${TR_DAYS[day.getDay()]} ${format(day, 'dd')}`;
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.dateChip, isSelected && styles.dateChipOn]}
                  onPress={() => setFilterDate(isSelected ? null : day)}
                >
                  <Text style={[styles.dateChipText, isSelected && styles.dateChipTextOn]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {filterDate ? (
            <>
              <Text style={[styles.filterLabel, { marginTop: spacing[3] }]}>Saat seç</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
                {Array.from({ length: 28 }, (_, i) => {
                  const totalMin = 8 * 60 + i * 30;
                  const h = String(Math.floor(totalMin / 60)).padStart(2, '0');
                  const m = String(totalMin % 60).padStart(2, '0');
                  return `${h}:${m}`;
                }).map((slot) => {
                  const isSelected = filterTime === slot;
                  return (
                    <TouchableOpacity
                      key={slot}
                      style={[styles.dateChip, isSelected && styles.dateChipOn]}
                      onPress={() => setFilterTime(isSelected ? '' : slot)}
                    >
                      <Text style={[styles.dateChipText, isSelected && styles.dateChipTextOn]}>{slot}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}

          <View style={[styles.filterActions, { marginTop: spacing[4] }]}>
            <Button
              title="Temizle"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => { setFilterDate(null); setFilterTime(''); }}
            />
            <Button
              title="Uygula"
              variant="primary"
              style={{ flex: 2 }}
              onPress={() => whenSheetRef.current?.close()}
            />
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
  // Sonuçlar ekranının ana kapsayıcısı — Fragment yerine sınırlı View
  resultsContainer: {
    flex: 1,
  },
  // Pill + tarih göstergesi + toolbar — sabit yükseklik, büyümez
  resultsHeader2: {
    flexShrink: 0,
  },
  // FlashList için sınırlı alan — kalan tüm yüksekliği alır
  listContainer: {
    flex: 1,
  },
  // "Sonuçlar (n)" satırı
  resultsCount: {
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
  emptySubtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center' as const,
    marginTop: spacing[2],
  },
  dateFilterPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[1],
    marginHorizontal: spacing[4],
    marginTop: spacing[3],
    marginBottom: spacing[1],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    backgroundColor: colors.accentLight,
    borderRadius: radius.full,
    alignSelf: 'flex-start' as const,
  },
  dateFilterText: {
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: fontWeight.medium,
    flex: 1,
  },
  dateRow: {
    gap: spacing[2],
    paddingVertical: spacing[1],
  },
  dateChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  dateChipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateChipText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  dateChipTextOn: {
    color: colors.white,
    fontWeight: fontWeight.semibold,
  },
});
