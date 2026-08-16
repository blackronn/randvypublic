import { useState, useCallback, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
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
import {
  appointmentDisplayName,
  appointmentDurationMinutes,
  appointmentServiceNames,
} from '@/utils/appointment-display';

const STATUS_FILTERS: { key: AppointmentStatus | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'Tümü' },
  { key: 'PENDING', label: 'Bekleyen' },
  { key: 'CONFIRMED', label: 'Onaylı' },
  { key: 'COMPLETED', label: 'Tamamlanan' },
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

export default function BusinessAppointmentsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ status?: string }>();
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | 'ALL'>(
    (params.status as AppointmentStatus) ?? 'ALL',
  );

  // URL'den status değişirse filtreyi senkronize et
  useEffect(() => {
    if (params.status) {
      setStatusFilter(params.status as AppointmentStatus);
    }
  }, [params.status]);

  // İşletme sahibi tüm randevuları görür, personel yalnızca kendisininkini.
  // Önceden herkese mine=true gönderiliyordu: başka personele atanan randevu
  // "Bekleyen" sayacında görünüyor ama listede çıkmıyordu, onaylanamıyordu.
  const mineQuery = isOwner ? '' : '&mine=true';
  const queryUrl =
    statusFilter === 'ALL'
      ? `/api/businesses/${businessId}/appointments?limit=50${mineQuery}`
      : `/api/businesses/${businessId}/appointments?status=${statusFilter}&limit=50${mineQuery}`;

  const { data, isLoading, refetch, isRefetching } = useApiQuery<{ items: PanelAppointment[] }>(
    ['business-appointments', businessId, statusFilter, isOwner ? 'all' : 'mine'],
    queryUrl,
    { enabled: !!businessId },
  );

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
            onPress={() => setStatusFilter(f.key)}
          >
            <Text style={[styles.chipText, statusFilter === f.key && styles.chipTextActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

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
