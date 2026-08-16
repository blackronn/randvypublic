/**
 * Raporlar > Kasa Raporu
 *
 * Gelirler yalnizca TAHSILATLARDAN gelir (checkout_payments); adisyonun kendi
 * tutarindan degil. Boylece veresiye satista sadece tahsil edilen tutar, borc
 * tahsilati ise tahsil edildigi tarih icinde sayilir.
 */
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from '@/constants/payment';
import { DATE_PRESETS, type DatePresetKey, presetRange } from '@/utils/date-presets';

type Breakdown = Record<PaymentMethod, number> & { total: number };

interface CashReport {
  income: Breakdown;
  expense: Breakdown;
  summary: { totalIncome: number; totalExpense: number; net: number };
}

function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}`;
}

function Section({
  title,
  breakdown,
  accent,
  methods,
}: {
  title: string;
  breakdown: Breakdown;
  accent: string;
  methods: PaymentMethod[];
}) {
  return (
    <View style={s.card}>
      <Text style={s.cardTitle}>{title}</Text>
      {methods.map((method) => (
        <View key={method} style={s.row}>
          <Text style={s.rowLabel}>{PAYMENT_METHOD_LABEL[method]}</Text>
          <Text style={s.rowValue}>{money(breakdown[method] ?? 0)}</Text>
        </View>
      ))}
      <View style={[s.row, s.rowTotal]}>
        <Text style={s.rowTotalLabel}>Genel toplam</Text>
        <Text style={[s.rowTotalValue, { color: accent }]}>{money(breakdown.total)}</Text>
      </View>
    </View>
  );
}

export default function KasaRaporuScreen() {
  const { businessId } = useOwnedBusiness();
  const [preset, setPreset] = useState<DatePresetKey>('today');
  const range = useMemo(() => presetRange(preset), [preset]);

  const { data, isLoading, error, refetch, isRefetching } = useApiQuery<CashReport>(
    ['biz-cash-report', businessId, range.from, range.to],
    `/api/businesses/${businessId}/cash-report?from=${range.from}&to=${range.to}`,
    { enabled: !!businessId },
  );

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={s.container}>
      <ScreenHeader title="Kasa Raporu" />

      <View style={s.presetRow}>
        {DATE_PRESETS.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[s.preset, preset === item.key && s.presetActive]}
            onPress={() => setPreset(item.key)}
          >
            <Text style={[s.presetText, preset === item.key && s.presetTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <View style={s.empty}>
            <Feather name="alert-circle" size={36} color={colors.error} />
            <Text style={s.emptyText}>Kasa raporu yüklenemedi</Text>
            <TouchableOpacity onPress={() => void refetch()}>
              <Text style={s.emptyAction}>Tekrar dene</Text>
            </TouchableOpacity>
          </View>
        ) : data ? (
          <>
            <View style={s.netCard}>
              <Text style={s.netLabel}>Net kasa</Text>
              <Text
                style={[
                  s.netValue,
                  { color: data.summary.net >= 0 ? colors.primary : colors.error },
                ]}
              >
                {money(data.summary.net)}
              </Text>
              <Text style={s.netHint}>
                {money(data.summary.totalIncome)} gelir − {money(data.summary.totalExpense)} masraf
              </Text>
            </View>

            <Section
              title="Gelirler"
              breakdown={data.income}
              accent={colors.primary}
              methods={[...PAYMENT_METHODS]}
            />
            <Section
              title="Masraflar"
              breakdown={data.expense}
              accent={colors.error}
              methods={[...PAYMENT_METHODS]}
            />

            <Text style={s.footnote}>
              Gelirler yalnızca tahsil edilen tutarlardan hesaplanır. Veresiye satışta kalan
              borç gelire yazılmaz; sonradan yapılan tahsilat, tahsil edildiği günün raporuna
              düşer. İptal edilen satış ve masraflar toplama dâhil edilmez.
            </Text>
          </>
        ) : null}
      </ScrollView>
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
  body: { padding: spacing[4], gap: spacing[3], paddingBottom: spacing[10] },
  netCard: {
    padding: spacing[5], borderRadius: radius.lg, alignItems: 'center',
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  netLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  netValue: { fontSize: 32, fontWeight: fontWeight.bold as any, marginTop: 4 },
  netHint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 6 },
  card: {
    padding: spacing[4], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  cardTitle: {
    fontSize: fontSize.sm, fontWeight: fontWeight.bold as any,
    color: colors.textPrimary, marginBottom: spacing[2],
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  rowLabel: { fontSize: fontSize.sm, color: colors.textSecondary },
  rowValue: { fontSize: fontSize.sm, color: colors.textPrimary },
  rowTotal: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 4, paddingTop: 10 },
  rowTotalLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  rowTotalValue: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any },
  footnote: { fontSize: fontSize.xs, color: colors.textTertiary, lineHeight: 17 },
  empty: { alignItems: 'center', gap: spacing[2], paddingVertical: spacing[10] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
  emptyAction: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
});
