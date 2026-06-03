import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { ScreenShell } from '@/components/ScreenShell';
import { Badge, EmptyState, Avatar, Button } from '@/components/ui';
import { formatAppointmentDate } from '@/utils/date';

interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  currency: string;
}

interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
}

interface Business {
  id: string;
  name: string;
  slug: string;
  avatarUrl?: string | null;
  phone?: string | null;
}

interface Appointment {
  id: string;
  customerId: string;
  businessId: string;
  staffId: string;
  serviceId: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED_BY_CUSTOMER' | 'CANCELLED_BY_BUSINESS';
  notes?: string;
  cancellationReason?: string;
  totalPrice: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  service: Service;
  staff: Staff;
  business: Business;
}

type TabType = 'upcoming' | 'past' | 'cancelled';

export default function AppointmentsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('upcoming');

  const {
    data: appointmentsData,
    isLoading,
    refetch,
  } = useApiQuery<{ items: Appointment[] }>(['my-appointments'], '/api/appointments/my?limit=100');

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const appointments = appointmentsData?.items || [];

  // Filter appointments client-side for immediate responsive tab transitions
  // upcoming → en yakın önce, diğerleri → en yeni önce
  const now = Date.now();
  const upcomingAppointments = appointments
    .filter(
      (ap) =>
        (ap.status === 'PENDING' || ap.status === 'CONFIRMED') &&
        new Date(ap.startTime).getTime() >= now,
    )
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  const pastAppointments = appointments
    .filter(
      (ap) =>
        ap.status === 'COMPLETED' ||
        ap.status === 'NO_SHOW' ||
        ((ap.status === 'PENDING' || ap.status === 'CONFIRMED') &&
          new Date(ap.startTime).getTime() < now),
    )
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

  const cancelledAppointments = appointments
    .filter((ap) => ap.status === 'CANCELLED_BY_CUSTOMER' || ap.status === 'CANCELLED_BY_BUSINESS')
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

  const getFilteredData = () => {
    switch (activeTab) {
      case 'upcoming':
        return upcomingAppointments;
      case 'past':
        return pastAppointments;
      case 'cancelled':
        return cancelledAppointments;
      default:
        return [];
    }
  };

  const getStatusBadge = (status: Appointment['status']) => {
    switch (status) {
      case 'PENDING':
        return <Badge label="Bekliyor" variant="warning" />;
      case 'CONFIRMED':
        return <Badge label="Onaylandı" variant="primary" />;
      case 'COMPLETED':
        return <Badge label="Tamamlandı" variant="success" />;
      case 'NO_SHOW':
        return <Badge label="Katılmadı" variant="error" />;
      case 'CANCELLED_BY_CUSTOMER':
        return <Badge label="İptal (Müşteri)" variant="error" />;
      case 'CANCELLED_BY_BUSINESS':
        return <Badge label="İptal (İşletme)" variant="error" />;
      default:
        return <Badge label={status} variant="neutral" />;
    }
  };

  const renderAppointmentCard = ({ item }: { item: Appointment }) => {
    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => router.push(`/appointment/${item.id}`)}
        style={styles.card}
      >
        {/* Header Row */}
        <View style={styles.cardHeader}>
          <Avatar
            source={item.business.avatarUrl || undefined}
            firstName={item.business.name}
            size="md"
          />
          <View style={styles.headerTextContainer}>
            <Text style={styles.businessName} numberOfLines={1}>
              {item.business.name}
            </Text>
            <Text style={styles.serviceName} numberOfLines={1}>
              {item.service?.name ?? 'Hizmet'}
              {item.service?.durationMinutes ? ` · ${item.service.durationMinutes} dk` : ''}
            </Text>
          </View>
          <Text style={styles.priceText}>
            {item.totalPrice} {item.currency === 'TRY' ? 'TL' : item.currency}
          </Text>
        </View>

        {/* Divider */}
        <View style={styles.divider} />

        {/* Details Row */}
        <View style={styles.detailsRow}>
          <View style={styles.detailItem}>
            <Feather name="calendar" size={14} color={colors.textSecondary} style={styles.detailIcon} />
            <Text style={styles.detailText}>
              {formatAppointmentDate(item.startTime)}
            </Text>
          </View>

          <View style={styles.detailItem}>
            <Feather name="user" size={14} color={colors.textSecondary} style={styles.detailIcon} />
            <Text style={styles.detailText} numberOfLines={1}>
              {item.staff ? `${item.staff.firstName} ${item.staff.lastName}` : '—'}
            </Text>
          </View>
        </View>

        {/* Action Row */}
        <View style={styles.actionRow}>
          {getStatusBadge(item.status)}
          
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push(`/appointment/${item.id}`)}
            style={styles.detailsBtn}
          >
            <Text style={styles.detailsBtnText}>Detaylar</Text>
            <Feather name="chevron-right" size={14} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmptyState = () => {
    let icon = <Feather name="calendar" size={48} color={colors.primary} />;
    let title = 'Henüz randevu yok';
    let description = 'İşletme seçerek ilk randevunuzu oluşturun.';

    if (activeTab === 'past') {
      icon = <Feather name="clock" size={48} color={colors.textSecondary} />;
      title = 'Geçmiş randevu yok';
      description = 'Tamamlanmış randevularınız burada listelenecektir.';
    } else if (activeTab === 'cancelled') {
      icon = <Feather name="slash" size={48} color={colors.textSecondary} />;
      title = 'İptal edilen randevu yok';
      description = 'İptal edilmiş randevularınız burada listelenecektir.';
    }

    return (
      <View style={styles.emptyContainer}>
        <EmptyState
          icon={icon}
          title={title}
          description={description}
          action={
            activeTab === 'upcoming' ? (
              <Button
                title="Keşfetmeye Başla"
                size="sm"
                onPress={() => router.push('/(tabs)')}
              />
            ) : undefined
          }
        />
      </View>
    );
  };

  return (
    <ScreenShell title="Randevularım" subtitle="Randevu durumlarınızı takip edin">
      {/* Premium Tab Bar */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('upcoming')}
          style={[styles.tabButton, activeTab === 'upcoming' && styles.tabButtonActive]}
        >
          <Text style={[styles.tabLabel, activeTab === 'upcoming' && styles.tabLabelActive]}>
            Yaklaşan ({upcomingAppointments.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('past')}
          style={[styles.tabButton, activeTab === 'past' && styles.tabButtonActive]}
        >
          <Text style={[styles.tabLabel, activeTab === 'past' && styles.tabLabelActive]}>
            Geçmiş ({pastAppointments.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('cancelled')}
          style={[styles.tabButton, activeTab === 'cancelled' && styles.tabButtonActive]}
        >
          <Text style={[styles.tabLabel, activeTab === 'cancelled' && styles.tabLabelActive]}>
            İptal ({cancelledAppointments.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* List content */}
      {isLoading && !refreshing ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Randevular yükleniyor...</Text>
        </View>
      ) : (
        <FlatList
          data={getFilteredData()}
          keyExtractor={(item) => item.id}
          renderItem={renderAppointmentCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        />
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    padding: spacing[1],
    borderRadius: radius.md,
    marginBottom: spacing[4],
  },
  tabButton: {
    flex: 1,
    paddingVertical: spacing[2],
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  tabButtonActive: {
    backgroundColor: colors.white,
    ...shadow.sm,
  },
  tabLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.primary,
    fontWeight: fontWeight.semibold,
  },
  listContent: {
    paddingBottom: spacing[6],
    flexGrow: 1,
  },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing[2],
  },
  loaderText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: spacing[10],
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[4],
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  headerTextContainer: {
    flex: 1,
    gap: 2,
  },
  businessName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  serviceName: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  priceText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing[3],
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing[3],
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  detailIcon: {
    marginRight: spacing[1],
  },
  detailText: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.medium,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing[3],
  },
  detailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailsBtnText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.primary,
  },
});

