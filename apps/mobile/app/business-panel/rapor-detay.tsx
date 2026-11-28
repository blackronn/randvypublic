/**
 * Gelir Raporu > Kart Detayları
 *
 * Rapor ekranındaki özet kartlarına dokununca açılır ve o rakamı oluşturan
 * kayıtları listeler:
 *  - `completed`    : tamamlanan randevular
 *  - `newCustomers` : ilk tamamlanmış randevusu bu döneme düşen müşteriler
 *  - `cancelled`    : iptal edilen randevular
 *
 * Üç tür de aynı rapor uç noktasından beslenir; böylece listelenen kayıt sayısı
 * kartta yazan rakamla daima birebir aynıdır.
 *
 * Tamamlanan randevular ayrı bir alan olarak gönderilmez: `byCustomer` içindeki
 * kalemler düzleştirilerek elde edilir — aynı veriyi iki kez taşımamak için.
 */
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { EarningsHiddenScreen } from '@/components/EarningsHiddenScreen';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { ReportData } from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';

type DetailKind = 'completed' | 'newCustomers' | 'cancelled';

const TITLE: Record<DetailKind, string> = {
  completed: 'Tamamlanan Randevular',
  newCustomers: 'Yeni Müşteriler',
  cancelled: 'İptal Edilen Randevular',
};

const PERIOD_LABEL: Record<string, string> = {
  today: 'Bugün',
  week: 'Bu Hafta',
  month: 'Bu Ay',
};

function money(value: number): string {
  return `₺${value.toLocaleString('tr-TR')}`;
}

function toKind(value: unknown): DetailKind {
  return value === 'completed' || value === 'newCustomers' || value === 'cancelled'
    ? value
    : 'completed';
}

/** Listede gosterilecek ortak satir sekli. */
interface DetailRow {
  id: string;
  title: string;
  meta: string;
  amount: number | null;
  badge?: string;
}

function RaporDetayScreen() {
  const { businessId, showEarnings } = useOwnedBusiness();
  const params = useLocalSearchParams<{
    kind?: string;
    from?: string;
    to?: string;
    period?: string;
  }>();
  const kind = toKind(params.kind);
  const from = params.from ?? '';
  const to = params.to ?? '';
  const [query, setQuery] = useState('');

  const { data: report, isLoading, refetch, isRefetching } = useApiQuery<ReportData>(
    ['biz-report-detail', businessId, from, to],
    `/api/businesses/${businessId}/reports?from=${from}&to=${to}`,
    { enabled: !!businessId && !!from && !!to },
  );

  const rows = useMemo<DetailRow[]>(() => {
    if (!report) return [];

    if (kind === 'completed') {
      // byCustomer kalemleri duzlestirilir; musteri adi ust satirdan gelir.
      return (report.byCustomer ?? [])
        .flatMap((customer) =>
          customer.items.map((item) => ({
            id: item.id,
            title: customer.name,
            meta: `${item.service}${item.staff ? ` · ${item.staff}` : ''}\n${format(new Date(item.date), 'd MMM yyyy, HH:mm', { locale: tr })}`,
            amount: item.amount,
            sortKey: new Date(item.date).getTime(),
          })),
        )
        .sort((a, b) => b.sortKey - a.sortKey)
        .map(({ sortKey: _sortKey, ...row }) => row);
    }

    if (kind === 'newCustomers') {
      return (report.newCustomerList ?? []).map((customer) => ({
        id: customer.id,
        title: customer.name,
        meta: `İlk randevu: ${format(new Date(customer.firstVisitAt), 'd MMM yyyy', { locale: tr })}\n${customer.count} randevu${customer.phone ? ` · ${customer.phone}` : ''}`,
        amount: customer.revenue,
      }));
    }

    return (report.cancelledList ?? []).map((appointment) => ({
      id: appointment.id,
      title: appointment.customer,
      meta: `${appointment.service}${appointment.staff ? ` · ${appointment.staff}` : ''}\n${format(new Date(appointment.date), 'd MMM yyyy, HH:mm', { locale: tr })}${appointment.reason ? `\nSebep: ${appointment.reason}` : ''}`,
      amount: appointment.amount,
      badge: appointment.byBusiness ? 'İşletme iptali' : 'Müşteri iptali',
    }));
  }, [report, kind]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.title.toLocaleLowerCase('tr-TR').includes(needle)
        || row.meta.toLocaleLowerCase('tr-TR').includes(needle),
    );
  }, [rows, query]);

  /**
   * Sunucu bu alani hic dondurmuyor ama kartta rakam var: eski surum bir API'ye
   * baglaniliyor demektir. "Kayit yok" demek yaniltici olurdu.
   */
  const unsupported = !!report && rows.length === 0 && (
    kind === 'completed'
      ? report.byCustomer === undefined && report.summary.completedAppointments > 0
      : kind === 'newCustomers'
        ? report.newCustomerList === undefined && report.summary.newCustomers > 0
        : report.cancelledList === undefined && report.summary.cancelledAppointments > 0
  );

  const periodLabel = PERIOD_LABEL[params.period ?? ''] ?? '';
  const totalAmount = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);

  if (!showEarnings) return <EarningsHiddenScreen title={TITLE[kind]} />;
  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title={TITLE[kind]} />

      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.totalCard}>
          <Text style={s.totalValue}>{rows.length}</Text>
          <Text style={s.totalLabel}>
            {kind === 'newCustomers' ? 'yeni müşteri' : 'randevu'}
            {periodLabel ? ` · ${periodLabel}` : ''}
          </Text>
          {/* Iptallerde tutar "kaybedilen ciro" anlamina gelir, gelire eklenmez. */}
          <Text style={s.totalSub}>
            {kind === 'cancelled' ? 'İptal tutarı: ' : 'Toplam: '}
            {money(totalAmount)}
          </Text>
        </View>

        {rows.length > 0 && (
          <View style={s.searchWrap}>
            <Feather name="search" size={15} color={colors.textTertiary} />
            <TextInput
              style={s.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Ara"
              placeholderTextColor={colors.textTertiary}
            />
          </View>
        )}

        {visible.map((row) => (
          <View key={row.id} style={s.row}>
            <View style={s.rowMain}>
              <Text style={s.rowTitle} numberOfLines={1}>{row.title}</Text>
              <Text style={s.rowMeta}>{row.meta}</Text>
              {row.badge && (
                <View style={s.badge}>
                  <Text style={s.badgeText}>{row.badge}</Text>
                </View>
              )}
            </View>
            {row.amount !== null && (
              <Text style={[s.rowAmount, kind === 'cancelled' && s.rowAmountMuted]}>
                {money(row.amount)}
              </Text>
            )}
          </View>
        ))}

        {visible.length === 0 && (
          <View style={s.empty}>
            <Feather
              name={unsupported ? 'refresh-cw' : 'inbox'}
              size={32}
              color={colors.textTertiary}
            />
            <Text style={s.emptyText}>
              {unsupported
                ? 'Bu döküm için sunucunun güncellenmesi gerekiyor.'
                : query.trim()
                  ? 'Aramaya uyan kayıt yok'
                  : 'Bu dönemde kayıt yok'}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing[4], gap: spacing[3], paddingBottom: spacing[10] },

  totalCard: {
    padding: spacing[5], borderRadius: radius.lg, alignItems: 'center',
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  totalValue: { fontSize: 30, fontWeight: fontWeight.bold, color: colors.primary },
  totalLabel: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  totalSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, padding: 0 },

  row: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3],
    padding: spacing[3], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: {
    fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary,
  },
  rowMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 2, lineHeight: 16 },
  badge: {
    alignSelf: 'flex-start', marginTop: 6,
    paddingHorizontal: spacing[2], paddingVertical: 2,
    borderRadius: radius.full, backgroundColor: colors.border + '55',
  },
  badgeText: { fontSize: 10, color: colors.textSecondary },
  rowAmount: {
    fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary,
  },
  rowAmountMuted: { color: colors.textTertiary, textDecorationLine: 'line-through' },

  empty: { alignItems: 'center', paddingVertical: spacing[8], gap: spacing[2] },
  emptyText: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(RaporDetayScreen, {
  any: [PERM.REPORTS_VIEW_OWN],
  title: 'Rapor Detayı',
});
