import { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, startOfDay, endOfDay } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { ReportData } from '@/types/business-panel';

type Period = 'today' | 'week' | 'month';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Bugün' },
  { key: 'week', label: 'Bu Hafta' },
  { key: 'month', label: 'Bu Ay' },
];

function toPeriod(value: unknown): Period {
  return value === 'today' || value === 'week' || value === 'month' ? value : 'month';
}

function useDateRange(period: Period): { from: string; to: string } {
  const now = new Date();
  if (period === 'today') {
    return {
      from: format(startOfDay(now), 'yyyy-MM-dd'),
      to: format(endOfDay(now), 'yyyy-MM-dd'),
    };
  }
  if (period === 'week') {
    return {
      from: format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
      to: format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
    };
  }
  return {
    from: format(startOfMonth(now), 'yyyy-MM-dd'),
    to: format(endOfMonth(now), 'yyyy-MM-dd'),
  };
}

// ─── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={st.statCard}>
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
      {sub && <Text style={st.statSub}>{sub}</Text>}
    </View>
  );
}

// ─── Progress Bar Row ───────────────────────────────────────────────────────────
function BarRow({
  label,
  value,
  pct,
  sub,
  color,
}: {
  label: string;
  value: string;
  pct: number;
  sub?: string;
  color?: string | null;
}) {
  const barColor = color ?? colors.primary;
  return (
    <View style={st.barRow}>
      <View style={st.barLabelRow}>
        {color && (
          <View style={[st.barDot, { backgroundColor: barColor }]} />
        )}
        <Text style={st.barLabel} numberOfLines={1}>{label}</Text>
        <Text style={st.barValue}>{value}</Text>
        {sub && <Text style={st.barSub}>{sub}</Text>}
      </View>
      <View style={st.barTrack}>
        <View style={[st.barFill, { width: `${Math.min(pct, 100)}%` as any, backgroundColor: barColor }]} />
      </View>
    </View>
  );
}

// ─── Mini Bar Chart ─────────────────────────────────────────────────────────────
function MiniChart({ data }: { data: { date: string; revenue: number }[] }) {
  const max = Math.max(...data.map((d) => d.revenue), 1);
  return (
    <View style={st.chart}>
      {data.map((d, i) => {
        const h = Math.max((d.revenue / max) * 80, d.revenue > 0 ? 4 : 2);
        return (
          <View key={i} style={st.chartBarCol}>
            <View style={[st.chartBar, { height: h, backgroundColor: d.revenue > 0 ? colors.primary : colors.border + '40' }]} />
            <Text style={st.chartLabel}>{format(new Date(d.date + 'T12:00:00'), 'EEE', { locale: tr }).charAt(0)}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Main Screen ───────────────────────────────────────────────────────────────
export default function RaporScreen() {
  const { businessId } = useOwnedBusiness();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ period?: string }>();
  const [period, setPeriod] = useState<Period>(() => toPeriod(params.period));
  const { from, to } = useDateRange(period);

  useEffect(() => {
    if (params.period) setPeriod(toPeriod(params.period));
  }, [params.period]);

  const { data: report, isLoading } = useApiQuery<ReportData>(
    ['business-report', businessId, from, to],
    `/api/businesses/${businessId}/reports?from=${from}&to=${to}`,
    { enabled: !!businessId },
  );

  const maxService = useMemo(() => Math.max(...(report?.byService.map((s) => s.revenue) ?? [1])), [report]);
  const maxStaff = useMemo(() => Math.max(...(report?.byStaff.map((s) => s.revenue) ?? [1])), [report]);

  return (
    <View style={{ flex: 1, backgroundColor: st.container.backgroundColor }}>
    <ScreenHeader title="Gelir Raporu" />
    <ScrollView style={st.container} contentContainerStyle={st.content}>
      {/* Period tabs */}
      <View style={st.tabs}>
        {PERIODS.map((p) => (
          <TouchableOpacity
            key={p.key}
            style={[st.tab, period === p.key && st.tabActive]}
            onPress={() => setPeriod(p.key)}
          >
            <Text style={[st.tabText, period === p.key && st.tabTextActive]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <LoadingSpinner />
      ) : !report ? (
        <View style={st.empty}>
          <Text style={st.emptyText}>Veri yok</Text>
        </View>
      ) : (
        <>
          {/* ── Summary stats ── */}
          <View style={st.statsRow}>
            <StatCard
              label="Toplam Gelir"
              value={`₺${report.summary.totalRevenue.toLocaleString('tr-TR')}`}
            />
            <StatCard
              label="Randevu"
              value={String(report.summary.totalAppointments)}
              sub={`${report.summary.completedAppointments} tamamlandı`}
            />
            <StatCard
              label="Ort. Gelir"
              value={`₺${report.summary.avgRevenuePerAppointment.toLocaleString('tr-TR')}`}
            />
          </View>

          <View style={st.statsRow}>
            <StatCard
              label="Yeni Müşteri"
              value={String(report.summary.newCustomers)}
            />
            <StatCard
              label="İptal"
              value={String(report.summary.cancelledAppointments)}
            />
            <View style={[st.statCard, { backgroundColor: 'transparent' }]} />
          </View>

          {/* ── Bar chart ── */}
          {report.dailyRevenue.length > 0 && (
            <View style={st.section}>
              <Text style={st.sectionTitle}>Günlük Gelir</Text>
              <MiniChart data={report.dailyRevenue} />
            </View>
          )}

          {/* ── By service ── */}
          {report.byService.length > 0 && (
            <View style={st.section}>
              <Text style={st.sectionTitle}>Hizmete Göre</Text>
              {report.byService.map((s) => (
                <BarRow
                  key={s.serviceId}
                  label={s.name}
                  value={`₺${s.revenue.toLocaleString('tr-TR')}`}
                  pct={(s.revenue / maxService) * 100}
                  sub={`%${s.pct}`}
                />
              ))}
            </View>
          )}

          {/* ── By staff (karşılaştırma) ── */}
          {report.byStaff.length > 0 && (
            <View style={st.section}>
              <Text style={st.sectionTitle}>Personel Karşılaştırma</Text>

              {/* Bar chart */}
              {report.byStaff.map((s) => (
                <BarRow
                  key={s.staffId}
                  label={s.name}
                  value={`₺${s.revenue.toLocaleString('tr-TR')}`}
                  pct={(s.revenue / maxStaff) * 100}
                  sub={`${s.count} randevu`}
                  color={s.color}
                />
              ))}

              {/* Detay kartları — her personel için müşteri/tekrar/puan */}
              <View style={{ marginTop: spacing[4], gap: spacing[2] }}>
                {report.byStaff.map((s, i) => (
                  <View key={`detail-${s.staffId}`} style={st.staffDetailCard}>
                    <View style={st.staffDetailHeader}>
                      <Text style={st.staffRank}>#{i + 1}</Text>
                      <View
                        style={[
                          st.staffAvatar,
                          { backgroundColor: s.color ?? '#6b7280' },
                        ]}
                      >
                        <Text style={st.staffAvatarText}>
                          {s.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                        </Text>
                      </View>
                      <Text style={st.staffName} numberOfLines={1}>{s.name}</Text>
                      {s.avgRating != null && (
                        <View style={st.ratingBadge}>
                          <Text style={st.ratingStar}>★</Text>
                          <Text style={st.ratingText}>{s.avgRating}</Text>
                        </View>
                      )}
                    </View>
                    <View style={st.staffDetailGrid}>
                      <MetricCell label="Müşteri" value={String(s.uniqueCustomers ?? 0)} />
                      <MetricCell
                        label="Tekrar"
                        value={`%${s.repeatRate ?? 0}`}
                        color={(s.repeatRate ?? 0) >= 30 ? '#10b981' : undefined}
                      />
                      <MetricCell label="Ort. Sepet" value={`₺${s.avgTicket ?? 0}`} />
                    </View>
                  </View>
                ))}
              </View>

              <Text style={st.metricHint}>
                <Text style={{ fontWeight: '600' }}>Tekrar %</Text> = bu dönemde 2+ randevu alan müşterilerin oranı
              </Text>
            </View>
          )}

          {report.byService.length === 0 && report.byStaff.length === 0 && (
            <View style={st.empty}>
              <Text style={st.emptyText}>Bu dönemde tamamlanan randevu yok</Text>
            </View>
          )}
        </>
      )}

      <View style={{ height: 80 }} />
    </ScrollView>
    </View>
  );
}

// ─── MetricCell ────────────────────────────────────────────────────────────────
function MetricCell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={st.metricCell}>
      <Text style={[st.metricValue, color ? { color } : null]}>{value}</Text>
      <Text style={st.metricLabel}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing[4] },

  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 4,
    marginBottom: spacing[4],
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  tabActive: { backgroundColor: colors.white },
  tabText: { fontSize: fontSize.sm, color: colors.textSecondary },
  tabTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },

  statsRow: {
    flexDirection: 'row',
    gap: spacing[3],
    marginBottom: spacing[3],
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[3],
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border + '33',
  },
  statValue: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold as any,
    color: colors.primary,
    textAlign: 'center',
  },
  statLabel: {
    fontSize: 10,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: 2,
  },
  statSub: {
    fontSize: 9,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: 1,
  },

  section: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[4],
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border + '33',
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold as any,
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: spacing[3],
  },

  barRow: { marginBottom: spacing[3] },
  barLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5, gap: 6 },
  barDot: { width: 10, height: 10, borderRadius: 5 },
  barLabel: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium as any },
  barValue: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  barSub: { fontSize: fontSize.xs, color: colors.textTertiary },
  barTrack: {
    height: 6,
    backgroundColor: colors.surface,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },

  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 100,
    gap: 4,
  },
  chartBarCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  chartBar: {
    width: '100%',
    borderRadius: 3,
  },
  chartLabel: {
    fontSize: 9,
    color: colors.textTertiary,
  },

  empty: { alignItems: 'center', paddingVertical: spacing[8] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },

  // ── Staff karşılaştırma ─────────────────────────────────────────────────────
  staffDetailCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing[3],
    borderWidth: 1,
    borderColor: colors.border + '33',
  },
  staffDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginBottom: spacing[2],
  },
  staffRank: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold as any,
    color: colors.textTertiary,
    width: 24,
  },
  staffAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  staffAvatarText: { fontSize: 10, fontWeight: fontWeight.bold as any, color: colors.white },
  staffName: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: '#fef3c7',
    borderRadius: 8,
  },
  ratingStar: { fontSize: 12, color: '#f59e0b' },
  ratingText: { fontSize: 11, fontWeight: fontWeight.semibold as any, color: '#92400e' },
  staffDetailGrid: { flexDirection: 'row', gap: spacing[2] },
  metricCell: {
    flex: 1,
    backgroundColor: colors.white,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[2],
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  metricValue: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  metricLabel: { fontSize: 10, color: colors.textTertiary, marginTop: 1 },
  metricHint: { fontSize: 10, color: colors.textTertiary, marginTop: spacing[2], fontStyle: 'italic' },
});
