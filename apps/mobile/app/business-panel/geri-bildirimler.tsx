/**
 * Müşteri Geri Bildirimleri
 *
 * İşletmeye bırakılan yorumlar, tarihe göre yeniden eskiye. Sayfalama ile
 * yüklenir; yüksek yorum sayısında ekran tamamını çekmez.
 */
import { useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { format, differenceInDays } from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api';
import { getApiError } from '@/utils/api-error';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { StarRating } from '@/components/ui/StarRating';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { DateRangeFilter, initialRange, type DateRangeValue } from '@/components/DateRangeFilter';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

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

function GeriBildirimlerScreen() {
  const { businessId } = useOwnedBusiness();
  // Yorumu GORMEK ile yorumu YANITLAMAK ayri anahtarlar.
  const canReply = useMyPermissions().has(PERM.REVIEWS_REPLY);
  const [range, setRange] = useState<DateRangeValue>(() => initialRange('last30'));
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Feedback[]>([]);
  const [replyTarget, setReplyTarget] = useState<Feedback | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySaving, setReplySaving] = useState(false);
  // Yanit kaydedildiginde listeyi bastan cekmek sayfalamayi sifirlardi;
  // gonderilen yanit yerel olarak karta bindirilir.
  const [sentReplies, setSentReplies] = useState<Record<string, string>>({});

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

  // Filtre degisince sayfalama bastan baslar; birikmis liste temizlenir.
  const changeRange = (next: DateRangeValue) => {
    setRange(next);
    setOffset(0);
    setItems([]);
  };

  const loadMore = () => {
    if (!data?.hasMore || isRefetching) return;
    setItems(visible);
    setOffset(offset + PAGE_SIZE);
  };

  const openReply = (item: Feedback) => {
    setReplyTarget(item);
    setReplyText('');
  };

  const submitReply = async () => {
    const target = replyTarget;
    const text = replyText.trim();
    if (!target || !text || replySaving) return;

    setReplySaving(true);
    try {
      await api.put(`/api/reviews/${target.id}/reply`, { reply: text });
      setSentReplies((current) => ({ ...current, [target.id]: text }));
      setReplyTarget(null);
      setReplyText('');
      Toast.show({ type: 'success', text1: 'Yanıtınız yayınlandı' });
    } catch (error) {
      Toast.show({ type: 'error', text1: getApiError(error).message });
    } finally {
      setReplySaving(false);
    }
  };

  if (isLoading && offset === 0) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Müşteri Geri Bildirimleri" />

      <DateRangeFilter value={range} onChange={changeRange} />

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

              {(() => {
                const reply = item.ownerReply ?? sentReplies[item.id] ?? null;
                if (reply) {
                  return (
                    <View style={s.reply}>
                      <Text style={s.replyLabel}>Yanıtınız</Text>
                      <Text style={s.replyText}>{reply}</Text>
                    </View>
                  );
                }
                // Yanit yalnizca isletme sahibinde: API tarafi da personeli reddediyor.
                if (!canReply) return null;
                return (
                  <TouchableOpacity style={s.replyBtn} onPress={() => openReply(item)}>
                    <Feather name="corner-up-left" size={14} color={colors.primary} />
                    <Text style={s.replyBtnText}>Yanıtla</Text>
                  </TouchableOpacity>
                );
              })()}
            </View>
          );
        }}
      />

      <Modal
        visible={replyTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setReplyTarget(null)}
      >
        <KeyboardAvoidingView
          style={s.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={() => setReplyTarget(null)} />
          <View style={s.sheet}>
            <View style={s.sheetHeader}>
              <Text style={s.sheetTitle}>Yoruma yanıt ver</Text>
              <TouchableOpacity onPress={() => setReplyTarget(null)}>
                <Feather name="x" size={21} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {replyTarget?.comment ? (
              <Text style={s.quoted}>“{replyTarget.comment}”</Text>
            ) : null}

            <TextInput
              style={s.replyInput}
              value={replyText}
              onChangeText={setReplyText}
              multiline
              maxLength={500}
              placeholder="Yanıtınız müşterilere açık şekilde görünecek."
              placeholderTextColor={colors.textTertiary}
            />
            <Text style={s.counter}>{replyText.trim().length}/500</Text>
            {/* Yanit bir kez verilir ve sonradan degistirilemez; API ikinci denemeyi reddediyor. */}
            <Text style={s.warn}>Yanıt gönderildikten sonra değiştirilemez.</Text>

            <TouchableOpacity
              style={[s.saveBtn, (!replyText.trim() || replySaving) && { opacity: 0.55 }]}
              onPress={() => void submitReply()}
              disabled={!replyText.trim() || replySaving}
            >
              <Text style={s.saveText}>{replySaving ? 'Gönderiliyor...' : 'Yanıtı Gönder'}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  replyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    marginTop: spacing[2], paddingVertical: 7, paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary + '55',
  },
  replyBtnText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold as any, color: colors.primary },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,.45)' },
  sheet: {
    maxHeight: '92%', backgroundColor: colors.white,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: spacing[5], paddingBottom: spacing[8],
  },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing[4],
  },
  sheetTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  quoted: {
    fontSize: fontSize.xs, color: colors.textSecondary, fontStyle: 'italic',
    marginBottom: spacing[3], lineHeight: 18,
  },
  replyInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.background, paddingHorizontal: spacing[3], paddingVertical: 11,
    fontSize: fontSize.sm, color: colors.textPrimary, minHeight: 96, textAlignVertical: 'top',
  },
  counter: { marginTop: 6, fontSize: 11, color: colors.textTertiary, textAlign: 'right' },
  warn: { marginTop: 2, fontSize: 11, color: colors.textTertiary },
  saveBtn: {
    marginTop: spacing[5], backgroundColor: colors.primary,
    borderRadius: radius.md, alignItems: 'center', paddingVertical: 14,
  },
  saveText: { color: colors.white, fontSize: fontSize.sm, fontWeight: fontWeight.bold as any },
  empty: { alignItems: 'center', gap: spacing[2], paddingVertical: spacing[10] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyAction: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  more: { alignItems: 'center', paddingVertical: spacing[4] },
  moreText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(GeriBildirimlerScreen, {
  any: [PERM.REVIEWS_VIEW],
  title: 'Geri Bildirimler',
});
