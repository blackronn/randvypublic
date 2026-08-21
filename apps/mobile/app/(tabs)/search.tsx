import React, { useState, useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Keyboard,
  ScrollView,
  ActivityIndicator,
  Platform,
  TextInput,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Callout, PROVIDER_DEFAULT } from 'react-native-maps';
import { Feather } from '@expo/vector-icons';
import { addDays, format } from 'date-fns';
import { FlashList } from '@shopify/flash-list';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { BusinessResultCard } from '@/components/business/BusinessResultCard';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { getSecureItem, setSecureItem } from '@/utils/secure-storage';
import * as Location from 'expo-location';
import { SearchScreenHeader } from '@/components/discovery/SearchScreenHeader';
import { ServicePills } from '@/components/discovery/ServicePills';
import { buildBusinessSearchQuery, countActiveSearchFilters } from '@/utils/search-policy';

interface Business {
  id: string;
  name: string;
  slug: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  category?: { id: string; name: string; slug: string } | null;
  address?: { city: string; district?: string; latitude?: number; longitude?: number } | null;
  avgRating: number;
  reviewCount: number;
  distance?: number;
  campaigns?: Array<{
    id: string;
    name: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
  }>;
}

const RECENT_SEARCHES_KEY = 'appointly_recent_searches';

const SORT_LABELS: Record<'proximity' | 'rating' | 'reviews', string> = {
  rating: 'Önerilen',
  reviews: 'En çok yorum',
  proximity: 'En yakın',
};

interface LocationData {
  city: string;
  districts: string[];
  count: number;
}

interface CategoryData {
  id: string;
  name: string;
  slug: string;
}

export default function SearchScreen() {
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [filterCity, setFilterCity] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');
  const [appliedCity, setAppliedCity] = useState('');
  const [appliedDistrict, setAppliedDistrict] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [appliedCategory, setAppliedCategory] = useState('');
  const [locationStep, setLocationStep] = useState<'cities' | 'districts'>('cities');
  const [locationFilter, setLocationFilter] = useState('');
  const [selectedPillLabel, setSelectedPillLabel] = useState<string | undefined>();
  const [filterDate, setFilterDate] = useState<Date | null>(null);
  const [filterTime, setFilterTime] = useState('');
  const [sortBy, setSortBy] = useState<'proximity' | 'rating' | 'reviews'>('rating');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const bottomSheetRef = useRef<GorhomBottomSheet>(null);
  const searchInputRef = useRef<TextInput>(null);

  // Anasayfadaki konum satırına tıklanınca (openLocation param'ı) → şehir/ilçe seçicisini aç
  const {
    openLocation,
    category: categoryParam,
    categoryFilterToken,
    focusSearch,
  } = useLocalSearchParams<{
    openLocation?: string;
    focusSearch?: string;
    category?: string;
    categoryFilterToken?: string;
  }>();
  useEffect(() => {
    if (!openLocation) return;
    const t = setTimeout(() => bottomSheetRef.current?.expand(), 350);
    return () => clearTimeout(t);
  }, [openLocation]);

  // Keşfet'teki arama çubuğu / sekme çubuğundaki Ara (focusSearch token'ı) →
  // arama kutusunu odakla. Ekran pager'da kalıcı mount olduğundan autoFocus işe
  // yaramaz; pager animasyonu bitmeden focus() Android'de klavyeyi açmıyor,
  // openLocation ile aynı gecikme kullanılıyor.
  useEffect(() => {
    if (!focusSearch) return;
    const t = setTimeout(() => searchInputRef.current?.focus(), 350);
    return () => clearTimeout(t);
  }, [focusSearch]);

  // Keşfet ekranındaki filtrelenmiş bölümden "Tümü"ne basıldığında aynı
  // kategoriyle Ara ekranını aç. Token, aynı kategoriye tekrar basıldığında da
  // efekti tetikleyerek kullanıcının sonradan temizlediği filtreyi geri uygular.
  useEffect(() => {
    if (!categoryParam) return;
    const nextCategory = categoryParam === 'all' ? '' : categoryParam;
    setFilterCategory(nextCategory);
    setAppliedCategory(nextCategory);
  }, [categoryParam, categoryFilterToken]);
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
    Boolean(appliedCategory) ||
    Boolean(filterDate) ||
    viewMode === 'map'; // harita açıkken (aramasız bile) sonuç/harita göster

  const queryUrl = buildBusinessSearchQuery({
    search: effectiveSearch,
    city: appliedCity,
    district: appliedDistrict,
    category: appliedCategory,
    date: filterDate ? format(filterDate, 'yyyy-MM-dd') : undefined,
    time: filterTime,
    sortBy,
    coords,
  });

  const { data: searchResultsData, isLoading: searchResultsLoading } = useApiQuery<{ items: Business[] }>(
    ['search-results', effectiveSearch, appliedCity, appliedDistrict, appliedCategory, filterDate, filterTime, coords, sortBy],
    queryUrl,
    { enabled: showResults },
  );

  // Tüm şehir + ilçeler (autocomplete için)
  const { data: locationsData } = useApiQuery<{ locations: LocationData[] }>(
    ['locations-all'],
    '/api/businesses/locations',
    { staleTime: 10 * 60 * 1000 },
  );
  const allLocations = locationsData?.locations ?? [];
  const filterCityData = allLocations.find((l) => l.city === filterCity);
  const { data: categories = [] } = useApiQuery<CategoryData[]>(
    ['categories'],
    '/api/categories',
    { staleTime: 60 * 1000 },
  );

  let businesses = searchResultsData?.items || [];

  if (sortBy === 'rating') {
    businesses = [...businesses].sort((a, b) => b.avgRating - a.avgRating);
  } else if (sortBy === 'reviews') {
    businesses = [...businesses].sort((a, b) => b.reviewCount - a.reviewCount);
  }

  const activeFilterCount = countActiveSearchFilters({
    city: appliedCity,
    district: appliedDistrict,
    category: appliedCategory,
    date: filterDate ? format(filterDate, 'yyyy-MM-dd') : undefined,
    time: filterTime,
    sortBy,
  });
  const filtersActive = activeFilterCount > 0;

  // Harita/Liste yüzen butonu: başlangıçta (aramasız) da görünür → çevredekileri haritada aç.
  const showMapFab =
    !showResults || viewMode === 'map' || (businesses.length > 0 && !searchResultsLoading);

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
    setAppliedDistrict(filterDistrict);
    setAppliedCategory(filterCategory);
    bottomSheetRef.current?.close();
  };

  const handleClearFilters = () => {
    setFilterCity('');
    setFilterDistrict('');
    setAppliedCity('');
    setAppliedDistrict('');
    setFilterCategory('');
    setAppliedCategory('');
    setSortBy('rating');
    setSelectedPillLabel(undefined);
    setFilterDate(null);
    setFilterTime('');
    setSearchText('');
    setLocationStep('cities');
    setLocationFilter('');
    bottomSheetRef.current?.close();
  };

  // Şehir seçilince → ilçe ekranına geç, ilçe filtresini sıfırla
  const handleSelectCity = (city: string) => {
    setFilterCity(city);
    setFilterDistrict('');
    setLocationStep('districts');
    setLocationFilter('');
  };

  const handleSelectAllCities = () => {
    setFilterCity('');
    setFilterDistrict('');
    setLocationStep('cities');
    setLocationFilter('');
  };

  const handleSelectDistrict = (district: string) => {
    setFilterDistrict(district);
    setLocationFilter('');
    // Otomatik geri dönmüyoruz, kullanıcı manuel Uygula bassın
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
        inputRef={searchInputRef}
        searchText={searchText}
        onSearchChange={(t) => {
          setSearchText(t);
          if (t) setSelectedPillLabel(undefined);
        }}
        onFilterPress={handleOpenFilters}
        activeFilterCount={activeFilterCount}
      />

      <View style={styles.whiteBody}>
        {showResults ? (
          // View ile sarıyoruz — Fragment yerine sınırlı layout alanı tanımlanıyor
          <View style={styles.resultsContainer}>
            {/* Sabit yükseklikte üst alan: pill + tarih göstergesi + toolbar */}
            <View style={styles.resultsHeader2}>
              <ServicePills
                selectedLabel={selectedPillLabel}
                onSelect={(label) => handleServiceSelect(label)}
                onClear={() => setSelectedPillLabel(undefined)}
              />

              {filtersActive ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeFilters}>
                  {appliedCity ? (
                    <ActiveFilter label={appliedDistrict || appliedCity} onRemove={() => {
                      setFilterCity(''); setFilterDistrict(''); setAppliedCity(''); setAppliedDistrict('');
                    }} />
                  ) : null}
                  {appliedCategory ? (
                    <ActiveFilter
                      label={categories.find((c) => c.slug === appliedCategory)?.name ?? appliedCategory}
                      onRemove={() => { setFilterCategory(''); setAppliedCategory(''); }}
                    />
                  ) : null}
                  {filterDate ? (
                    <ActiveFilter
                      label={`${format(filterDate, 'dd MMM')}${filterTime ? `, ${filterTime}` : ''}`}
                      onRemove={() => { setFilterDate(null); setFilterTime(''); }}
                    />
                  ) : null}
                </ScrollView>
              ) : null}

              <View style={styles.toolbar}>
                <Text style={styles.resultsTitle}>{businesses.length} sonuç</Text>
                <TouchableOpacity style={styles.sortControl} activeOpacity={0.8} onPress={cycleSort}>
                  <Text style={styles.sortControlText}>{SORT_LABELS[sortBy]}</Text>
                  <Feather name="chevron-down" size={14} color={colors.textSecondary} />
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
                  <View style={styles.stateIcon}>
                    <Feather name="search" size={26} color={colors.primary} />
                  </View>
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
              ) : viewMode === 'map' ? (
                <BusinessMapView businesses={businesses} userCoords={coords} />
              ) : (
                <>
                  <FlashList
                    data={businesses}
                    keyExtractor={(item) => item.id}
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
            <ServicePills
              selectedLabel={selectedPillLabel}
              onSelect={(label) => handleServiceSelect(label)}
              onClear={() => setSelectedPillLabel(undefined)}
            />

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
                <View style={styles.stateIcon}>
                  <Feather name="search" size={28} color={colors.primary} />
                </View>
                <Text style={styles.hintTitle}>Ne arıyorsun?</Text>
                <Text style={styles.hintSub}>
                  Hizmet adı yaz veya popüler hizmetlere dokun
                </Text>
              </View>
            )}
          </ScrollView>
        )}
        {showMapFab ? (
          <View pointerEvents="box-none" style={styles.mapFabWrap}>
            <TouchableOpacity
              style={styles.mapFab}
              activeOpacity={0.9}
              onPress={() => setViewMode(viewMode === 'map' ? 'list' : 'map')}
            >
              <Feather name={viewMode === 'map' ? 'list' : 'map'} size={16} color={colors.white} />
              <Text style={styles.mapFabText}>{viewMode === 'map' ? 'Liste' : 'Harita'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* ── Filtrele sheet (konum + sıralama) ── */}
      <AppBottomSheet
        ref={bottomSheetRef}
        title="Filtrele"
        snapPoints={['85%']}
        footer={
          <View style={styles.filterActions}>
            <Button title="Sıfırla" variant="outline" style={{ flex: 1 }} onPress={handleClearFilters} />
            <Button title="Sonuçları göster" variant="primary" style={{ flex: 2 }} onPress={handleApplyFilters} />
          </View>
        }
      >
        <View style={styles.filterForm}>
          {/* ── KONUM SEÇİMİ ── */}
          <View style={styles.locationHeader}>
            <Text style={styles.filterLabel}>Konum</Text>
            {(filterCity || filterDistrict) && (
              <TouchableOpacity onPress={handleSelectAllCities}>
                <Text style={styles.clearLink}>Temizle</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Şehir seçildikten sonra ilçe seçimi görünür. */}
          <View style={styles.locTabs}>
            <TouchableOpacity
              style={[styles.locTab, locationStep === 'cities' && styles.locTabActive]}
              onPress={() => {
                setLocationStep('cities');
                setLocationFilter('');
              }}
            >
              <Text style={[styles.locTabText, locationStep === 'cities' && styles.locTabTextActive]}>
                {filterCity || 'Tüm şehirler'}
              </Text>
            </TouchableOpacity>
            {filterCity ? (
              <TouchableOpacity
                style={[styles.locTab, locationStep === 'districts' && styles.locTabActive]}
                onPress={() => {
                  setLocationStep('districts');
                  setLocationFilter('');
                }}
              >
                <Text style={[styles.locTabText, locationStep === 'districts' && styles.locTabTextActive]}>
                  {filterDistrict || 'Tüm ilçeler'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Bottom sheet ile uyumlu, tam genişlikte konum araması. */}
          <View style={styles.locSearchWrap}>
            <Feather name="search" size={18} color={colors.textTertiary} />
            <BottomSheetTextInput
              placeholder={locationStep === 'cities' ? 'Şehir ara...' : 'İlçe ara...'}
              placeholderTextColor={colors.textTertiary}
              value={locationFilter}
              onChangeText={setLocationFilter}
              style={styles.locSearchInput}
              autoCorrect={false}
              autoCapitalize="words"
              returnKeyType="search"
            />
          </View>

          {/* Konum listesi — scrollable */}
          <ScrollView style={styles.locList} nestedScrollEnabled>
            {locationStep === 'cities' ? (
              <>
                <TouchableOpacity
                  style={[styles.locRow, !filterCity && styles.locRowActive]}
                  onPress={handleSelectAllCities}
                >
                  <Text style={[styles.locRowText, !filterCity && styles.locRowTextActive]}>
                    Tüm şehirler
                  </Text>
                  {!filterCity ? <Feather name="check" size={17} color={colors.primary} /> : null}
                </TouchableOpacity>
                {allLocations
                  .filter((l) => !locationFilter || l.city.toLocaleLowerCase('tr').includes(locationFilter.toLocaleLowerCase('tr')))
                  .map((l) => (
                  <TouchableOpacity
                    key={l.city}
                    style={[styles.locRow, filterCity === l.city && styles.locRowActive]}
                    onPress={() => handleSelectCity(l.city)}
                  >
                    <Text style={[styles.locRowText, filterCity === l.city && styles.locRowTextActive]}>
                      {l.city}
                    </Text>
                    <Text style={styles.locRowCount}>{l.count}</Text>
                  </TouchableOpacity>
                  ))}
              </>
            ) : !filterCity ? (
              <Text style={styles.locEmpty}>Önce şehir seç</Text>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.locRow, !filterDistrict && styles.locRowActive]}
                  onPress={() => handleSelectDistrict('')}
                >
                  <Text style={[styles.locRowText, !filterDistrict && styles.locRowTextActive]}>
                    Tüm ilçeler
                  </Text>
                </TouchableOpacity>
                {(filterCityData?.districts ?? [])
                  .filter((d) => !locationFilter || d.toLocaleLowerCase('tr').includes(locationFilter.toLocaleLowerCase('tr')))
                  .map((d) => (
                    <TouchableOpacity
                      key={d}
                      style={[styles.locRow, filterDistrict === d && styles.locRowActive]}
                      onPress={() => handleSelectDistrict(d)}
                    >
                      <Text style={[styles.locRowText, filterDistrict === d && styles.locRowTextActive]}>
                        {d}
                      </Text>
                    </TouchableOpacity>
                  ))}
              </>
            )}
          </ScrollView>

          <Text style={[styles.filterLabel, { marginTop: spacing[4] }]}>Kategori</Text>
          <View style={styles.categoryGrid}>
            <TouchableOpacity
              style={[styles.sortChip, !filterCategory && styles.sortChipOn]}
              onPress={() => setFilterCategory('')}
            >
              <Text style={[styles.sortChipText, !filterCategory && styles.sortChipTextOn]}>Tümü</Text>
            </TouchableOpacity>
            {categories.map((category) => (
              <TouchableOpacity
                key={category.id}
                style={[styles.sortChip, filterCategory === category.slug && styles.sortChipOn]}
                onPress={() => setFilterCategory(category.slug)}
              >
                <Text style={[styles.sortChipText, filterCategory === category.slug && styles.sortChipTextOn]}>
                  {category.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.filterLabel, { marginTop: spacing[4] }]}>Sıralama</Text>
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

          <Text style={[styles.filterLabel, { marginTop: spacing[4] }]}>Tarih ve saat</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
            {Array.from({ length: 31 }, (_, i) => addDays(new Date(), i)).map((day, i) => {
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
              <Text style={[styles.filterLabel, { marginTop: spacing[3] }]}>Saat</Text>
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
        </View>
      </AppBottomSheet>
    </View>
  );
}

function ActiveFilter({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <View style={styles.activeFilterChip}>
      <Text style={styles.activeFilterText} numberOfLines={1}>{label}</Text>
      <TouchableOpacity onPress={onRemove} hitSlop={8}>
        <Feather name="x" size={13} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  whiteBody: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
    paddingHorizontal: spacing[4],
    marginTop: spacing[5],
    marginBottom: spacing[2],
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing[3],
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  chipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    marginLeft: 1,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.full,
    padding: 3,
    gap: 2,
  },
  segmentBtn: {
    width: 40,
    height: 30,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnOn: {
    backgroundColor: colors.white,
    ...shadow.sm,
  },
  stateIcon: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[3],
  },
  // Sonuçlar ekranının ana kapsayıcısı — Fragment yerine sınırlı View
  resultsContainer: {
    flex: 1,
  },
  // Pill + tarih göstergesi + toolbar — sabit yükseklik, büyümez
  resultsHeader2: {
    flexShrink: 0,
    backgroundColor: colors.white,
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
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  list: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
  },
  activeFilters: { paddingHorizontal: spacing[4], paddingBottom: spacing[2], gap: spacing[2] },
  activeFilterChip: {
    maxWidth: 180,
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing[3],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.accentLight,
  },
  activeFilterText: { maxWidth: 140, fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold },
  sortControl: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing[3] },
  sortControlText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.semibold },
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
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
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
  },

  // ── Konum (city + district) picker ──
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clearLink: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.medium as any,
  },
  locTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 3,
    gap: 2,
  },
  locTab: {
    flex: 1,
    paddingVertical: spacing[2],
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  locTabActive: {
    backgroundColor: colors.white,
  },
  locTabDisabled: {
    opacity: 0.4,
  },
  locTabText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  locTabTextActive: {
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },
  locSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    width: '100%',
    minHeight: 52,
    paddingHorizontal: spacing[4],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  locSearchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing[3],
    fontSize: fontSize.md,
    color: colors.textPrimary,
  },
  locList: {
    maxHeight: 280,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border + '33',
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '22',
  },
  locRowActive: {
    backgroundColor: colors.primaryLight + '40',
  },
  locRowText: {
    fontSize: fontSize.md,
    color: colors.textPrimary,
  },
  locRowTextActive: {
    color: colors.primary,
    fontWeight: fontWeight.semibold as any,
  },
  locRowCount: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  locEmpty: {
    textAlign: 'center',
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    paddingVertical: spacing[6],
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

  // Toggle: harita/liste
  toolbarBtnActive: {
    backgroundColor: colors.primary + '15',
    borderColor: colors.primary + '40',
  },

  // Map view
  mapContainer: { flex: 1, marginTop: spacing[2], borderRadius: radius.lg, overflow: 'hidden' },
  mapEmpty: { padding: spacing[6], alignItems: 'center', gap: spacing[2] },
  mapEmptyText: { color: colors.textTertiary, fontSize: fontSize.sm, textAlign: 'center' },
  mapCallout: { padding: spacing[2], minWidth: 180 },
  mapCalloutName: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },
  mapCalloutRating: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 4 },
  mapCalloutAddr: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  mapMarker: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: colors.white,
  },
  // Alt-orta yüzen Harita/Liste geçiş butonu
  mapFabWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spacing[5],
    alignItems: 'center',
  },
  mapFab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing[5],
    height: 46,
    borderRadius: radius.full,
    backgroundColor: colors.inverseSurface,
    ...shadow.lg,
  },
  mapFabText: {
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});

// ─── BusinessMapView Component ────────────────────────────────────────────────
function BusinessMapView({
  businesses,
  userCoords,
}: {
  businesses: Business[];
  userCoords: { latitude: number; longitude: number } | null;
}) {
  const router = useRouter();
  const mapRef = useRef<MapView>(null);
  const withCoords = businesses.filter(
    (b) =>
      typeof b.address?.latitude === 'number' &&
      typeof b.address?.longitude === 'number',
  );

  // Filtre değişince harita, sonuçlara göre kendini sığdırsın (kadraja alsın).
  useEffect(() => {
    if (withCoords.length === 0) return;
    const coords = withCoords.map((b) => ({
      latitude: b.address!.latitude!,
      longitude: b.address!.longitude!,
    }));
    const t = setTimeout(() => {
      if (coords.length === 1) {
        mapRef.current?.animateToRegion(
          { latitude: coords[0]!.latitude, longitude: coords[0]!.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 },
          400,
        );
      } else {
        mapRef.current?.fitToCoordinates(coords, {
          edgePadding: { top: 80, right: 60, bottom: 130, left: 60 },
          animated: true,
        });
      }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businesses]);

  if (withCoords.length === 0) {
    return (
      <View style={styles.mapEmpty}>
        <Feather name="map-pin" size={32} color={colors.textTertiary} />
        <Text style={styles.mapEmptyText}>
          Bu sonuçların konum bilgisi yok.{'\n'}
          Liste görünümüne geri dönebilirsin.
        </Text>
      </View>
    );
  }

  // Başlangıç bölgesi: user varsa user, yoksa ilk işletme
  const initial = userCoords ?? {
    latitude: withCoords[0]!.address!.latitude!,
    longitude: withCoords[0]!.address!.longitude!,
  };

  return (
    <View style={styles.mapContainer}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_DEFAULT}
        style={{ flex: 1 }}
        initialRegion={{
          latitude: initial.latitude,
          longitude: initial.longitude,
          latitudeDelta: 0.1,
          longitudeDelta: 0.1,
        }}
        showsUserLocation
        showsMyLocationButton
      >
        {withCoords.map((b) => {
          const coordinate = {
            latitude: b.address!.latitude!,
            longitude: b.address!.longitude!,
          };
          const address = [b.address?.district, b.address?.city].filter(Boolean).join(', ');
          const openBusiness = () => router.push(`/business/${b.slug}` as any);

          if (Platform.OS === 'android') {
            return (
              <Marker
                key={b.id}
                coordinate={coordinate}
                pinColor={colors.primary}
                title={b.name}
                description={address || 'İşletmeyi görüntülemek için dokun'}
                onCalloutPress={openBusiness}
              />
            );
          }

          return (
            <Marker key={b.id} coordinate={coordinate} onCalloutPress={openBusiness}>
              <View style={styles.mapMarker}>
                <Feather name="map-pin" size={15} color={colors.white} />
              </View>
              <Callout tooltip>
                <View style={[styles.mapCallout, { backgroundColor: colors.white, borderRadius: radius.md }]}>
                  <Text style={styles.mapCalloutName} numberOfLines={1}>{b.name}</Text>
                  {b.avgRating > 0 && (
                    <Text style={styles.mapCalloutRating}>⭐ {b.avgRating.toFixed(1)} ({b.reviewCount})</Text>
                  )}
                  {!!address && <Text style={styles.mapCalloutAddr}>{address}</Text>}
                </View>
              </Callout>
            </Marker>
          );
        })}
      </MapView>
    </View>
  );
}
