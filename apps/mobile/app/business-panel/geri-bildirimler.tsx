/**
 * Müşteri Geri Bildirimleri
 *
 * İşletmeye bırakılan yorumlar, tarihe göre yeniden eskiye. Sayfalama ile
 * yüklenir; yüksek yorum sayısında ekran tamamını çekmez.
 */
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { format, differenceInDays } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { StarRating } from '@/components/ui/StarRating';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { DATE_PRESETS, type DatePresetKey, presetRange } from '@/utils/date-presets';

interface Feedback {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  customerName: string;
  staffName: string | null;
  serviceName: string | null;
  ownerReply: string | null;
}

const PAGE_SIZE = 20;

export default function GeriBildirimlerScreen() {
  const { businessId } = useOwnedBusiness();
  const [preset, setPreset] = useState<DatePresetKey>('last30');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Feedback[]>([]);
  const range = useMemo(() => presetRange(preset), [preset]);

  const { data, isLoading, error, refetch, isRefetching } = useApiQuery<{
    items: Feedback[];
    total: number;
    hasMore: boolean;
    averageRating: number | null;
  }>(
    ['biz-feedback', businessId, range.from, range.to, offset],
    `/api/businesses/${businessId}/feedback?from=${range.from}&to=${range.to}&limit=${PAGE_SIZE}&offset=${offset}`,
    { enabled: !!businessId },
  );

  // Sayfa değiştikçe biriktir; filtre değişince baştan başla.
  const visible = useMemo(() => {
    if (offset === 0) return data?.items ?? [];
    return [...items, ...(data?.items ?? [])];
  }, [data?.items, offset, items]);

  const changePreset = (key: DatePresetKey) => {
    setPreset(key);
    setOffset(0);
    setItems([]);
  };

  const loadMore = () => {
    if (!data?.hasMore || isRefetching) return;
    setItems(visible);
    setOffset(offset + PAGE_SIZE);
  };

  if (isLoading && offset === 0) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Müşteri Geri Bildirimleri" />

      <View style={s.presetRow}>
        {DATE_PRESETS.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[s.preset, preset === item.key && s.presetActive]}
            onPress={() => changePreset(item.key)}
          >
            <Text style={[s.presetText, preset === item.key && s.presetTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {data ? (
        <View style={s.summary}>
          <Text style={s.summaryValue}>
            {data.averageRating != null ? data.averageRating.toFixed(1) : '—'}
          </Text>
          <View>
            <StarRating value={Math.round(data.averageRating ?? 0)} size={14} readonly />
            <Text style={s.summaryHint}>{data.total} yorum</Text>
          </View>
        </View>
      ) : null}

      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { setOffset(0); setItems([]); void refetch(); }}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={loadMore}
        ListEmptyComponent={
          error ? (
            <View style={s.empty}>
              <Feather name="alert-circle" size={36} color={colors.error} />
              <Text style={s.emptyText}>Yorumlar yüklenemedi</Text>
              <TouchableOpacity onPress={() => void refetch()}>
                <Text style={s.emptyAction}>Tekrar dene</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={s.empty}>
              <Feather name="message-square" size={36} color={colors.textTertiary} />
              <Text style={s.emptyText}>Bu tarih aralığında yorum yok</Text>
            </View>
          )
        }
        ListFooterComponent={
          data?.hasMore ? (
            <TouchableOpacity style={s.more} onPress={loadMore}>
              <Text style={s.moreText}>Daha fazla göster</Text>
            </TouchableOpacity>
          ) : null
        }
        renderItem={({ item }) => {
          // Son 7 gün içindeki yorumlar "yeni" olarak işaretlenir.
          const isNew = differenceInDays(new Date(), new Date(item.createdAt)) <= 7;
          return (
            <View style={[s.card, isNew && s.cardNew]}>
              <View style={s.cardHead}>
                <StarRating value={item.rating} size={14} readonly />
                {isNew && <Text style={s.newTag}>YENİ</Text>}
                <Text style={s.date}>
                  {format(new Date(item.createdAt), 'd MMM yyyy', { locale: tr })}
                </Text>
              </View>

              {item.comment ? (
                <Text style={s.comment}>{item.comment}</Text>
              ) : (
                <Text style={s.noComment}>Yorum yazılmadı, yalnızca puan verildi.</Text>
              )}

              <Text style={s.meta}>
                {item.customerName}
                {item.serviceName ? ` · ${item.serviceName}` : ''}
                {item.staffName ? ` · ${item.staffName}` : ''}
              </Text>

              {item.ownerReply ? (
                <View style={s.reply}>
                  <Text style={s.replyLabel}>Yanıtınız</Text>
                  <Text style={s.replyText}>{item.ownerReply}</Text>
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], paddingHorizontal: spacing[4] },
  preset: {
    paddingHorizontal: spacing[3], paddingVertical: 6, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  presetActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  presetText: { fontSize: fontSize.xs, color: colors.textSecondary },
  presetTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },
  summary: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    margin: spacing[4], padding: spacing[4], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  summaryValue: { fontSize: 32, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  summaryHint: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 4 },
  list: { paddingHorizontal: spacing[4], paddingBottom: spacing[10] },
  card: {
    padding: spacing[3], marginBottom: spacing[2], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  cardNew: { borderColor: colors.primary + '66' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  newTag: {
    fontSize: 9, fontWeight: fontWeight.bold as any, color: colors.primary,
    backgroundColor: colors.primaryLight + '40',
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full,
  },
  date: { fontSize: fontSize.xs, color: colors.textTertiary, marginLeft: 'auto' },
  comment: { fontSize: fontSize.sm, color: colors.textPrimary, marginTop: spacing[2], lineHeight: 20 },
  noComment: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[2], fontStyle: 'italic' },
  meta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: spacing[2] },
  reply: {
    marginTop: spacing[2], padding: spacing[2], borderRadius: radius.md,
    backgroundColor: colors.surfaceVariant,
  },
  replyLabel: { fontSize: 10, color: colors.textTertiary, fontWeight: fontWeight.bold as any },
  replyText: { fontSize: fontSize.xs, color: colors.textPrimary, marginTop: 2 },
  empty: { alignItems: 'center', gap: spacing[2], paddingVertical: spacing[10] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyAction: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  more: { alignItems: 'center', paddingVertical: spacing[4] },
  moreText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
});
