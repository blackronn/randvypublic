/**
 * Keşfet / Anasayfa — Randvy Mobil tasarımına göre yeniden kuruldu.
 * Logo + konum başlığı, büyük başlık, arama çubuğu, kategori kareleri,
 * "Yakınında popüler" yatay kartlar, "Senin için" dikey satırlar.
 * Veri katmanı (kategoriler / işletmeler / konum) korunarak gerçek API'ye bağlı.
 */
import React, { useState, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { resolveImageUrl } from '@/utils/resolve-url';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useApiQuery } from '@/hooks/useApi';
import { useUserLocation } from '@/hooks/useUserLocation';
import { RandvyLogo } from '@/components/brand/RandvyLogo';
import { getApiConnectionHint, resolveApiBaseUrl } from '@/utils/api-config';

interface Category {
  id: string;
  name: string;
  slug: string;
  iconUrl?: string | null;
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
  campaigns?: Array<{
    id: string;
    name: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
  }>;
}
interface BusinessListResponse {
  items: Business[];
  total: number;
}

const CATEGORY_IMAGE_VERSION = '20260719';

const CATEGORY_IMAGE_OVERRIDES: Record<string, string> = {
  'tirnak-bakimi': 'https://images.pexels.com/photos/7446914/pexels-photo-7446914.jpeg?cs=srgb&dl=pexels-gustavo-fring-7446914.jpg&fm=jpg',
};

// Kategori kareleri — gerçek kategori slug'larına + kendi R2 görsellerimize bağlı.
const catImg = (slug: string) =>
  CATEGORY_IMAGE_OVERRIDES[slug] ??
  `${resolveImageUrl(`https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev/categories/${slug}.jpg`)}?v=${CATEGORY_IMAGE_VERSION}`;
const CATEGORY_TILES: { label: string; img: string; slug: string }[] = [
  { label: 'Kuaför', slug: 'kuafor', img: catImg('kuafor') },
  { label: 'Güzellik Merkezi', slug: 'guzellik-merkezi', img: catImg('guzellik-merkezi') },
  { label: 'Masaj & Spa', slug: 'masaj-spa', img: catImg('masaj-spa') },
  { label: 'Tırnak Salonu', slug: 'tirnak-bakimi', img: catImg('tirnak-bakimi') },
  { label: 'Berber', slug: 'erkek-berberi', img: catImg('erkek-berberi') },
  { label: 'Dişçi', slug: 'disci', img: catImg('disci') },
  { label: 'Kişisel Antrenör', slug: 'kisiselantrenor', img: catImg('kisiselantrenor') },
  { label: 'Pet Kuaför', slug: 'petkuafor', img: catImg('petkuafor') },
];
// slug → görsel (API'den gelen kategorileri görselle eşlemek için)
const CAT_IMG: Record<string, string> = Object.fromEntries(CATEGORY_TILES.map((t) => [t.slug, t.img]));

// Marka tonlu gradyan placeholder (kapak fotoğrafı yoksa).
const TINTS: [string, string][] = [
  ['#0c8a5c', '#0a6b49'],
  ['#1fb877', '#0c8a5c'],
  ['#14a06a', '#0a6b49'],
  ['#6e9683', '#46544e'],
  ['#0a6b49', '#15211d'],
];
function seedOf(id: string): number {
  let s = 0;
  for (let i = 0; i < id.length; i++) s = (s + id.charCodeAt(i)) % TINTS.length;
  return s;
}

function CoverPhoto({
  business,
  height,
  radius: r = 18,
  width,
}: {
  business: Business;
  height: number;
  radius?: number;
  width?: number | string;
}) {
  const [a, b] = TINTS[seedOf(business.id)];
  const campaign = business.campaigns?.[0];
  const content = business.coverUrl ? (
    <Image
      source={{ uri: resolveImageUrl(business.coverUrl) }}
      style={StyleSheet.absoluteFillObject}
      resizeMode="cover"
    />
  ) : (
    <LinearGradient
      colors={[a, b]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFillObject, { justifyContent: 'flex-end', padding: spacing[2] }]}
    >
      <Text style={styles.coverInitial}>{business.name.charAt(0)}</Text>
    </LinearGradient>
  );
  return (
    <View style={{ height, width: (width as any) ?? '100%', borderRadius: r, overflow: 'hidden', backgroundColor: a }}>
      {content}
      {campaign && (
        <View style={styles.coverCampaignBadge}>
          <Text style={styles.coverCampaignText} numberOfLines={1}>
            {campaign.discountType === 'PERCENTAGE' ? `%${campaign.discountValue}` : `${campaign.discountValue} TL`} indirim
          </Text>
        </View>
      )}
    </View>
  );
}

function Stars({ rating, count, size = 11 }: { rating: number; count?: number; size?: number }) {
  return (
    <View style={styles.starsRow}>
      <Feather name="star" size={size} color={colors.star} style={{ marginTop: -1 }} />
      <Text style={[styles.starsValue, { fontSize: size + 1 }]}>{rating.toFixed(1)}</Text>
      {count != null && count > 0 && <Text style={[styles.starsCount, { fontSize: size }]}>({count})</Text>}
    </View>
  );
}

function metaLine(b: Business): string {
  const loc = b.address?.district || b.address?.city || 'İstanbul';
  const cat = b.category?.name;
  return cat ? `${loc} · ${cat}` : loc;
}

export default function ExploreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const { coords, locationLabel } = useUserLocation();
  const apiHint = useMemo(() => getApiConnectionHint(), []);

  const { data: categoriesData, isError: categoriesError, refetch: refetchCategories } =
    useApiQuery<Category[]>(['categories'], '/api/categories');

  // Kategori kareleri admin sırasına (sortOrder) uyar — API sıralı döner. Görsel: slug haritası → iconUrl.
  const tiles = useMemo(() => {
    if (categoriesData && categoriesData.length) {
      return categoriesData
        .filter((c) => c.slug)
        .map((c) => ({ label: categoryLabel(c.slug, c.name), slug: c.slug, img: categoryImage(c.slug, c.iconUrl) }));
    }
    return CATEGORY_TILES.map((t) => ({ label: t.label, slug: t.slug, img: t.img as string | null }));
  }, [categoriesData]);

  const nearbyUrl = useMemo(() => {
    const p = new URLSearchParams({ limit: '8' });
    if (coords) {
      p.set('lat', String(coords.latitude));
      p.set('lng', String(coords.longitude));
      p.set('radius', '150');
    }
    if (selectedCategory !== 'all') p.set('category', selectedCategory);
    return `/api/businesses?${p.toString()}`;
  }, [coords, selectedCategory]);

  const {
    data: nearbyData,
    isLoading: nearbyLoading,
    isError: nearbyError,
    error: nearbyQueryError,
    refetch: refetchNearby,
  } = useApiQuery<BusinessListResponse>(['nearby', coords, selectedCategory], nearbyUrl);

  const {
    data: forYouData,
    isLoading: forYouLoading,
    isError: forYouError,
    refetch: refetchForYou,
  } = useApiQuery<BusinessListResponse>(['for-you'], '/api/businesses?limit=10');

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetchCategories(), refetchNearby(), refetchForYou()]);
    setRefreshing(false);
  }, [refetchCategories, refetchNearby, refetchForYou]);

  const nearby = nearbyData?.items ?? [];
  const forYou = forYouData?.items ?? [];
  const apiFailed = nearbyError || forYouError || categoriesError;

  // focusSearch token'ı: Ara sekmesi açılınca arama kutusu odaklanıp klavye
  // açılsın (tek dokunuş). Date.now ile her basışta efekt yeniden tetiklenir.
  const goSearch = () =>
    router.push({ pathname: '/(tabs)', params: { tab: 'search', focusSearch: String(Date.now()) } });
  const goFilteredSearch = () => router.push({
    pathname: '/(tabs)',
    params: {
      tab: 'search',
      category: selectedCategory,
      categoryFilterToken: String(Date.now()),
    },
  });
  const goLocationPicker = () =>
    router.push({ pathname: '/(tabs)', params: { tab: 'search', openLocation: String(Date.now()) } });
  const openBiz = (slug: string) => router.push(`/business/${slug}` as any);
  const tapCategory = (slug: string) =>
    setSelectedCategory((cur) => (cur === slug ? 'all' : slug));

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: spacing[10] }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {/* ── Header: logo + konum ── */}
        <View style={styles.header}>
          <RandvyLogo size={22} />
          <TouchableOpacity style={styles.locRow} activeOpacity={0.7} onPress={goLocationPicker}>
            <Feather name="map-pin" size={15} color={colors.primary} />
            <Text style={[styles.locText, { maxWidth: 200 }]} numberOfLines={1}>
              {locationLabel || 'Konum seç'}
            </Text>
            <Feather name="chevron-down" size={14} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>

        {/* ── Büyük başlık ── */}
        <Text style={styles.h1}>Bugün ne{'\n'}yaptırmak istersin?</Text>

        {/* ── Arama çubuğu (dokununca arama ekranı) ── */}
        <TouchableOpacity style={styles.searchBar} activeOpacity={0.7} onPress={goSearch}>
          <Feather name="search" size={18} color={colors.textTertiary} />
          <Text style={styles.searchPlaceholder}>Salon veya hizmet ara</Text>
        </TouchableOpacity>

        {/* ── Kategori kareleri (yatay kaydırmalı) ── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.catScroll}
          contentContainerStyle={styles.catRowContent}
        >
          {tiles.map((c) => {
            const on = selectedCategory === c.slug;
            return (
              <TouchableOpacity
                key={c.slug}
                style={styles.catItem}
                activeOpacity={0.8}
                onPress={() => tapCategory(c.slug)}
              >
                <View style={styles.catTile}>
                  {c.img ? (
                    <Image source={{ uri: c.img }} style={styles.catImg} resizeMode="cover" />
                  ) : (
                    <LinearGradient colors={TINTS[seedOf(c.slug)]} style={styles.catImg} />
                  )}
                  {on && <View style={styles.catTileSel} />}
                </View>
                <Text style={[styles.catLabel, on && { color: colors.primary }]} numberOfLines={2}>{c.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ── API hatası ── */}
        {apiFailed ? (
          <View style={styles.errorBox}>
            <Feather name="wifi-off" size={26} color={colors.error} />
            <Text style={styles.errorTitle}>Veriler yüklenemedi</Text>
            <Text style={styles.errorText}>
              API: {resolveApiBaseUrl()}
              {'\n'}
              {apiHint ?? 'pnpm dev ile sunucuyu başlat.'}
            </Text>
            {nearbyQueryError instanceof Error ? (
              <Text style={styles.errorDetail}>{nearbyQueryError.message}</Text>
            ) : null}
            <TouchableOpacity style={styles.retryBtn} onPress={() => void onRefresh()}>
              <Text style={styles.retryText}>Tekrar dene</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* ── Yakınında popüler (yatay) ── */}
        <SectionHead
          title={selectedCategory === 'all' ? 'Yakınında popüler' : 'Filtrelenmiş'}
          onAction={goFilteredSearch}
        />
        {nearbyLoading && !nearbyData ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing[6] }} />
        ) : nearby.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="map-pin" size={28} color={colors.textTertiary} />
            <Text style={styles.emptyText}>Bu kritere uygun işletme yok.</Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {nearby.map((b) => (
              <TouchableOpacity
                key={b.id}
                style={styles.popCard}
                activeOpacity={0.85}
                onPress={() => openBiz(b.slug)}
              >
                <CoverPhoto business={b} height={120} />
                <Text style={styles.popName} numberOfLines={1}>{b.name}</Text>
                <Text style={styles.popMeta} numberOfLines={1}>{metaLine(b)}</Text>
                <Stars rating={b.avgRating} count={b.reviewCount} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* ── Senin için (dikey) ── */}
        <SectionHead title="Senin için" onAction={goSearch} />
        <View style={styles.forYouWrap}>
          {forYouLoading && !forYouData ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing[5] }} />
          ) : (
            forYou.slice(0, 5).map((b) => (
              <TouchableOpacity
                key={b.id}
                style={styles.bizRow}
                activeOpacity={0.8}
                onPress={() => openBiz(b.slug)}
              >
                <CoverPhoto business={b} height={64} width={64} radius={16} />
                <View style={styles.bizRowBody}>
                  <Text style={styles.bizRowName} numberOfLines={1}>{b.name}</Text>
                  <Text style={styles.bizRowMeta} numberOfLines={1}>{metaLine(b)}</Text>
                  <Stars rating={b.avgRating} count={b.reviewCount} />
                </View>
                <Feather name="chevron-right" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function categoryLabel(slug?: string | null, name?: string | null) {
  if (slug === 'tirnak-bakimi') return 'Tırnak Salonu';
  return name ?? '';
}

function categoryImage(slug?: string | null, iconUrl?: string | null) {
  const adminImage = iconUrl?.trim();
  if (adminImage) return adminImage;
  return slug ? CAT_IMG[slug] ?? null : null;
}

function SectionHead({ title, action = 'Tümü', onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <TouchableOpacity onPress={onAction}>
        <Text style={styles.sectionAction}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },

  header: {
    paddingHorizontal: spacing[5],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  locText: { fontSize: 13, fontWeight: fontWeight.semibold, color: colors.textSecondary },

  h1: {
    paddingHorizontal: spacing[5],
    fontSize: 26,
    fontWeight: fontWeight.extrabold,
    letterSpacing: -0.7,
    color: colors.textPrimary,
    lineHeight: 31,
    marginTop: 18,
    marginBottom: 14,
  },

  searchBar: {
    marginHorizontal: spacing[5],
    height: 50,
    paddingHorizontal: spacing[4],
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchPlaceholder: { color: colors.textTertiary, fontSize: 15 },

  catScroll: {
    marginTop: 20,
  },
  catRowContent: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: spacing[5],
  },
  catItem: { width: 78, alignItems: 'center', gap: 8 },
  catTile: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 18,
    backgroundColor: colors.accentLight,
    overflow: 'hidden',
  },
  catImg: { width: '100%', height: '100%' },
  catTileSel: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: colors.primary,
    backgroundColor: 'rgba(12,138,92,0.18)',
  },
  catLabel: { fontSize: 11.5, fontWeight: fontWeight.semibold, color: colors.textSecondary, textAlign: 'center', lineHeight: 14, width: '100%' },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[5],
    paddingTop: 22,
    paddingBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: fontWeight.extrabold, letterSpacing: -0.4, color: colors.textPrimary },
  sectionAction: { fontSize: 13, fontWeight: fontWeight.semibold, color: colors.primary },

  hScroll: { paddingHorizontal: spacing[5], gap: 14, paddingBottom: 4 },
  popCard: { width: 190 },
  popName: { fontWeight: fontWeight.bold, fontSize: 14.5, color: colors.textPrimary, marginTop: 10, marginBottom: 2 },
  popMeta: { fontSize: 12, color: colors.textTertiary, marginBottom: 6 },

  forYouWrap: { paddingHorizontal: spacing[5], gap: 12 },
  bizRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  bizRowBody: { flex: 1, minWidth: 0 },
  bizRowName: { fontWeight: fontWeight.bold, fontSize: 14.5, color: colors.textPrimary, marginBottom: 3 },
  bizRowMeta: { fontSize: 12, color: colors.textTertiary, marginBottom: 5 },

  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  starsValue: { fontWeight: fontWeight.bold, color: colors.textPrimary },
  starsCount: { color: colors.textTertiary },

  coverInitial: { color: 'rgba(255,255,255,0.92)', fontWeight: fontWeight.bold, fontSize: 18 },
  coverCampaignBadge: {
    position: 'absolute',
    right: spacing[2],
    top: spacing[2],
    maxWidth: '78%',
    backgroundColor: '#E11D48',
    borderRadius: radius.full,
    paddingHorizontal: spacing[2],
    paddingVertical: 4,
  },
  coverCampaignText: { color: colors.white, fontSize: 10.5, fontWeight: fontWeight.bold },

  empty: { alignItems: 'center', paddingVertical: spacing[8], paddingHorizontal: spacing[5], gap: spacing[2] },
  emptyText: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },

  errorBox: { margin: spacing[5], padding: spacing[4], backgroundColor: '#FEF2F2', borderRadius: radius.lg, alignItems: 'center' },
  errorTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.error, marginTop: spacing[2] },
  errorText: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', marginTop: spacing[2], lineHeight: 20 },
  errorDetail: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[2], textAlign: 'center' },
  retryBtn: { marginTop: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2], backgroundColor: colors.primary, borderRadius: radius.full },
  retryText: { color: colors.white, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
});
