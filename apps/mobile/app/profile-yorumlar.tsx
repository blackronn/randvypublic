import {
  Alert,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { useApiQuery } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

interface MyReview {
  id: string;
  rating: number;
  comment?: string;
  createdAt: string;
  business: { name: string };
}

function Stars({ rating }: { rating: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Feather key={i} name="star" size={12} color={i <= rating ? '#f59e0b' : colors.border} />
      ))}
    </View>
  );
}

export default function YorumlarScreen() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data, isLoading } = useApiQuery<MyReview[]>(
    ['my-reviews', user?.id],
    '/api/reviews/my',
    { enabled: !!user },
  );

  const handleDelete = (reviewId: string) => {
    Alert.alert('Yorumu Sil', 'Bu yorumu silmek istediğinize emin misiniz?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/reviews/${reviewId}`);
            void qc.invalidateQueries({ queryKey: ['my-reviews', user?.id] });
            Toast.show({ type: 'success', text1: 'Yorum silindi' });
          } catch {
            Toast.show({ type: 'error', text1: 'Silinemedi' });
          }
        },
      },
    ]);
  };

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Yorumlarım</Text>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={s.empty}><Text style={s.loadingText}>Yükleniyor...</Text></View>
      ) : !data?.length ? (
        <View style={s.empty}>
          <Feather name="star" size={40} color={colors.textTertiary} />
          <Text style={s.emptyText}>Henüz yorum yazmadınız</Text>
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          renderItem={({ item }) => (
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={s.biz}>{item.business.name}</Text>
                  <View style={{ marginTop: 4 }}>
                    <Stars rating={item.rating} />
                  </View>
                </View>
                <TouchableOpacity onPress={() => handleDelete(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Feather name="trash-2" size={16} color={colors.error + 'aa'} />
                </TouchableOpacity>
              </View>
              {item.comment && <Text style={s.comment}>{item.comment}</Text>}
              <Text style={s.date}>{format(new Date(item.createdAt), 'd MMM yyyy', { locale: tr })}</Text>
            </View>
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
    backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing[3], marginBottom: spacing[2],
    borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing[2] },
  biz: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  comment: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, marginBottom: 6 },
  date: { fontSize: 11, color: colors.textTertiary },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[3] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  loadingText: { fontSize: fontSize.sm, color: colors.textTertiary },
});
