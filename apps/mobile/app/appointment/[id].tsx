import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  TextInput,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
// Sheet icinde React Native'in TouchableOpacity'si ilk dokunusu yutuyor;
// gorhom'un kendi sarmalayicisi gesture handler agacina bagli oldugu icin gerekli.
import { TouchableOpacity as SheetTouchableOpacity } from '@gorhom/bottom-sheet';
import { addDays, format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { ScreenShell } from '@/components/ScreenShell';
import { Badge, EmptyState, Avatar, Button, StarRating, AppBottomSheet } from '@/components/ui';
import { formatAppointmentDate } from '@/utils/date';
import { getApiError } from '@/utils/api-error';
import { appointmentDurationMinutes, appointmentServices } from '@/utils/appointment-display';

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
  address?: {
    street: string;
    district?: string | null;
    city: string;
    latitude: number;
    longitude: number;
  } | null;
}

interface Review {
  id: string;
  rating: number;
  comment?: string | null;
}

interface Appointment {
  id: string;
  customerId: string;
  walkInName?: string | null;
  customer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    phone?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
  } | null;
  manualCustomer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  businessId: string;
  staffId: string;
  serviceId: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED_BY_CUSTOMER' | 'CANCELLED_BY_BUSINESS';
  notes?: string | null;
  cancellationReason?: string | null;
  totalPrice: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  service: Service;
  services?: Service[];
  totalDurationMinutes?: number;
  totalMaxPrice?: number;
  staff: Staff;
  business: Business;
  review?: Review | null;
}

interface Slot {
  startTime: string;
  endTime: string;
  isAvailable: boolean;
}

const CANCEL_REASONS = [
  'Planlarım değişti',
  'Başka bir tarih seçeceğim',
  'Hizmete ihtiyaç kalmadı',
  'Fiyat / Bütçe sorunu',
  'Diğer',
];

/** Sunucudaki musteri kisiti ile ayni: bu esigin altinda erteleme reddediliyor. */
const RESCHEDULE_MIN_HOURS = 2;

export default function AppointmentDetailScreen() {
  const { id, review } = useLocalSearchParams<{ id: string; review?: string }>();
  const router = useRouter();
  const { businessId: ownedBusinessId } = useOwnedBusiness();

  // Bottom Sheet Refs
  const cancelSheetRef = useRef<GorhomBottomSheet>(null);
  const reviewSheetRef = useRef<GorhomBottomSheet>(null);
  const rescheduleSheetRef = useRef<GorhomBottomSheet>(null);

  // States
  const [selectedReason, setSelectedReason] = useState(CANCEL_REASONS[0]);
  const [customReason, setCustomReason] = useState('');

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState<Slot | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [rescheduling, setRescheduling] = useState(false);

  // Queries & Mutations
  const {
    data: detailData,
    isLoading,
    error,
    refetch,
  } = useApiQuery<{ appointment: Appointment }>(['appointment-detail', id], `/api/appointments/${id}`);

  const cancelMutation = useApiMutation<any, { cancellationReason: string }>(
    'put',
    `/api/appointments/${id}/cancel`
  );

  const reviewMutation = useApiMutation<any, { appointmentId: string; rating: number; comment?: string }>(
    'post',
    '/api/reviews'
  );

  useEffect(() => {
    const appointment = detailData?.appointment;
    const shouldOpenReview = review === '1' || review === 'true';

    // Isletme kendi randevusuna bakarken degerlendirme sayfasi acilmamali.
    const viewingOwnBusiness = !!ownedBusinessId && appointment?.business?.id === ownedBusinessId;

    if (
      !shouldOpenReview
      || !appointment
      || viewingOwnBusiness
      || appointment.status !== 'COMPLETED'
      || appointment.review
    ) {
      return;
    }

    const timer = setTimeout(() => {
      reviewSheetRef.current?.expand();
    }, 350);

    return () => clearTimeout(timer);
  }, [detailData?.appointment, review, ownedBusinessId]);

  // ── Erteleme: musait saatler ───────────────────────────────────────────────
  // Serbest metin yerine online randevu akisindaki ayni musaitlik ucu kullanilir,
  // boylece calisma saati / izin / dolu slot filtreleri tek yerden gelir.
  const apptBusinessId = detailData?.appointment.business.id;
  const apptStaffId = detailData?.appointment.staffId;
  const apptServiceId = detailData?.appointment.serviceId;
  // Randevunun toplam suresi tum hizmetlerden gelir; tek hizmetle sorulursa
  // musaitlik gercekte olmayan kisa slotlari doner.
  const apptServiceIds = useMemo(() => {
    const appt = detailData?.appointment;
    if (!appt) return '';
    const ids = appointmentServices(appt)
      .map((service) => service.id)
      .filter((serviceId): serviceId is string => !!serviceId);
    return (ids.length > 0 ? ids : [appt.serviceId]).join(',');
  }, [detailData]);

  const rescheduleDates = useMemo(
    () => Array.from({ length: 31 }, (_, index) => addDays(new Date(), index)),
    [],
  );

  useEffect(() => {
    if (!rescheduleDate || !apptBusinessId || !apptStaffId || !apptServiceId) {
      setSlots([]);
      return;
    }

    let cancelled = false;
    const businessId = apptBusinessId;
    const staffId = apptStaffId;
    const serviceId = apptServiceId;

    async function fetchSlots() {
      setSlotsLoading(true);
      setSlotsError(null);
      try {
        const params = new URLSearchParams({ staffId, serviceId, date: rescheduleDate });
        apptServiceIds.split(',').filter(Boolean).forEach((sid) => params.append('serviceIds', sid));
        const res = await api.get<{ data: Slot[] }>(
          `/api/businesses/${businessId}/availability?${params.toString()}`,
        );
        if (cancelled) return;
        setSlots(res.data.data.filter((slot) => slot.isAvailable !== false));
      } catch (err) {
        if (cancelled) return;
        setSlots([]);
        setSlotsError(getApiError(err).message);
      } finally {
        if (!cancelled) setSlotsLoading(false);
      }
    }

    void fetchSlots();
    return () => {
      cancelled = true;
    };
  }, [rescheduleDate, apptBusinessId, apptStaffId, apptServiceId, apptServiceIds]);

  if (isLoading) {
    return (
      <ScreenShell subtitle="Yükleniyor..." compactHeader>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Randevu detayları yükleniyor...</Text>
        </View>
      </ScreenShell>
    );
  }

  if (error || !detailData?.appointment) {
    return (
      <ScreenShell subtitle="Hata oluştu" compactHeader>
        <View style={styles.centerContainer}>
          <EmptyState
            icon={<Feather name="alert-triangle" size={48} color={colors.error} />}
            title="Randevu Bulunamadı"
            description={error?.message || 'Aradığınız randevu bulunamadı veya erişim yetkiniz yok.'}
            action={
              <Button
                title="Geri Dön"
                size="sm"
                onPress={() => router.back()}
              />
            }
          />
        </View>
      </ScreenShell>
    );
  }

  const appointment = detailData.appointment;
  const selectedServices = appointmentServices(appointment);
  const totalDuration = appointmentDurationMinutes(appointment);

  const handleCallBusiness = () => {
    if (appointment.business.phone) {
      void Linking.openURL(`tel:${appointment.business.phone}`);
    } else {
      Alert.alert('Bilgi', 'Bu işletmenin telefon numarası bulunamadı.');
    }
  };

  const businessAddress = appointment.business.address;
  const businessAddressText = businessAddress
    ? [businessAddress.street, businessAddress.district, businessAddress.city].filter(Boolean).join(', ')
    : null;

  const handleOpenDirections = () => {
    if (!businessAddress) {
      Alert.alert('Bilgi', 'Bu işletmenin konum bilgisi bulunamadı.');
      return;
    }

    const destination = businessAddress.latitude && businessAddress.longitude
      ? `${businessAddress.latitude},${businessAddress.longitude}`
      : businessAddressText ?? appointment.business.name;

    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
    void Linking.openURL(url);
  };

  const handleOpenCancel = () => {
    // Check if less than 2 hours left
    const startTimeMs = new Date(appointment.startTime).getTime();
    const hoursLeft = (startTimeMs - Date.now()) / (1000 * 60 * 60);

    if (hoursLeft < 2) {
      Alert.alert(
        'İptal Edilemez',
        'Randevunuza 2 saatten az süre kaldığı için mobil uygulama üzerinden iptal işlemi gerçekleştiremezsiniz. Lütfen işletme ile iletişime geçiniz.'
      );
      return;
    }

    cancelSheetRef.current?.expand();
  };

  const handleConfirmCancel = async () => {
    const reason = selectedReason === 'Diğer' ? customReason.trim() : selectedReason;
    if (selectedReason === 'Diğer' && !customReason.trim()) {
      Alert.alert('Hata', 'Lütfen iptal nedenini belirtin.');
      return;
    }

    try {
      await cancelMutation.mutateAsync({ cancellationReason: reason });
      cancelSheetRef.current?.close();
      Alert.alert('Başarılı', 'Randevunuz iptal edildi.');
      void refetch();
    } catch (err: any) {
      Alert.alert('Hata', err.message || 'Randevu iptal edilirken bir hata oluştu.');
    }
  };

  const handleOpenReschedule = () => {
    setRescheduleSlot(null);
    setRescheduleDate(format(new Date(appointment.startTime), 'yyyy-MM-dd'));
    rescheduleSheetRef.current?.expand();
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleDate || !rescheduleSlot) {
      Alert.alert('Eksik seçim', 'Lütfen yeni bir tarih ve saat seçin.');
      return;
    }

    setRescheduling(true);
    try {
      // Slot saatleri İstanbul duvar saatidir (UTC+3, DST yok); cihazın saat
      // diliminden BAĞIMSIZ olarak doğru UTC anına çevrilir.
      const startTime = new Date(
        `${rescheduleDate}T${rescheduleSlot.startTime}:00+03:00`,
      ).toISOString();
      await api.put(`/api/appointments/${appointment.id}/reschedule`, { startTime });
      rescheduleSheetRef.current?.close();
      Alert.alert('Randevu ertelendi', 'Randevunuz yeni saate alındı.');
      void refetch();
    } catch (err) {
      Alert.alert('Randevu ertelenemedi', getApiError(err).message);
    } finally {
      setRescheduling(false);
    }
  };

  const handleOpenReview = () => {
    reviewSheetRef.current?.expand();
  };

  const handleConfirmReview = async () => {
    try {
      await reviewMutation.mutateAsync({
        appointmentId: appointment.id,
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
      });
      reviewSheetRef.current?.close();
      Alert.alert('Başarılı', 'Değerlendirmeniz başarıyla kaydedildi.');
      void refetch();
    } catch (err: any) {
      Alert.alert('Hata', err.message || 'Değerlendirme kaydedilirken bir hata oluştu.');
    }
  };

  const getStatusInfo = (status: Appointment['status']) => {
    switch (status) {
      case 'PENDING':
        return { label: 'Bekliyor', color: colors.warning, bg: '#FEF3C7' };
      case 'CONFIRMED':
        return { label: 'Onaylandı', color: colors.primary, bg: colors.primaryLight };
      case 'COMPLETED':
        return { label: 'Tamamlandı', color: colors.success, bg: '#DCFCE7' };
      case 'NO_SHOW':
        return { label: 'Katılmadı', color: colors.error, bg: '#FEE2E2' };
      case 'CANCELLED_BY_CUSTOMER':
        return { label: 'İptal (Sizin tarafınızdan)', color: colors.error, bg: '#FEE2E2' };
      case 'CANCELLED_BY_BUSINESS':
        return { label: 'İptal (İşletme tarafından)', color: colors.error, bg: '#FEE2E2' };
      default:
        return { label: status, color: colors.textSecondary, bg: colors.surface };
    }
  };

  const statusInfo = getStatusInfo(appointment.status);
  const isCancellable = appointment.status === 'PENDING' || appointment.status === 'CONFIRMED';
  const hoursUntilStart =
    (new Date(appointment.startTime).getTime() - Date.now()) / (1000 * 60 * 60);
  // Sunucu son dakika ertelemeyi zaten reddediyor; basilamayan buton gostermemek
  // icin ayni esik burada da uygulanir.
  const canReschedule = isCancellable && hoursUntilStart > RESCHEDULE_MIN_HOURS;
  const isCompleted = appointment.status === 'COMPLETED';
  /// Randevu, kullanicinin kendi isletmesine mi ait?
  const isOwnBusiness = !!ownedBusinessId && appointment.business.id === ownedBusinessId;

  // Musteri bilgisi uc kaynaktan gelebilir: uygulama uyesi, isletmenin manuel
  // musteri kaydi veya yalnizca isim girilmis walk-in.
  const bookedBy = appointment.customer ?? appointment.manualCustomer ?? null;
  const customerName = bookedBy
    ? `${bookedBy.firstName} ${bookedBy.lastName ?? ''}`.trim()
    : appointment.walkInName?.trim() || 'İsimsiz müşteri';
  const customerPhone = bookedBy?.phone ?? null;
  const customerDigits = customerPhone?.replace(/[^0-9+]/g, '') ?? '';

  return (
    <ScreenShell compactHeader>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* Baslik icerigin icinde: sabit degil, sayfayla birlikte kayar. */}
        <View style={styles.pageHeader}>
          <TouchableOpacity
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.pageBackBtn}
          >
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.pageTitle}>Randevu Detayı</Text>
        </View>

        {/* Status Banner */}
        <View style={[styles.statusBanner, { backgroundColor: statusInfo.bg }]}>
          <Feather name="info" size={16} color={statusInfo.color} />
          <Text style={[styles.statusBannerText, { color: statusInfo.color }]}>
            Randevu Durumu: {statusInfo.label}
          </Text>
        </View>

        {/*
          İşletme kartı ve konum yalnızca müşteriye gösterilir. İşletme kendi
          randevusuna bakarken kendi adını, telefonunu ve adresini görmesi
          anlamsız — ona randevu zamanı ve müşteri bilgileri lazım.
        */}
        {!isOwnBusiness && (
        <View style={styles.sectionCard}>
          <View style={styles.businessHeader}>
            <Avatar
              name={appointment.business.name}
              url={appointment.business.avatarUrl || undefined}
              size="lg"
            />
            <View style={styles.businessTextContainer}>
              <Text style={styles.businessName}>{appointment.business.name}</Text>
              <Text style={styles.businessSub}>Hızlı İletişim & Profil</Text>
            </View>
          </View>

          <View style={styles.contactInfoBlock}>
            <View style={styles.contactInfoRow}>
              <Feather name="phone" size={16} color={colors.primary} />
              <Text style={styles.contactInfoText}>
                {appointment.business.phone ?? 'Telefon bilgisi bulunmuyor'}
              </Text>
            </View>
            <View style={styles.contactInfoRow}>
              <Feather name="map-pin" size={16} color={colors.primary} />
              <Text style={styles.contactInfoText}>
                {businessAddressText ?? 'Konum bilgisi bulunmuyor'}
              </Text>
            </View>
          </View>

          <View style={styles.businessActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push(`/business/${appointment.business.slug}`)}
              style={[styles.actionBtn, styles.actionBtnOutline]}
            >
              <Feather name="home" size={16} color={colors.primary} />
              <Text style={styles.actionBtnTextOutline}>Profili Gör</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleCallBusiness}
              style={[styles.actionBtn, styles.actionBtnPrimary]}
            >
              <Feather name="phone" size={16} color={colors.white} />
              <Text style={styles.actionBtnTextPrimary}>Ara</Text>
            </TouchableOpacity>
          </View>
        </View>
        )}

        {!isOwnBusiness && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Konum</Text>
          <View style={styles.locationRow}>
            <View style={styles.iconCircleBg}>
              <Feather name="map-pin" size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.locationTitle}>{appointment.business.name}</Text>
              <Text style={styles.locationAddress}>
                {businessAddressText ?? 'Bu işletme için adres bilgisi henüz eklenmemiş.'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleOpenDirections}
            style={[styles.directionsBtn, !businessAddress && styles.directionsBtnDisabled]}
            disabled={!businessAddress}
          >
            <Feather name="navigation" size={16} color={businessAddress ? colors.white : colors.textTertiary} />
            <Text style={[styles.directionsBtnText, !businessAddress && styles.directionsBtnTextDisabled]}>
              Yol Tarifi Al
            </Text>
          </TouchableOpacity>
        </View>
        )}

        {/* Musteri karti — yalnizca isletme kendi randevusuna bakarken. */}
        {isOwnBusiness && (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Müşteri</Text>
            <View style={styles.businessHeader}>
              <Avatar
                name={customerName}
                url={appointment.customer?.avatarUrl || undefined}
                size="lg"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.businessName}>{customerName}</Text>
                <Text style={styles.businessSub}>
                  {customerPhone ?? 'Telefon kayıtlı değil'}
                </Text>
                {bookedBy?.email ? (
                  <Text style={styles.businessSub}>{bookedBy.email}</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.businessActions}>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={!customerDigits}
                onPress={() => void Linking.openURL(`sms:${customerDigits}`)}
                style={[styles.actionBtn, styles.actionBtnOutline, !customerDigits && { opacity: 0.5 }]}
              >
                <Feather name="message-circle" size={16} color={colors.primary} />
                <Text style={styles.actionBtnTextOutline}>SMS</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                disabled={!customerDigits}
                onPress={() => void Linking.openURL(`tel:${customerDigits}`)}
                style={[styles.actionBtn, styles.actionBtnPrimary, !customerDigits && { opacity: 0.5 }]}
              >
                <Feather name="phone" size={16} color={colors.white} />
                <Text style={styles.actionBtnTextPrimary}>Ara</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Date & Time Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Randevu Zamanı</Text>
          <View style={styles.dateRow}>
            <View style={styles.iconCircleBg}>
              <Feather name="calendar" size={20} color={colors.primary} />
            </View>
            <View style={styles.dateTextCol}>
              <Text style={styles.dateTimeText}>
                {formatAppointmentDate(appointment.startTime)}
              </Text>
              <Text style={styles.durationText}>
                Toplam süre: {totalDuration} dakika
              </Text>
            </View>
          </View>
        </View>

        {/* Service & Staff Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Hizmet ve Personel</Text>
          
          {/* Service details */}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>
              {selectedServices.length > 1 ? `Seçilen Hizmetler (${selectedServices.length})` : 'Seçilen Hizmet'}
            </Text>
            {selectedServices.map((service, index) => (
              <View key={`${service.id ?? service.name}-${index}`} style={styles.serviceDetailRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoValueBold}>{service.name}</Text>
                  <Text style={styles.serviceDuration}>{service.durationMinutes} dakika</Text>
                </View>
                {service.price != null && (
                  <Text style={styles.servicePrice}>
                    {service.price} {appointment.currency === 'TRY' ? 'TL' : appointment.currency}
                  </Text>
                )}
              </View>
            ))}
            <View style={styles.serviceTotalRow}>
              <Text style={styles.serviceTotalLabel}>Toplam · {totalDuration} dakika</Text>
              <Text style={styles.infoPrice}>
                {appointment.totalPrice} {appointment.currency === 'TRY' ? 'TL' : appointment.currency}
              </Text>
            </View>
          </View>

          <View style={styles.cardDivider} />

          {/* Staff detail */}
          <View style={styles.staffDetailRow}>
            <Avatar
              name={appointment.staff.firstName}
              url={appointment.staff.avatarUrl || undefined}
              size="sm"
            />
            <View>
              <Text style={styles.staffLabel}>Uzman Personel</Text>
              <Text style={styles.staffName}>
                {appointment.staff.firstName} {appointment.staff.lastName}
              </Text>
            </View>
          </View>
        </View>

        {/* Notes Card */}
        {appointment.notes ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Randevu Notu</Text>
            <View style={styles.notesContainer}>
              <Text style={styles.notesText}>{appointment.notes}</Text>
            </View>
          </View>
        ) : null}

        {/* Cancellation Reason Card */}
        {appointment.cancellationReason ? (
          <View style={[styles.sectionCard, styles.cancellationCard]}>
            <Text style={[styles.sectionTitle, { color: colors.error }]}>İptal Nedeni</Text>
            <View style={styles.notesContainer}>
              <Text style={[styles.notesText, { color: colors.error }]}>
                {appointment.cancellationReason}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Reviews Section Card */}
        {/*
          Isletme kendi randevusuna bakarken degerlendirme istenmez; yalnizca
          musterinin yazdigi yorum varsa salt okunur gosterilir.
        */}
        {isCompleted && (!isOwnBusiness || appointment.review) && (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>
              {isOwnBusiness ? 'Müşteri Değerlendirmesi' : 'Hizmet Değerlendirmesi'}
            </Text>
            {appointment.review ? (
              <View style={styles.reviewContainer}>
                <View style={styles.reviewStarsRow}>
                  <StarRating value={appointment.review.rating} size={18} readonly />
                  <Text style={styles.reviewDate}>Değerlendirildi</Text>
                </View>
                {appointment.review.comment ? (
                  <Text style={styles.reviewComment}>{appointment.review.comment}</Text>
                ) : (
                  <Text style={styles.reviewNoComment}>Yorum yazılmadı.</Text>
                )}
              </View>
            ) : (
              <View style={styles.emptyReviewCol}>
                <Text style={styles.emptyReviewText}>
                  Bu randevuyu henüz değerlendirmediniz. Deneyiminizi paylaşarak diğer kullanıcılara yardımcı olun!
                </Text>
                <Button
                  title="Şimdi Değerlendir"
                  size="md"
                  leftIcon={<Feather name="star" size={16} color={colors.white} />}
                  onPress={handleOpenReview}
                />
              </View>
            )}
          </View>
        )}

        {/* Actions Button */}
        {isCancellable && (
          <View style={styles.cancelBtnContainer}>
            {canReschedule && (
              <Button
                title="Randevuyu Ertele"
                variant="outline"
                leftIcon={<Feather name="clock" size={18} color={colors.primary} />}
                onPress={handleOpenReschedule}
              />
            )}
            <Button
              title="Randevuyu İptal Et"
              variant="danger"
              loading={cancelMutation.isPending}
              leftIcon={<Feather name="x-circle" size={18} color={colors.white} />}
              onPress={handleOpenCancel}
            />
            {/*
              İptal politikası müşteriye yönelik bir bilgi. İşletme kendi
              randevusuna bakarken bu uyarı anlamsız — ona gösterilmez.
            */}
            {!isOwnBusiness && (
              <Text style={styles.cancellationWarning}>
                * Randevuya son 2 saat kalaya kadar ücretsiz iptal edebilirsiniz.
              </Text>
            )}
          </View>
        )}

      </ScrollView>

      {/* Cancellation Bottom Sheet */}
      <AppBottomSheet ref={cancelSheetRef} title="Randevuyu İptal Et" snapPoints={['65%']}>
        <Text style={styles.sheetSub}>Randevunuzu iptal etmek istediğinizden emin misiniz? Lütfen bir iptal nedeni seçin:</Text>
        <ScrollView style={styles.reasonsList} showsVerticalScrollIndicator={false}>
          {CANCEL_REASONS.map((reason) => {
            const isSelected = selectedReason === reason;
            return (
              <TouchableOpacity
                key={reason}
                activeOpacity={0.7}
                onPress={() => setSelectedReason(reason)}
                style={[styles.reasonItem, isSelected && styles.reasonItemActive]}
              >
                <View style={[styles.radioCircle, isSelected && styles.radioCircleActive]}>
                  {isSelected && <View style={styles.radioInner} />}
                </View>
                <Text style={[styles.reasonText, isSelected && styles.reasonTextActive]}>
                  {reason}
                </Text>
              </TouchableOpacity>
            );
          })}

          {selectedReason === 'Diğer' && (
            <View style={styles.customReasonContainer}>
              <TextInput
                placeholder="Lütfen iptal nedenini buraya yazın..."
                placeholderTextColor={colors.textTertiary}
                multiline
                numberOfLines={3}
                style={styles.customTextInput}
                value={customReason}
                onChangeText={setCustomReason}
              />
            </View>
          )}
        </ScrollView>

        <View style={styles.sheetActions}>
          <Button
            title="Vazgeç"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => cancelSheetRef.current?.close()}
          />
          <Button
            title="İptali Onayla"
            variant="danger"
            style={{ flex: 1.5 }}
            loading={cancelMutation.isPending}
            onPress={handleConfirmCancel}
          />
        </View>
      </AppBottomSheet>

      {/* Reschedule Bottom Sheet */}
      <AppBottomSheet ref={rescheduleSheetRef} title="Randevuyu Ertele" snapPoints={['80%']}>
        <Text style={styles.sheetSub}>
          Yeni bir tarih ve müsait saat seçin. Hizmet, personel ve ücret aynı kalır.
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateScroll}>
          {rescheduleDates.map((day, index) => {
            const dateString = format(day, 'yyyy-MM-dd');
            const isSelected = rescheduleDate === dateString;
            return (
              <SheetTouchableOpacity
                key={dateString}
                style={[styles.dateCard, isSelected && styles.dateCardSelected]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => {
                  setRescheduleDate(dateString);
                  setRescheduleSlot(null);
                }}
              >
                <Text style={[styles.dateDayName, isSelected && styles.dateTextSelected]}>
                  {format(day, 'EEE', { locale: tr })}
                </Text>
                <Text style={[styles.dateDayNum, isSelected && styles.dateTextSelected]}>
                  {format(day, 'd')}
                </Text>
                {index === 0 && (
                  <Text style={[styles.todayLabel, isSelected && styles.dateTextSelected]}>
                    Bugün
                  </Text>
                )}
              </SheetTouchableOpacity>
            );
          })}
        </ScrollView>

        {slotsLoading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing[6] }} />
        ) : slotsError ? (
          <View style={styles.emptySlots}>
            <Feather name="alert-triangle" size={24} color={colors.error} />
            <Text style={[styles.emptySlotsText, { color: colors.error }]}>{slotsError}</Text>
          </View>
        ) : slots.length === 0 ? (
          <View style={styles.emptySlots}>
            <Feather name="calendar" size={24} color={colors.textTertiary} />
            <Text style={styles.emptySlotsText}>Seçilen tarihte uygun saat bulunmamaktadır.</Text>
          </View>
        ) : (
          <View style={styles.slotGrid}>
            {slots.map((slot) => {
              const isSelected = rescheduleSlot?.startTime === slot.startTime;
              return (
                <SheetTouchableOpacity
                  key={slot.startTime}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${slot.startTime} randevu saati`}
                  style={[styles.slotChip, isSelected && styles.slotChipSelected]}
                  onPress={() => setRescheduleSlot(slot)}
                >
                  <Text style={[styles.slotText, isSelected && styles.slotTextSelected]}>
                    {slot.startTime}
                  </Text>
                </SheetTouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.sheetActions}>
          <Button
            title="Vazgeç"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => rescheduleSheetRef.current?.close()}
          />
          <Button
            title="Ertelemeyi Onayla"
            variant="primary"
            style={{ flex: 1.5 }}
            disabled={!rescheduleSlot}
            loading={rescheduling}
            onPress={handleConfirmReschedule}
          />
        </View>
      </AppBottomSheet>

      {/* Review Bottom Sheet */}
      <AppBottomSheet ref={reviewSheetRef} title="Hizmeti Değerlendir" snapPoints={['55%']}>
        <Text style={styles.sheetSub}>Aldığınız hizmetten memnun kaldınız mı? Puan verin ve deneyiminizi yazın:</Text>
        
        <View style={styles.starRatingContainer}>
          <StarRating
            value={reviewRating}
            readonly={false}
            size={36}
            onChange={(val) => setReviewRating(val)}
          />
          <Text style={styles.ratingLabel}>
            {reviewRating === 5 ? 'Harika! 😍' : reviewRating === 4 ? 'Çok İyi 😊' : reviewRating === 3 ? 'İyi 😐' : reviewRating === 2 ? 'Kötü 🙁' : 'Çok Kötü 😡'}
          </Text>
        </View>

        <TextInput
          placeholder="Hizmet ve personel hakkında yorumunuzu buraya yazabilirsiniz (isteğe bağlı)..."
          placeholderTextColor={colors.textTertiary}
          multiline
          numberOfLines={4}
          style={[styles.customTextInput, { height: 100 }]}
          value={reviewComment}
          onChangeText={setReviewComment}
        />

        <View style={styles.sheetActions}>
          <Button
            title="Vazgeç"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => reviewSheetRef.current?.close()}
          />
          <Button
            title="Değerlendirmeyi Gönder"
            variant="primary"
            style={{ flex: 2 }}
            loading={reviewMutation.isPending}
            onPress={handleConfirmReview}
          />
        </View>
      </AppBottomSheet>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[6],
  },
  loadingText: {
    marginTop: spacing[3],
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  scrollContent: {
    paddingBottom: spacing[12],
    gap: spacing[4],
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingTop: spacing[2],
  },
  pageBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pageTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    padding: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
  },
  statusBannerText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.sm,
  },
  cancellationCard: {
    borderColor: '#FEE2E2',
    backgroundColor: '#FFFDFD',
  },
  businessHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginBottom: spacing[4],
  },
  businessTextContainer: {
    flex: 1,
    gap: 2,
  },
  businessName: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  businessSub: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  contactInfoBlock: {
    gap: spacing[2],
    marginBottom: spacing[4],
    padding: spacing[3],
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  contactInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
  },
  contactInfoText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  businessActions: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnPrimary: {
    backgroundColor: colors.primary,
  },
  actionBtnOutline: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  actionBtnTextPrimary: {
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  actionBtnTextOutline: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  sectionTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing[3],
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
    marginBottom: spacing[4],
  },
  locationTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  locationAddress: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  directionsBtn: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
  directionsBtnDisabled: {
    backgroundColor: colors.border + '60',
  },
  directionsBtnText: {
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  directionsBtnTextDisabled: {
    color: colors.textTertiary,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  iconCircleBg: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTextCol: {
    flex: 1,
    gap: 2,
  },
  dateTimeText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  durationText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  infoRow: {
    gap: 2,
  },
  infoLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  infoValueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoValueBold: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  serviceDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
  },
  serviceDuration: {
    marginTop: 2,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  servicePrice: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  serviceTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing[2],
    paddingTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  serviceTotalLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textSecondary,
  },
  infoPrice: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  cardDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing[3],
  },
  staffDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  staffLabel: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  staffName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  notesContainer: {
    backgroundColor: colors.surface,
    padding: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  notesText: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  cancelBtnContainer: {
    gap: spacing[2],
    marginTop: spacing[2],
  },
  cancellationWarning: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  reviewContainer: {
    backgroundColor: colors.surface,
    padding: spacing[4],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing[2],
  },
  reviewStarsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewDate: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  reviewComment: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
  },
  reviewNoComment: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    fontStyle: 'italic',
  },
  emptyReviewCol: {
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
  },
  emptyReviewText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  sheetSub: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: spacing[2],
  },
  reasonsList: {
    maxHeight: 240,
    marginBottom: spacing[2],
  },
  reasonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing[3],
  },
  reasonItemActive: {
    borderBottomColor: colors.primaryLight,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.textTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: colors.primary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  reasonText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  reasonTextActive: {
    color: colors.textPrimary,
    fontWeight: fontWeight.semibold,
  },
  customReasonContainer: {
    marginTop: spacing[3],
    marginBottom: spacing[1],
  },
  customTextInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: spacing[3],
    fontSize: fontSize.md,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing[3],
    marginTop: spacing[2],
  },
  dateScroll: {
    flexDirection: 'row',
    paddingVertical: spacing[2],
    marginBottom: spacing[2],
  },
  dateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 56,
    height: 68,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginRight: spacing[2],
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateCardSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateDayName: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  dateDayNum: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginTop: 2,
  },
  dateTextSelected: {
    color: colors.white,
  },
  todayLabel: {
    fontSize: 9,
    color: colors.primary,
    fontWeight: fontWeight.bold,
    marginTop: 2,
  },
  emptySlots: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[8],
  },
  emptySlotsText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  slotChip: {
    width: '23%',
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  slotChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotText: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: fontWeight.semibold,
  },
  slotTextSelected: {
    color: colors.white,
  },
  starRatingContainer: {
    alignItems: 'center',
    gap: spacing[2],
    marginVertical: spacing[4],
  },
  ratingLabel: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
});
