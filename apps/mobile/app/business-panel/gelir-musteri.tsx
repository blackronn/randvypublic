/**
 * Gelir Raporu > Müşteriye Göre Gelir
 *
 * Gelir Raporu'ndaki "Toplam Gelir" kartına dokununca açılır ve o dönemde
 * hangi müşteriden ne kadar gelir elde edildiğini gösterir.
 *
 * Tutarlar rapor ekranıyla AYNI temelden gelir (tamamlanan randevular), bu
 * yüzden satırların toplamı üstte yazan toplam gelire birebir eşittir. Kasa
 * raporundaki tahsilat bazlı gelirle karıştırılmamalı: burada tahsil edilip
 * edilmediğine bakılmaksızın tamamlanan randevuların tutarı listelenir.
 *
 * Yetki sunucuda: personel yalnızca kendi randevularının kırılımını görür.
 */
import { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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

const PERIOD_LABEL: Record<string, string> = {
  today: 'Bugün',
  week: 'Bu Hafta',
  month: 'Bu Ay',
};

function money(value: number): string {
  return `₺${value.toLocaleString('tr-TR')}`;
}

function GelirMusteriScreen() {
  const { businessId, showEarnings } = useOwnedBusiness();
  const params = useLocalSearchParams<{ from?: string; to?: string; period?: string }>();
  const from = params.from ?? '';
  const to = params.to ?? '';
  const [query, setQuery] = useState('');
  /** Dokumu acik olan musteri satiri; ayni anda tek satir acik kalir. */
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const { data: report, isLoading, refetch, isRefetching } = useApiQuery<ReportData>(
    ['biz-report-by-customer', businessId, from, to],
    `/api/businesses/${businessId}/reports?from=${from}&to=${to}`,
    { enabled: !!businessId && !!from && !!to },
  );

  const customers = useMemo(() => {
    const rows = report?.byCustomer ?? [];
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.name.toLocaleLowerCase('tr-TR').includes(needle)
        || (row.phone ?? '').includes(needle),
    );
  }, [report?.byCustomer, query]);

  const totalRevenue = report?.summary.totalRevenue ?? 0;
  const periodLabel = PERIOD_LABEL[params.period ?? ''] ?? '';
  // Cubuklar en cok gelir getiren musteriye gore olceklenir (rapor ekranindaki
  // BarRow ile ayni davranis); yanindaki yuzde ise toplam icindeki paydir.
  const maxRevenue = Math.max(...(report?.byCustomer ?? []).map((row) => row.revenue), 1);
  /**
   * Sunucu `byCustomer` alanini hic dondurmuyor ama donemde tamamlanmis randevu
   * var: eski surum bir API'ye baglaniliyor demektir.
   */
  const unsupported = !!report && report.byCustomer === undefined
    && report.summary.completedAppointments > 0;

  if (!showEarnings) return <EarningsHiddenScreen title="Müşteriye Göre Gelir" />;
  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Müşteriye Göre Gelir" />

      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.totalCard}>
          <Text style={s.totalLabel}>
            Toplam gelir{periodLabel ? ` · ${periodLabel}` : ''}
          </Text>
          <Text style={s.totalValue}>{money(totalRevenue)}</Text>
          <Text style={s.totalSub}>
            {(report?.byCustomer ?? []).length} müşteri
            {from && to
              ? ` · ${format(new Date(`${from}T12:00:00`), 'd MMM', { locale: tr })} – ${format(new Date(`${to}T12:00:00`), 'd MMM', { locale: tr })}`
              : ''}
          </Text>
        </View>

        {(report?.byCustomer ?? []).length > 0 && (
          <View style={s.searchWrap}>
            <Feather name="search" size={15} color={colors.textTertiary} />
            <TextInput
              style={s.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Müşteri ara"
              placeholderTextColor={colors.textTertiary}
              autoCapitalize="words"
            />
          </View>
        )}

        {customers.map((row, index) => {
          const open = expandedKey === row.key;
          return (
            <View key={row.key} style={s.card}>
              <TouchableOpacity
                style={s.row}
                activeOpacity={0.75}
                onPress={() => setExpandedKey(open ? null : row.key)}
              >
                <Text style={s.rank}>#{index + 1}</Text>

                <View style={s.rowMain}>
                  <Text style={s.rowName} numberOfLines={1}>{row.name}</Text>
                  <Text style={s.rowMeta}>
                    {row.count} randevu · ort. {money(row.avgTicket)}
                    {row.phone ? ` · ${row.phone}` : ''}
                  </Text>
                  <View style={s.barTrack}>
                    <View
                      style={[
                        s.barFill,
                        {
                          width: `${Math.min((row.revenue / maxRevenue) * 100, 100)}%`,
                          backgroundColor: colors.primary,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={s.rowRight}>
                  <Text style={s.rowRevenue}>{money(row.revenue)}</Text>
                  <Text style={s.rowPct}>%{row.pct}</Text>
                  <Feather
                    name={open ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color={colors.textTertiary}
                  />
                </View>
              </TouchableOpacity>

              {/* Tutarin dokumu: bu musteriden gelen tek tek randevular. */}
              {open && (
                <View style={s.detail}>
                  {row.items.map((item) => (
                    <View key={item.id} style={s.detailRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.detailService} numberOfLines={1}>{item.service}</Text>
                        <Text style={s.detailMeta}>
                          {format(new Date(item.date), 'd MMM yyyy, HH:mm', { locale: tr })}
                          {item.staff ? ` · ${item.staff}` : ''}
                        </Text>
                      </View>
                      <Text style={s.detailAmount}>{money(item.amount)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}

        {customers.length === 0 && (
          <View style={s.empty}>
            <Feather
              name={unsupported ? 'refresh-cw' : 'users'}
              size={32}
              color={colors.textTertiary}
            />
            <Text style={s.emptyText}>
              {unsupported
                // Randevu varken kirilim yoksa sunucu bu alani hic dondurmuyordur;
                // "randevu yok" demek yaniltici olurdu.
                ? 'Müşteri kırılımı için sunucunun güncellenmesi gerekiyor.'
                : query.trim()
                  ? 'Aramaya uyan müşteri yok'
                  : 'Bu dönemde tamamlanmış randevu yok'}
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
  totalLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  totalValue: {
    fontSize: 30, fontWeight: fontWeight.bold, color: colors.primary, marginTop: 2,
  },
  totalSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, padding: 0 },

  card: {
    borderRadius: radius.lg, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  rank: { fontSize: fontSize.xs, color: colors.textTertiary, width: 24 },
  rowMain: { flex: 1, minWidth: 0 },
  rowName: {
    fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary,
  },
  rowMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  barTrack: {
    height: 4, borderRadius: 2, marginTop: 6,
    backgroundColor: colors.border + '55', overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 2 },
  rowRight: { alignItems: 'flex-end' },
  rowRevenue: {
    fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary,
  },
  rowPct: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },

  detail: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
    paddingHorizontal: spacing[3], paddingVertical: spacing[1],
    backgroundColor: colors.background,
  },
  detailRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingVertical: spacing[2],
  },
  detailService: { fontSize: fontSize.sm, color: colors.textPrimary },
  detailMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 1 },
  detailAmount: {
    fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary,
  },

  empty: { alignItems: 'center', paddingVertical: spacing[8], gap: spacing[2] },
  emptyText: { fontSize: fontSize.sm, color: colors.textSecondary },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(GelirMusteriScreen, {
  any: [PERM.REPORTS_VIEW_OWN],
  title: 'Müşteriye Göre Gelir',
});
