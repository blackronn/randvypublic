import { useState, useCallback, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  Platform,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Badge, Button, Card, EmptyState, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { AppointmentStatus, PanelAppointment } from '@/types/business-panel';
import { formatAppointmentDate } from '@/utils/date';
import { fromIso, iso } from '@/utils/date-presets';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import {
  appointmentDisplayName,
  appointmentDurationMinutes,
  appointmentServiceNames,
} from '@/utils/appointment-display';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

/**
 * "Tümü" kaldırıldı: sınırsız liste, çok randevusu olan işletmede yüzlerce
 * kaydı tek seferde çekiyordu. Yerine kullanıcının kendi tarih aralığını
 * seçtiği "Özel" geldi.
 */
const STATUS_FILTERS: { key: AppointmentStatus | 'CUSTOM'; label: string }[] = [
  { key: 'PENDING', label: 'Bekleyen' },
  { key: 'CONFIRMED', label: 'Onaylı' },
  { key: 'COMPLETED', label: 'Tamamlanan' },
  { key: 'CUSTOM', label: 'Özel' },
];

function statusVariant(status: AppointmentStatus): 'warning' | 'success' | 'error' | 'neutral' {
  if (status === 'PENDING') return 'warning';
  if (status === 'CONFIRMED') return 'success';
  if (status.startsWith('CANCELLED')) return 'error';
  return 'neutral';
}

// Durum enum'ını Türkçe etikete çevir (rozette ham COMPLETED/NO_SHOW görünmesin).
function statusLabel(status: AppointmentStatus): string {
  switch (status) {
    case 'PENDING': return 'Bekliyor';
    case 'CONFIRMED': return 'Onaylı';
    case 'COMPLETED': return 'Tamamlandı';
    case 'NO_SHOW': return 'Gelmedi';
    case 'CANCELLED_BY_CUSTOMER': return 'İptal (Müşteri)';
    case 'CANCELLED_BY_BUSINESS': return 'İptal (İşletme)';
    case 'CHECKED_OUT': return 'Ödeme Alındı';
    default: return status;
  }
}

function BusinessAppointmentsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { businessId } = useOwnedBusiness();
  // Kapsami rol degil yetki belirliyor: "tum takvimi gorur" verilmis personel
  // de isletme geneli listeyi gormeli. Sunucu ayni kurali uyguluyor.
  const seesAllAppointments = useMyPermissions().has(PERM.APPOINTMENTS_VIEW_ALL);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ status?: string }>();
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | 'CUSTOM'>(
    (params.status as AppointmentStatus) ?? 'PENDING',
  );

  // "Özel" için tarih aralığı — varsayılan bugünden itibaren 30 gün.
  const [customFrom, setCustomFrom] = useState(() => iso(new Date()));
  const [customTo, setCustomTo] = useState(() => {
    const end = new Date();
    end.setDate(end.getDate() + 30);
    return iso(end);
  });
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  // URL'den status değişirse filtreyi senkronize et
  useEffect(() => {
    if (params.status) {
      setStatusFilter(params.status as AppointmentStatus);
    }
  }, [params.status]);

  // İşletme sahibi tüm randevuları görür, personel yalnızca kendisininkini.
  // Önceden herkese mine=true gönderiliyordu: başka personele atanan randevu
  // "Bekleyen" sayacında görünüyor ama listede çıkmıyordu, onaylanamıyordu.
  const mineQuery = seesAllAppointments ? '' : '&mine=true';
  const queryUrl =
    statusFilter === 'CUSTOM'
      // Seçilen aralıktaki tüm durumlar; aralık sınırlı olduğu için liste büyümez.
      ? `/api/businesses/${businessId}/appointments?dateFrom=${customFrom}&dateTo=${customTo}&limit=200${mineQuery}`
      : `/api/businesses/${businessId}/appointments?status=${statusFilter}&limit=50${mineQuery}`;

  const { data, isLoading, refetch, isRefetching } = useApiQuery<{ items: PanelAppointment[] }>(
    [
      'business-appointments',
      businessId,
      statusFilter,
      statusFilter === 'CUSTOM' ? `${customFrom}~${customTo}` : '',
      seesAllAppointments ? 'all' : 'mine',
    ],
    queryUrl,
    { enabled: !!businessId },
  );

  /** Tarih seçimi; ters aralık oluşmaması için karşı uç gerektiğinde çekilir. */
  const applyDate = (which: 'from' | 'to', picked: Date) => {
    const next = iso(picked);
    if (which === 'from') {
      setCustomFrom(next);
      if (customTo < next) setCustomTo(next);
    } else {
      setCustomTo(next);
      if (customFrom > next) setCustomFrom(next);
    }
  };

  const confirm = async (id: string) => {
    await api.put(`/api/appointments/${id}/confirm`);
    Toast.show({ type: 'success', text1: 'Onaylandı' });
    void queryClient.invalidateQueries();
  };

  const cancel = (id: string) => {
    Alert.alert('İptal', 'Randevu iptal edilsin mi?', [
      { text: 'Hayır', style: 'cancel' },
      {
        text: 'İptal Et',
        style: 'destructive',
        onPress: async () => {
          await api.put(`/api/appointments/${id}/cancel`, {
            cancellationReason: 'İşletme iptali',
          });
          Toast.show({ type: 'success', text1: 'İptal edildi' });
          void queryClient.invalidateQueries();
        },
      },
    ]);
  };

  const complete = async (id: string) => {
    await api.put(`/api/appointments/${id}/complete`);
    Toast.show({ type: 'success', text1: 'Tamamlandı' });
    void queryClient.invalidateQueries();
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const items = data?.items ?? [];

  return (
    <View style={styles.container}>
      <ScreenHeader title="Randevular" />
      <View style={styles.chips}>
        {STATUS_FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.chip, statusFilter === f.key && styles.chipActive]}
            onPress={() => {
              setStatusFilter(f.key);
              // Baska sekmeye gecince acik kalan tarih secici kapansin.
              setPicking(null);
            }}
          >
            <Text style={[styles.chipText, statusFilter === f.key && styles.chipTextActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Özel aralık seçimi — yalnızca "Özel" seçiliyken görünür. */}
      {statusFilter === 'CUSTOM' && (
        <View style={styles.rangeRow}>
          <TouchableOpacity style={styles.dateBtn} onPress={() => setPicking('from')}>
            <Text style={styles.dateBtnLabel}>Başlangıç</Text>
            <Text style={styles.dateBtnValue}>
              {format(fromIso(customFrom), 'd MMM yyyy', { locale: tr })}
            </Text>
          </TouchableOpacity>
          <Text style={styles.rangeArrow}>→</Text>
          <TouchableOpacity style={styles.dateBtn} onPress={() => setPicking('to')}>
            <Text style={styles.dateBtnLabel}>Bitiş</Text>
            <Text style={styles.dateBtnValue}>
              {format(fromIso(customTo), 'd MMM yyyy', { locale: tr })}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Secici yalnizca "Ozel" secilliyken cizilir; sekme degisirse kendiliginden kalkar. */}
      {statusFilter === 'CUSTOM' && picking !== null && Platform.OS === 'ios' && (
        <View style={styles.pickerBox}>
          <DateTimePicker
            value={fromIso(picking === 'to' ? customTo : customFrom)}
            mode="date"
            display="spinner"
            locale="tr-TR"
            onChange={(_, picked) => { if (picked) applyDate(picking, picked); }}
            style={{ alignSelf: 'stretch' }}
          />
          <TouchableOpacity style={styles.pickerDone} onPress={() => setPicking(null)}>
            <Text style={styles.pickerDoneText}>Tamam</Text>
          </TouchableOpacity>
        </View>
      )}
      {statusFilter === 'CUSTOM' && picking !== null && Platform.OS !== 'ios' && (
        <DateTimePicker
          value={fromIso(picking === 'to' ? customTo : customFrom)}
          mode="date"
          display="default"
          onChange={(_, picked) => {
            const which = picking;
            setPicking(null);
            if (picked && which) applyDate(which, picked);
          }}
        />
      )}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState title="Randevu yok" />}
        renderItem={({ item }) => (
          <Card padding="md" style={styles.card}>
            <TouchableOpacity onPress={() => router.push(`/appointment/${item.id}`)}>
              <View style={styles.row}>
                <Text style={styles.name}>
                  {appointmentDisplayName(item)}
                </Text>
                <Badge label={statusLabel(item.status)} variant={statusVariant(item.status)} />
              </View>
              <Text style={styles.meta}>
                {appointmentServiceNames(item, ' + ')} · {appointmentDurationMinutes(item)} dk
              </Text>
              <Text style={styles.meta}>
                {item.staff.firstName} {item.staff.lastName} · {formatAppointmentDate(item.startTime)}
              </Text>
              <Text style={styles.price}>
                ₺{item.totalPrice.toLocaleString('tr-TR')}
              </Text>
            </TouchableOpacity>
            <View style={styles.actions}>
              {item.status === 'PENDING' && (
                <>
                  <Button title="Onayla" size="sm" onPress={() => confirm(item.id)} />
                  <Button title="İptal" size="sm" variant="outline" onPress={() => cancel(item.id)} />
                </>
              )}
              {item.status === 'CONFIRMED' && (
                <>
                  <Button title="Tamamla" size="sm" onPress={() => complete(item.id)} />
                  <Button title="İptal" size="sm" variant="outline" onPress={() => cancel(item.id)} />
                </>
              )}
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], padding: spacing[4], paddingBottom: 0 },
  rangeRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[4], paddingTop: spacing[3],
  },
  rangeArrow: { fontSize: fontSize.sm, color: colors.textTertiary },
  dateBtn: {
    flex: 1, alignItems: 'center',
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dateBtnLabel: { fontSize: 10, color: colors.textTertiary },
  dateBtnValue: {
    fontSize: fontSize.sm, color: colors.textPrimary,
    fontWeight: fontWeight.semibold, marginTop: 1,
  },
  pickerBox: {
    marginTop: spacing[2], marginHorizontal: spacing[4],
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, paddingBottom: spacing[2],
  },
  pickerDone: { alignSelf: 'center', paddingVertical: spacing[2], paddingHorizontal: spacing[6] },
  pickerDoneText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  chip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  chipText: { fontSize: fontSize.sm, color: colors.textSecondary },
  chipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[3] },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  meta: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  price: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary, marginTop: spacing[2] },
  actions: { flexDirection: 'row', gap: spacing[2], marginTop: spacing[3] },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(BusinessAppointmentsScreen, {
  any: [PERM.APPOINTMENTS_VIEW_OWN],
  title: 'Tüm Randevular',
});
