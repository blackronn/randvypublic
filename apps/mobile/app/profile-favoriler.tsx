import {
  FlatList,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api';
import { Button } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { resolveImageUrl } from '@/utils/resolve-url';

interface FavoriteBusiness {
  id: string;
  name: string;
  slug: string;
  avatarUrl?: string;
  avgRating: number;
  reviewCount: number;
  category?: { name: string };
  address?: { city: string; district?: string };
}

function Stars({ rating }: { rating: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Feather key={i} name="star" size={11} color={i <= rating ? '#f59e0b' : colors.border} />
      ))}
    </View>
  );
}

export default function FavorilerScreen() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data, isLoading } = useApiQuery<FavoriteBusiness[]>(['my-favorites'], '/api/favorites');

  const handleUnfavorite = async (id: string, name: string) => {
    try {
      await api.delete(`/api/favorites/${id}`);
      void qc.invalidateQueries({ queryKey: ['my-favorites'] });
      Toast.show({ type: 'info', text1: `${name} favorilerden çıkarıldı` });
    } catch {
      Toast.show({ type: 'error', text1: 'Hata oluştu' });
    }
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Favorilerim</Text>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={s.empty}><Text style={s.loadingText}>Yükleniyor...</Text></View>
      ) : !data?.length ? (
        <View style={s.empty}>
          <Feather name="heart" size={40} color={colors.textTertiary} />
          <Text style={s.emptyText}>Favori işletmeniz yok</Text>
          <Button title="İşletme Keşfet" variant="primary" onPress={() => router.push({ pathname: '/(tabs)', params: { tab: 'search' } })} />
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          renderItem={({ item }) => (
            <TouchableOpacity style={s.card} onPress={() => router.push(`/business/${item.slug}`)}>
              {item.avatarUrl ? (
                <Image source={{ uri: resolveImageUrl(item.avatarUrl) }} style={s.avatar} />
              ) : (
                <View style={[s.avatar, { backgroundColor: colors.primary + '22', alignItems: 'center', justifyContent: 'center' }]}>
                  <Feather name="briefcase" size={20} color={colors.primary} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                {item.category?.name && <Text style={s.category}>{item.category.name}</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  <Stars rating={Math.round(item.avgRating)} />
                  <Text style={s.rating}>{item.avgRating.toFixed(1)} ({item.reviewCount})</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => handleUnfavorite(item.id, item.name)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Feather name="heart" size={22} color="#ef4444" />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[5], paddingVertical: spacing[3],
    backgroundColor: colors.white,
    borderBottomWidth: 1, borderBottomColor: colors.border + '50',
  },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  list: { padding: spacing[4], paddingBottom: 60 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[2],
    borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  avatar: { width: 52, height: 52, borderRadius: radius.lg },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  category: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  rating: { fontSize: 11, color: colors.textTertiary },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[3] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  loadingText: { fontSize: fontSize.sm, color: colors.textTertiary },
});
