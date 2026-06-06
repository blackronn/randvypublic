/**
 * Tam ekran harita: tüm aktif işletmeler marker olarak.
 * Ana ekrandaki arama satırının yanındaki harita ikonundan açılır.
 */
import { useMemo } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import MapView, { Marker, Callout, PROVIDER_DEFAULT } from 'react-native-maps';
import { Feather } from '@expo/vector-icons';
import { useApiQuery } from '@/hooks/useApi';
import { useUserLocation } from '@/hooks/useUserLocation';
import { OSMTileLayer, OSM_ATTRIBUTION } from '@/components/maps/OSMTileLayer';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface Business {
  id: string;
  name: string;
  slug: string;
  avatarUrl?: string | null;
  category?: { id: string; name: string; slug: string } | null;
  address?: { city: string; district?: string; latitude?: number; longitude?: number } | null;
  avgRating: number;
  reviewCount: number;
}

export default function MapScreen() {
  const router = useRouter();
  const { coords } = useUserLocation();

  const { data, isLoading, error, refetch } = useApiQuery<{ items: Business[] }>(
    ['businesses-for-map'],
    `/api/businesses?limit=500`,
  );

  if (error) {
    console.error('[map] API error:', error);
  }

  const businesses = useMemo(
    () =>
      (data?.items ?? []).filter(
        (b) =>
          typeof b.address?.latitude === 'number' &&
          typeof b.address?.longitude === 'number',
      ),
    [data],
  );

  const initialRegion = useMemo(() => {
    if (coords) {
      return {
        latitude: coords.latitude,
        longitude: coords.longitude,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      };
    }
    if (businesses.length > 0) {
      return {
        latitude: businesses[0]!.address!.latitude!,
        longitude: businesses[0]!.address!.longitude!,
        latitudeDelta: 0.1,
        longitudeDelta: 0.1,
      };
    }
    // Türkiye merkezi
    return { latitude: 39.9334, longitude: 32.8597, latitudeDelta: 5, longitudeDelta: 5 };
  }, [coords, businesses]);

  return (
    <View style={s.root}>
      <SafeAreaView edges={['top']} style={s.headerSafe}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={12}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Haritada İşletmeler</Text>
            <Text style={s.sub}>
              {isLoading
                ? 'Yükleniyor…'
                : `${businesses.length} işletme haritada gösteriliyor`}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push({ pathname: '/(tabs)', params: { tab: 'search' } })}
            style={s.searchBtn}
            hitSlop={12}
          >
            <Feather name="list" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {isLoading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={s.center}>
          <Feather name="wifi-off" size={40} color={colors.error} />
          <Text style={s.emptyText}>Veri yüklenemedi</Text>
          <Text style={[s.emptyText, { fontSize: 11 }]}>
            {(error as any)?.message ?? 'Sunucuya bağlanılamadı'}
          </Text>
          <TouchableOpacity onPress={() => void refetch()} style={s.retryBtn}>
            <Text style={s.retryText}>Tekrar dene</Text>
          </TouchableOpacity>
        </View>
      ) : businesses.length === 0 ? (
        <View style={s.center}>
          <Feather name="map-pin" size={40} color={colors.textTertiary} />
          <Text style={s.emptyText}>Haritada gösterilecek işletme bulunamadı</Text>
        </View>
      ) : (
        <MapView
          provider={PROVIDER_DEFAULT}
          style={{ flex: 1 }}
          initialRegion={initialRegion}
          showsUserLocation
          showsMyLocationButton
        >
          <OSMTileLayer />
          {businesses.map((b) => (
            <Marker
              key={b.id}
              coordinate={{
                latitude: b.address!.latitude!,
                longitude: b.address!.longitude!,
              }}
              onCalloutPress={() => router.push(`/business/${b.slug}` as any)}
            >
              <View style={s.marker}>
                <Feather name="scissors" size={14} color={colors.white} />
              </View>
              <Callout tooltip>
                <View style={s.callout}>
                  <Text style={s.calloutName} numberOfLines={1}>
                    {b.name}
                  </Text>
                  {b.avgRating > 0 && (
                    <Text style={s.calloutMeta}>
                      ⭐ {b.avgRating.toFixed(1)} ({b.reviewCount} yorum)
                    </Text>
                  )}
                  {b.address?.city && (
                    <Text style={s.calloutAddr}>
                      {b.address.district ? `${b.address.district}, ` : ''}
                      {b.address.city}
                    </Text>
                  )}
                  <Text style={s.calloutAction}>Görüntülemek için dokun →</Text>
                </View>
              </Callout>
            </Marker>
          ))}
        </MapView>
      )}

      {/* OSM attribution — telif zorunlu */}
      {!isLoading && !error && businesses.length > 0 && (
        <View style={s.osmBadge}>
          <Text style={s.osmBadgeText}>{OSM_ATTRIBUTION}</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  headerSafe: { backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    paddingBottom: spacing[2],
    gap: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '30',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  backBtn: { padding: 6 },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  sub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 1 },
  searchBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary + '12',
    alignItems: 'center',
    justifyContent: 'center',
  },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[2], padding: spacing[5] },
  emptyText: { color: colors.textTertiary, fontSize: fontSize.sm, textAlign: 'center' },

  // OSM attribution badge — sağ altta
  osmBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  osmBadgeText: { fontSize: 9, color: '#374151' },
  retryBtn: {
    marginTop: spacing[3],
    backgroundColor: colors.primary,
    paddingHorizontal: spacing[4],
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  retryText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },

  marker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.white,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
      android: { elevation: 5 },
    }),
  },
  callout: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: spacing[2],
    minWidth: 200,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 6 },
      android: { elevation: 4 },
    }),
  },
  calloutName: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },
  calloutMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 3 },
  calloutAddr: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  calloutAction: { fontSize: 11, color: colors.primary, fontWeight: fontWeight.semibold, marginTop: 6 },
});
