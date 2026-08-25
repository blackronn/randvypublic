import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut, ZoomIn, Keyframe } from 'react-native-reanimated';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { useBookingStore } from '@/stores/booking.store';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { SectionTabs } from '@/components/business/SectionTabs';
import {
  ALL_SECTIONS_KEY,
  buildSectionTabs,
  filterBySection,
  groupByCategory,
  groupBySection,
  resolveActiveKey,
  type CategoryGroup,
} from '@/lib/service-sections';
import { api, type ApiSuccessResponse } from '@/services/api';
import { getApiError } from '@/utils/api-error';
import { format, addDays, isBefore, startOfDay } from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';

interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  services: Array<{ id: string }>;
}

interface BusinessDetail {
  id: string;
  name: string;
  slug: string;
  /** İşletmenin aktif bölümleri; hizmet seçimini bölüme göre süzmek için. */
  sections?: Array<{ id: string; name: string; color?: string | null }>;
  services: Array<{
    id: string;
    name: string;
    durationMinutes: number;
    price: number;
    maxPrice?: number | null;
    isPriceHidden?: boolean;
    originalPrice?: number | null;
    originalMaxPrice?: number | null;
    campaign?: {
      id: string;
      name: string;
      discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
      discountValue: number;
    } | null;
    currency: string;
    categoryId?: string | null;
    category?: { id: string; name: string } | null;
    sectionId?: string | null;
  }>;
  staff: Staff[];
}

interface Slot {
  startTime: string;
  endTime: string;
  isAvailable: boolean;
  // Yalnizca isAvailable=false iken gelir (randevu / izin / gecmis saat)
  reason?: 'booked' | 'time_off' | 'past';
}

type TimePeriod = 'morning' | 'afternoon' | 'evening';

const TIME_PERIODS: Array<{ key: TimePeriod; label: string }> = [
  { key: 'morning', label: 'Sabah' },
  { key: 'afternoon', label: 'Öğle' },
  { key: 'evening', label: 'Akşam' },
];

/**
 * Kupon onizleme yaniti. Gecersiz kupon HATA DEGIL: sunucu her zaman 200
 * doner, sebep metni satir ici gosterilir.
 */
type CouponPreview =
  | { valid: true; code: string; discount: number; eligibleTotal: number }
  | { valid: false; reason: string };

/**
 * Kupon kodunu sunucuyla ayni sekilde normallestirir: kirp, BUYUK HARFe cevir,
 * bosluklari at.
 *
 * DIKKAT: Turkce yerel ayar KULLANILMAZ. toLocaleUpperCase('tr') "i" harfini
 * "İ" yapar ve kod sunucudaki kayitla tutmaz.
 */
function normalizeCouponCode(raw: string): string {
  return raw
    .trim()
    // Telefon klavyesi otomatik buyuk harfte 'i' yerine 'İ' uretebilir ve ASCII
    // toUpperCase bunu GERI KATLAYAMAZ ('İ'.toUpperCase() === 'İ'). Katlamazsak
    // musteri gecerli kodu yazip "gecersiz" cevabi alir. Sunucudaki
    // normalizeCouponCode ile birebir ayni kural.
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .toUpperCase()
    .replace(/\s+/g, '');
}

/** Kurus -> ekranda TL. Tam sayida ondalik gosterilmez. */
function formatKurusAsTl(kurus: number): string {
  const tl = kurus / 100;
  return Number.isInteger(tl) ? String(tl) : tl.toFixed(2);
}

export default function BookAppointmentScreen() {
  const { id: businessId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const insets = useSafeAreaInsets();

  // Booking store states
  const {
    service: selectedService,
    staff: selectedStaff,
    date: selectedDate,
    timeSlot: selectedSlot,
    notes,
    step,
    setBusiness,
    setService,
    setStaff,
    setDate,
    setTimeSlot,
    setNotes,
    setStep,
    nextStep,
    prevStep,
    resetBooking,
  } = useBookingStore();


  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [createdAppointmentId, setCreatedAppointmentId] = useState<string | null>(null);
  const [extraServiceIds, setExtraServiceIds] = useState<string[]>([]);

  // ── Kupon ────────────────────────────────────────────────────────────────
  // BU BIR REZERVASYON DEGIL: randevu aninda para tahsil edilmiyor. Girilen
  // kod burada hicbir indirim UYGULAMAZ ve kupon hakkini DUSURMEZ; yalnizca
  // kasaya tasinan bir niyettir. Randevu ile adisyon arasinda kuponun hakki
  // dolabilir, son soz adisyonundur. Bu yuzden ozet tutari asla degismez.
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  /** Ag/sunucu hatasi. Gecersizlik DEGIL — kodu gecersiz isaretlemez. */
  const [couponCheckError, setCouponCheckError] = useState<string | null>(null);

  // Fetch business details
  const { data: business, isLoading: businessLoading } = useApiQuery<BusinessDetail>(
    ['business-detail-booking', businessId],
    `/api/businesses/${businessId}`
  );

  /**
   * Hizmet seçimi ekranının bölüm filtresi. İşletme sayfasındaki şeritle aynı
   * kuralları kullanır (bkz. lib/service-sections): tek kovalı listede şerit
   * hiç çizilmez, bölüm tanımlamamış işletmelerde ekran eskisi gibi kalır.
   */
  const [serviceSectionKey, setServiceSectionKey] = useState<string>(ALL_SECTIONS_KEY);
  /** AÇIK bölümler. Varsayılan boş: bölümler kapalı gelir, dokununca açılır. */
  const [openServiceSections, setOpenServiceSections] = useState<string[]>([]);

  const serviceSectionTabs = useMemo(
    () => buildSectionTabs(business?.sections ?? [], business?.services ?? []),
    [business]
  );
  const activeServiceSection = resolveActiveKey(serviceSectionTabs, serviceSectionKey);

  /**
   * "Tümü" görünümü: bölümler kapalı akordeon. Bölüm seçiliyken zaten onun
   * içindeyiz, doğrudan kategoriler çizilir (serviceCategoryView).
   */
  const serviceSectionView = useMemo(() => {
    if (activeServiceSection !== ALL_SECTIONS_KEY) return [];
    return groupBySection(business?.sections ?? [], business?.services ?? []).map((sec) => ({
      ...sec,
      groups: groupByCategory(sec.items),
    }));
  }, [business, activeServiceSection]);

  const serviceCategoryView = useMemo(() => {
    if (serviceSectionView.length > 0) return [];
    return groupByCategory(
      filterBySection(business?.services ?? [], business?.sections ?? [], activeServiceSection)
    );
  }, [serviceSectionView, business, activeServiceSection]);

  const toggleServiceSection = (key: string) =>
    setOpenServiceSections((cur) =>
      cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]
    );

  /**
   * Kategori grupları + hizmet kartları. Hem "Tümü"deki bölüm akordeonunun
   * içinde hem de bölüm seçiliyken doğrudan çizilir; iki yerde de aynı kart
   * görünsün diye tek yerde duruyor.
   */
  const renderCategoryGroups = (groups: CategoryGroup<BusinessDetail['services'][number]>[]) =>
    groups.map((group) => (
      <View key={group.key}>
        {/* Kategori başlığı yalnızca AYRIM varsa: tek grupta gürültüdür. */}
        {groups.length > 1 && (
          <View style={styles.serviceCatHeader}>
            <Text style={styles.serviceCatName}>{group.name}</Text>
            <Text style={styles.serviceCatCount}>{group.items.length}</Text>
          </View>
        )}
        {group.items.map((item) => (
          <TouchableOpacity
            activeOpacity={0.8}
            key={item.id}
            style={styles.serviceCard}
            onPress={() => {
              setService(item);
              setStaff(null);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.serviceName}>{item.name}</Text>
              <Text style={styles.serviceDuration}>{`${item.durationMinutes} dakika`}</Text>
              {item.campaign && <Text style={styles.campaignText}>{item.campaign.name}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              {!item.isPriceHidden && item.originalPrice != null && (
                <Text style={styles.originalPrice}>
                  {item.originalMaxPrice != null && item.originalMaxPrice !== item.originalPrice
                    ? `${item.originalPrice} – ${item.originalMaxPrice} TL`
                    : `${item.originalPrice} TL`}
                </Text>
              )}
              {/* Fiyat gizliyse alan tamamen boş kalır (işletme tercihi). */}
              {!item.isPriceHidden && (
                <Text style={styles.servicePrice}>
                  {item.maxPrice != null && item.maxPrice !== item.price
                    ? `${item.price} – ${item.maxPrice} TL`
                    : `${item.price} TL`}
                </Text>
              )}
            </View>
          </TouchableOpacity>
        ))}
      </View>
    ));

  // Fetch slots when date and staff/service selected
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [activePeriod, setActivePeriod] = useState<TimePeriod>('morning');

  // Filter staff who perform selected service
  const eligibleStaff = useMemo(() => {
    if (!business || !selectedService) return [];
    return business.staff.filter((s) =>
      s.services.some((ser) => ser.id === selectedService.id)
    );
  }, [business, selectedService]);

  // Determine actual staff id to fetch availability or book
  // If "Fark etmez" (null), we will fetch availability using the first eligible staff
  const activeStaffId = useMemo(() => {
    if (selectedStaff) return selectedStaff.id;
    if (eligibleStaff.length > 0) return eligibleStaff[0].id;
    return '';
  }, [selectedStaff, eligibleStaff]);

  // Fetch slots from API
  useEffect(() => {
    if (!businessId || !selectedService || !selectedDate || !activeStaffId) {
      setSlots([]);
      return;
    }

    const serviceId = selectedService.id;

    async function fetchSlots() {
      setSlotsLoading(true);
      try {
        const params = new URLSearchParams({
          staffId: activeStaffId,
          serviceId,
          date: selectedDate ?? '',
        });
        [serviceId, ...extraServiceIds].forEach((id) => params.append('serviceIds', id));
        const res = await api.get<{ data: Slot[] }>(
          `/api/businesses/${businessId}/availability?${params.toString()}`
        );
        // Dolu slotlar da listede kalir; gridde ustu cizili "Dolu" olarak gosterilir.
        // Gecmis saat (reason:'past') "dolu" degildir: eski API donerse bile listeye alinmaz,
        // yoksa mesai sonrasi bugune bakinca "tum saatler dolu" gibi yanlis bir not cikar.
        const nextSlots = res.data.data.filter((slot) => slot.reason !== 'past');
        setSlots(nextSlots);

        const currentSlot = useBookingStore.getState().timeSlot;
        if (currentSlot) {
          const updatedSlot = nextSlots.find((slot) => slot.startTime === currentSlot.startTime);
          // Secili saat bu arada dolduysa (isAvailable:false) secim temizlenmeli
          if (updatedSlot && updatedSlot.isAvailable !== false) {
            if (updatedSlot.endTime !== currentSlot.endTime) {
              setTimeSlot(updatedSlot);
            }
          } else {
            setTimeSlot(null);
          }
        }
      } catch {
        setSlots([]);
        setTimeSlot(null);
      } finally {
        setSlotsLoading(false);
      }
    }

    void fetchSlots();
  }, [businessId, selectedService, selectedDate, activeStaffId, extraServiceIds, setTimeSlot]);

  const calendarDates = useMemo(
    () => Array.from({ length: 31 }, (_, index) => addDays(new Date(), index)),
    [],
  );

  const groupedSlots = useMemo<Record<TimePeriod, Slot[]>>(
    () => ({
      morning: slots.filter((slot) => slot.startTime < '12:00'),
      afternoon: slots.filter(
        (slot) => slot.startTime >= '12:00' && slot.startTime < '17:00',
      ),
      evening: slots.filter((slot) => slot.startTime >= '17:00'),
    }),
    [slots],
  );

  const availablePeriods = useMemo(
    () => TIME_PERIODS.filter((period) => groupedSlots[period.key].length > 0),
    [groupedSlots],
  );

  useEffect(() => {
    setExtraServiceIds([]);
  }, [selectedService?.id, activeStaffId]);

  const selectedServices = useMemo(() => {
    if (!business || !selectedService) return [];
    const ids = [selectedService.id, ...extraServiceIds];
    return ids
      .map((id) => business.services.find((service) => service.id === id))
      .filter(Boolean) as BusinessDetail['services'];
  }, [business, selectedService, extraServiceIds]);

  const addableServices = useMemo(() => {
    if (!business || !selectedService || !activeStaffId) return [];
    const staffMember = business.staff.find((member) => member.id === activeStaffId);
    const staffServiceIds = new Set((staffMember?.services ?? []).map((service) => service.id));
    return business.services.filter((service) => staffServiceIds.has(service.id));
  }, [business, selectedService, activeStaffId]);

  const totals = useMemo(() => {
    const totalDuration = selectedServices.reduce((sum, service) => sum + service.durationMinutes, 0);
    const minPrice = selectedServices.reduce((sum, service) => sum + service.price, 0);
    const maxPrice = selectedServices.reduce((sum, service) => sum + (service.maxPrice ?? service.price), 0);
    const originalMinPrice = selectedServices.reduce((sum, service) => sum + (service.originalPrice ?? service.price), 0);
    const originalMaxPrice = selectedServices.reduce((sum, service) => sum + (service.originalMaxPrice ?? service.originalPrice ?? service.maxPrice ?? service.price), 0);
    // Fiyati gizli hizmet secildiyse toplam gosterilmez; "Fiyat işletmede
    // belirlenecek" yazar (gizli hizmetler toplama zaten 0 katar).
    const hasHiddenPrice = selectedServices.some((service) => service.isPriceHidden);
    return { totalDuration, minPrice, maxPrice, originalMinPrice, originalMaxPrice, hasDiscount: originalMinPrice > minPrice, hasHiddenPrice };
  }, [selectedServices]);

  // Kupon indirimi secili hizmetlere gore hesaplaniyor: hizmet listesi
  // degisirse onceki yanit gecersizdir, temizlenir.
  const selectedServiceIdsKey = useMemo(
    () => selectedServices.map((service) => service.id).join(','),
    [selectedServices],
  );

  useEffect(() => {
    setCouponPreview(null);
    setCouponCheckError(null);
  }, [selectedServiceIdsKey]);

  /**
   * Kuponu sunucuya sorar. Yazma yok, kilit yok, hak dusmez.
   * Ag hatasinda null doner — bu "gecersiz" demek DEGILDIR.
   */
  const requestCouponPreview = async (code: string): Promise<CouponPreview | null> => {
    try {
      const res = await api.post<ApiSuccessResponse<CouponPreview>>(
        `/api/businesses/${businessId}/coupons/preview`,
        {
          code,
          // Sunucu en fazla 5 hizmet kabul ediyor; ana hizmet + 4 ek hizmet.
          serviceIds: selectedServices.slice(0, 5).map((service) => service.id),
        },
      );
      return res.data.data;
    } catch {
      return null;
    }
  };

  const handleCouponCodeChange = (raw: string) => {
    setCouponCode(normalizeCouponCode(raw));
    // Kod degistiginde eski yanit artik o koda ait degil.
    setCouponPreview(null);
    setCouponCheckError(null);
  };

  const handleApplyCoupon = async () => {
    const code = normalizeCouponCode(couponCode);
    if (!code || couponChecking || selectedServices.length === 0) return;
    setCouponCode(code);
    setCouponChecking(true);
    setCouponCheckError(null);
    const preview = await requestCouponPreview(code);
    if (preview) {
      setCouponPreview(preview);
    } else {
      setCouponCheckError('Kupon kontrol edilemedi. Bağlantını kontrol edip tekrar dene.');
    }
    setCouponChecking(false);
  };

  /**
   * Randevu govdesine eklenecek kupon kodunu belirler.
   * - Gecerli dogrulandi          -> gonderilir
   * - GECERSIZ dogrulandi         -> GONDERILMEZ (sebep ekranda kalir)
   * - Yazildi ama sorulmadi       -> sessizce dusurmemek icin burada bir kez
   *                                  sorulur; gecersiz cikarsa gonderilmez,
   *                                  randevu yine olusur
   * - Sorulamadi (ag hatasi)      -> niyet korunur, son soz kasada
   */
  const resolveCouponCodeForSubmit = async (): Promise<string | undefined> => {
    const typed = normalizeCouponCode(couponCode);
    if (!typed) return undefined;
    if (couponPreview) return couponPreview.valid ? couponPreview.code : undefined;

    setCouponChecking(true);
    const preview = await requestCouponPreview(typed);
    setCouponChecking(false);
    if (!preview) return typed;
    setCouponPreview(preview);
    return preview.valid ? preview.code : undefined;
  };

  const toggleExtraService = (serviceId: string) => {
    if (selectedService?.id === serviceId) return;
    setExtraServiceIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : prev.length >= 4
          ? prev
          : [...prev, serviceId],
    );
    if (step === 3) {
      Toast.show({
        type: 'info',
        text1: 'Saatini tekrar kontrol et',
        text2: 'Ek hizmet değişti. Mevcut saat uygunsa seçili kalır.',
      });
      setStep(2);
    }
  };

  useEffect(() => {
    if (
      availablePeriods.length > 0 &&
      !availablePeriods.some((period) => period.key === activePeriod)
    ) {
      setActivePeriod(availablePeriods[0].key);
    }
  }, [activePeriod, availablePeriods]);

  // Appointment creation mutation
  const createAppointmentMutation = useApiMutation<{ appointment: { id: string } }, any>(
    'post',
    '/api/appointments'
  );

  if (businessLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Randevu ekranı yükleniyor...</Text>
      </View>
    );
  }

  if (!business) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>İşletme bulunamadı.</Text>
      </View>
    );
  }

  const handleConfirmBooking = async () => {
    const currentBooking = useBookingStore.getState();
    const serviceToBook = currentBooking.service;
    const dateToBook = currentBooking.date;
    const slotToBook = currentBooking.timeSlot;
    const notesToBook = currentBooking.notes;

    if (!serviceToBook || !dateToBook || !slotToBook) {
      Toast.show({
        type: 'error',
        text1: 'Eksik seçim var',
        text2: 'Hizmet, tarih ve saat seçimini kontrol et.',
      });
      return;
    }

    if (!isAuthenticated) {
      router.push({
        pathname: '/(auth)/login',
        params: { returnTo: `/business/${businessId}/book` },
      });
      return;
    }

    // If staff is "Fark etmez" (null), assign the first eligible staff who performs this service
    const finalStaffId = activeStaffId;
    if (!finalStaffId) {
      Toast.show({
        type: 'error',
        text1: 'Uygun personel bulunamadı',
        text2: 'Bu hizmet için aktif personel tanımlı değil.',
      });
      return;
    }

    // Seçilen slot İstanbul duvar saatidir (UTC+3, DST yok). Cihazın saat
    // diliminden BAĞIMSIZ olarak doğru UTC instant'ına çevir — aksi halde
    // farklı TZ'deki cihazlar aynı slotu farklı saate kaydeder.
    const startTimeIso = new Date(`${dateToBook}T${slotToBook.startTime}:00+03:00`).toISOString();

    // Kod randevuda METIN olarak saklanir, adisyon kesilirken devralinir.
    // Gecersiz dogrulanan kod gonderilmez.
    const couponCodeToSend = await resolveCouponCodeForSubmit();

    try {
      const res = await createAppointmentMutation.mutateAsync({
        businessId: business.id,
        serviceId: serviceToBook.id,
        serviceIds: selectedServices.map((service) => service.id),
        staffId: finalStaffId,
        startTime: startTimeIso,
        notes: notesToBook || undefined,
        couponCode: couponCodeToSend,
      });

      setCreatedAppointmentId(res.appointment.id);
      setBookingSuccess(true);
      
      // Otomatik yönlendirme - 3 saniye sonra
      setTimeout(() => {
        resetBooking();
        router.replace(`/appointment/${res.appointment.id}`);
      }, 3000);
    } catch (error) {
      // Sunucunun GERCEK sebebini goster. Onceden baslik sabit
      // "Randevu oluşturulamadı", alt satir da axios'un kendi metni
      // ("Request failed with status code 400") oluyordu; yani "calisma
      // saatleri disinda", "personel musait degil" gibi asil neden hicbir
      // zaman kullaniciya ulasmiyordu.
      const { message, status } = getApiError(error);
      Toast.show({
        type: 'error',
        text1: status ? message : 'Sunucuya ulaşılamadı',
        text2: status
          ? undefined
          : 'Bağlantını kontrol edip tekrar dene.',
      });
    }
  };

  const handleDone = () => {
    resetBooking();
    if (createdAppointmentId) {
      router.replace(`/appointment/${createdAppointmentId}`);
    } else {
      router.replace({ pathname: '/(tabs)', params: { tab: 'appointments' } });
    }
  };

  const couponValid = couponPreview?.valid ? couponPreview : null;
  const couponInvalidReason = couponPreview && !couponPreview.valid ? couponPreview.reason : null;

  // SUCCESS ANIMATION VIEW
  if (bookingSuccess) {
    return (
      <View style={styles.successContainer}>
        <Animated.View entering={ZoomIn.duration(500)} style={styles.successCircle}>
          <Feather name="check" size={56} color={colors.white} />
        </Animated.View>
        <Animated.Text entering={FadeIn.delay(300)} style={styles.successTitle}>
          Randevunuz Alındı!
        </Animated.Text>
        <Animated.Text entering={FadeIn.delay(500)} style={styles.successSubtitle}>
          İşletme randevu isteğinizi aldığında sizi bilgilendireceğiz. Randevu durumunu 'Randevularım' sekmesinden takip edebilirsiniz.
        </Animated.Text>
        <Animated.View entering={FadeIn.delay(700)} style={{ width: '80%', marginTop: spacing[8] }}>
          <Button title="Randevularıma Git" variant="primary" onPress={handleDone} />
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerSafeArea}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing[2]) }]}>
          <TouchableOpacity
            style={styles.headerBackButton}
            onPress={() => step > 1 ? prevStep() : router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Feather name="arrow-left" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Randevu Al</Text>
          <View style={styles.headerNextButton} />
        </View>
      </View>

      {/* Wizard Step Progress Indicator */}
      <View style={styles.stepIndicatorRow}>
        {[1, 2, 3].map((s) => (
          <View
            key={s}
            style={[
              styles.stepIndicatorLine,
              step >= s ? styles.stepLineActive : styles.stepLineInactive,
            ]}
          />
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {/* STEP 1: SERVICE & STAFF SELECTION */}
        {step === 1 && (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.stepContainer}>

            {/* Hizmet zaten seçili: kompakt kart + değiştir butonu */}
            {selectedService ? (
              <View>
                <Text style={styles.stepTitle}>Seçilen Hizmet</Text>
                <View style={styles.selectedServiceCard}>
                  <View style={styles.selectedServiceIcon}>
                    <Feather name="check-circle" size={18} color={colors.white} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.selectedServiceName}>{selectedService.name}</Text>
                    {!selectedService.isPriceHidden && selectedService.originalPrice != null && (
                      <Text style={styles.originalPrice}>
                        {selectedService.originalMaxPrice != null && selectedService.originalMaxPrice !== selectedService.originalPrice
                          ? `₺${selectedService.originalPrice} – ₺${selectedService.originalMaxPrice}`
                          : `₺${selectedService.originalPrice}`}
                      </Text>
                    )}
                    <Text style={styles.selectedServiceMeta}>
                      {selectedService.isPriceHidden
                        ? `${selectedService.durationMinutes} dk`
                        : `${selectedService.durationMinutes} dk · ₺${selectedService.price}${
                            selectedService.maxPrice != null && selectedService.maxPrice !== selectedService.price
                              ? ` – ₺${selectedService.maxPrice}`
                              : ''
                          }`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setService(null as any)}
                    style={styles.changeBtn}
                    hitSlop={8}
                  >
                    <Feather name="edit-2" size={14} color={colors.primary} />
                    <Text style={styles.changeBtnText}>Değiştir</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                <Text style={styles.stepTitle}>Hizmet Seçimi</Text>

                {/* Bölüm şeridi: "Erkek Bölümü" / "Kadın Bölümü" */}
                <SectionTabs
                  tabs={serviceSectionTabs}
                  activeKey={activeServiceSection}
                  onSelect={setServiceSectionKey}
                />

                {/* "Tümü": bölümler kapalı akordeon olarak listelenir */}
                {serviceSectionView.map((sec) => {
                  const open = openServiceSections.includes(sec.key);
                  return (
                    <View key={sec.key} style={styles.serviceSecGroup}>
                      <TouchableOpacity
                        style={styles.serviceSecHeader}
                        onPress={() => toggleServiceSection(sec.key)}
                        activeOpacity={0.7}
                      >
                        <View
                          style={[
                            styles.serviceSecDot,
                            { backgroundColor: sec.color ?? colors.outline },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.serviceSecName}>{sec.name}</Text>
                          <Text style={styles.serviceSecSub}>{sec.items.length} hizmet</Text>
                        </View>
                        <Feather
                          name={open ? 'chevron-up' : 'chevron-down'}
                          size={20}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>

                      {open && (
                        <View style={styles.serviceSecBody}>
                          {renderCategoryGroups(sec.groups)}
                        </View>
                      )}
                    </View>
                  );
                })}

                {/* Bölüm seçili ya da bölüm yok: doğrudan kategoriler */}
                {renderCategoryGroups(serviceCategoryView)}

                {serviceSectionView.length === 0 && serviceCategoryView.length === 0 && (
                  <Text style={styles.serviceEmpty}>Bu bölümde hizmet bulunmuyor.</Text>
                )}
              </>
            )}

            {selectedService && (
              <>
                <Text style={[styles.stepTitle, { marginTop: spacing[6] }]}>Uzman Seçimi</Text>
                <Text style={styles.stepSubtitle}>
                  Belirli bir uzman tercih etmiyorsanız "Fark Etmez" seçeneği ile devam edebilirsiniz.
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.staffScroll}>
                  {/* "Fark etmez" Chip */}
                  <TouchableOpacity
                    style={[styles.staffCard, selectedStaff === null && styles.staffCardSelected]}
                    onPress={() => setStaff(null)}
                  >
                    <View style={styles.anyStaffCircle}>
                      <Feather
                        name="users"
                        size={20}
                        color={selectedStaff === null ? colors.white : colors.primary}
                      />
                    </View>
                    <Text style={styles.staffName}>Fark Etmez</Text>
                  </TouchableOpacity>

                  {/* Eligible individual staffs */}
                  {eligibleStaff.map((s) => {
                    const isSelected = selectedStaff?.id === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[styles.staffCard, isSelected && styles.staffCardSelected]}
                        onPress={() => setStaff(s)}
                      >
                        <Avatar src={s.avatarUrl || undefined} name={`${s.firstName} ${s.lastName}`} size="md" />
                        <Text style={styles.staffName} numberOfLines={1}>
                          {s.firstName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}
          </Animated.View>
        )}

        {/* STEP 2: DATE & TIME SLOT SELECTION */}
        {step === 2 && (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Tarih Seçimi</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateScroll}>
              {calendarDates.map((d, index) => {
                const dateString = format(d, 'yyyy-MM-dd');
                const isSelected = selectedDate === dateString;
                const isToday = index === 0;

                return (
                  <TouchableOpacity
                    key={index}
                    style={[styles.dateCard, isSelected && styles.dateCardSelected]}
                    onPress={() => setDate(dateString)}
                  >
                    <Text style={[styles.dateDayName, isSelected && styles.dateTextSelected]}>
                      {format(d, 'EEE', { locale: tr })}
                    </Text>
                    <Text style={[styles.dateDayNum, isSelected && styles.dateTextSelected]}>
                      {format(d, 'd')}
                    </Text>
                    {isToday && (
                      <Text style={[styles.todayLabel, isSelected && styles.todayLabelSelected]}>
                        Bugün
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {selectedDate && (
              <>
                <Text style={[styles.stepTitle, { marginTop: spacing[6] }]}>Saat Seçimi</Text>
                {slotsLoading ? (
                  <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing[6] }} />
                ) : slots.length === 0 ? (
                  <View style={styles.emptySlots}>
                    <Feather name="calendar" size={24} color={colors.textTertiary} />
                    <Text style={styles.emptySlotsText}>Seçilen tarihte uygun saat bulunmamaktadır.</Text>
                  </View>
                ) : (
                  <View style={styles.slotsContainer}>
                    {/* Slot var ama hepsi dolu: bos-durum yerine grid + kisa not */}
                    {slots.every((slot) => slot.isAvailable === false) && (
                      <Text style={styles.allSlotsFullText}>
                        Bu tarihte tüm saatler dolu — farklı bir tarih deneyin.
                      </Text>
                    )}
                    {availablePeriods.length > 1 && (
                      <View style={styles.periodControl}>
                        {availablePeriods.map((period) => {
                          const isActive = activePeriod === period.key;
                          return (
                            <TouchableOpacity
                              key={period.key}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isActive }}
                              style={[styles.periodButton, isActive && styles.periodButtonActive]}
                              onPress={() => setActivePeriod(period.key)}
                            >
                              <Text
                                style={[
                                  styles.periodButtonText,
                                  isActive && styles.periodButtonTextActive,
                                ]}
                              >
                                {period.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    <View style={styles.slotGrid}>
                      {groupedSlots[activePeriod].map((slot) => {
                        const isFull = slot.isAvailable === false;
                        // Dolu slot secili olamaz
                        const isSelected = !isFull && selectedSlot?.startTime === slot.startTime;
                        return (
                          <TouchableOpacity
                            key={slot.startTime}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected, disabled: isFull }}
                            accessibilityLabel={
                              isFull ? `${slot.startTime} dolu` : `${slot.startTime} randevu saati`
                            }
                            disabled={isFull}
                            style={[
                              styles.slotChip,
                              isSelected && styles.slotChipSelected,
                              isFull && styles.slotChipFull,
                            ]}
                            onPress={() =>
                              setTimeSlot({ startTime: slot.startTime, endTime: slot.endTime })
                            }
                          >
                            <Text
                              style={[
                                styles.slotText,
                                isSelected && styles.slotTextSelected,
                                isFull && styles.slotTextFull,
                              ]}
                            >
                              {slot.startTime}
                            </Text>
                            {isFull && <Text style={styles.slotFullLabel}>Dolu</Text>}
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {selectedSlot && selectedService && (
                      <View style={styles.selectedTimeSummary}>
                        <Feather name="clock" size={16} color={colors.primary} />
                        <Text style={styles.selectedTimeSummaryText}>
                          {selectedSlot.startTime} - {selectedSlot.endTime} |{' '}
                          {totals.totalDuration} dk
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </>
            )}
          </Animated.View>
        )}

        {/* STEP 3: CONFIRMATION SUMMARY */}
        {step === 3 && selectedService && selectedDate && selectedSlot && (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Randevu Özeti</Text>
            
            <Card style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>İşletme</Text>
                <Text style={styles.summaryVal}>{business.name}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Hizmet</Text>
                <Text style={styles.summaryVal}>{selectedServices.map((service) => service.name).join(', ')}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Süre</Text>
                <Text style={styles.summaryVal}>{`${totals.totalDuration} dk`}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Uzman</Text>
                <Text style={styles.summaryVal}>
                  {selectedStaff ? `${selectedStaff.firstName} ${selectedStaff.lastName}` : 'Fark Etmez'}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tarih & Saat</Text>
                <Text style={styles.summaryVal}>
                  {`${format(new Date(selectedDate), 'dd MMMM yyyy', { locale: tr })} - ${selectedSlot.startTime}`}
                </Text>
              </View>
              <View style={[styles.summaryRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                <Text style={styles.totalLabel}>Toplam Tutar</Text>
                <View style={{ alignItems: 'flex-end' }}>
                  {totals.hasHiddenPrice ? (
                    <Text style={styles.summaryVal}>Fiyat işletmede belirlenecek</Text>
                  ) : (
                    <>
                      {totals.hasDiscount && (
                        <Text style={styles.originalPrice}>
                          {totals.originalMaxPrice !== totals.originalMinPrice
                            ? `${totals.originalMinPrice} – ${totals.originalMaxPrice} TL`
                            : `${totals.originalMinPrice} TL`}
                        </Text>
                      )}
                      <Text style={styles.totalVal}>
                        {totals.maxPrice !== totals.minPrice
                          ? `${totals.minPrice} – ${totals.maxPrice} TL`
                          : `${totals.minPrice} TL`}
                      </Text>
                    </>
                  )}
                </View>
              </View>
            </Card>

            {/* ── Kupon (isteğe bağlı) ────────────────────────────────────
                Randevu anında para tahsil edilmiyor: kod burada indirim
                UYGULAMAZ, hakkı DÜŞÜRMEZ. Yalnızca kasaya taşınan bir
                niyet. Bu yüzden yukarıdaki tutar değişmez, kupon ayrı bir
                satır olarak durur. */}
            <View style={styles.couponBox}>
              <TouchableOpacity
                style={styles.couponToggle}
                onPress={() => setCouponOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: couponOpen }}
                activeOpacity={0.7}
              >
                <Feather name="tag" size={16} color={colors.primary} />
                <Text style={styles.couponToggleText}>Kupon kodun var mı?</Text>
                <Feather
                  name={couponOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textTertiary}
                />
              </TouchableOpacity>

              {couponOpen && (
                <View style={styles.couponBody}>
                  <View style={styles.couponRow}>
                    <View style={styles.couponInputWrap}>
                      <TextInput
                        style={styles.couponInput}
                        value={couponCode}
                        onChangeText={handleCouponCodeChange}
                        placeholder="Örn. YENI20"
                        placeholderTextColor={colors.textTertiary}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        maxLength={40}
                        returnKeyType="done"
                        onSubmitEditing={() => void handleApplyCoupon()}
                      />
                      {couponCode.length > 0 && (
                        <TouchableOpacity
                          onPress={() => handleCouponCodeChange('')}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Kupon kodunu temizle"
                        >
                          <Feather name="x" size={16} color={colors.textTertiary} />
                        </TouchableOpacity>
                      )}
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.couponApplyBtn,
                        (couponCode.length === 0 || couponChecking) && styles.couponApplyBtnDisabled,
                      ]}
                      onPress={() => void handleApplyCoupon()}
                      disabled={couponCode.length === 0 || couponChecking}
                      accessibilityRole="button"
                    >
                      {couponChecking ? (
                        <ActivityIndicator size="small" color={colors.white} />
                      ) : (
                        <Text style={styles.couponApplyText}>Uygula</Text>
                      )}
                    </TouchableOpacity>
                  </View>

                  {couponValid && (
                    <View style={styles.couponResultRow}>
                      <Feather name="check-circle" size={14} color={colors.success} />
                      <Text style={styles.couponValidText}>
                        {`${couponValid.code} geçerli — kasada ${formatKurusAsTl(couponValid.discount)} TL indirim uygulanacak`}
                      </Text>
                    </View>
                  )}

                  {/* Sunucudan gelen sebep olduğu gibi gösterilir. */}
                  {couponInvalidReason && (
                    <View style={styles.couponResultRow}>
                      <Feather name="alert-circle" size={14} color={colors.error} />
                      <Text style={styles.couponInvalidText}>{couponInvalidReason}</Text>
                    </View>
                  )}

                  {couponCheckError && (
                    <View style={styles.couponResultRow}>
                      <Feather name="wifi-off" size={14} color={colors.textSecondary} />
                      <Text style={[styles.couponHint, { flex: 1 }]}>{couponCheckError}</Text>
                    </View>
                  )}

                  <Text style={styles.couponHint}>
                    Kupon şimdi düşülmez, indirim kasada uygulanır. Kodun olmasa da
                    randevunu alabilirsin.
                  </Text>
                </View>
              )}
            </View>

            <Text style={[styles.stepTitle, { marginTop: spacing[6] }]}>Ek Hizmetler</Text>
            <Text style={styles.stepSubtitle}>Aynı personelin sunduğu hizmetleri randevunun peşine ekleyebilirsin.</Text>
            <View style={styles.extraServicesBox}>
              {addableServices.map((service) => {
                const isPrimary = service.id === selectedService.id;
                const selected = isPrimary || extraServiceIds.includes(service.id);
                return (
                  <TouchableOpacity
                    key={service.id}
                    style={[styles.extraServiceRow, selected && styles.extraServiceRowSelected]}
                    onPress={() => toggleExtraService(service.id)}
                    disabled={isPrimary}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.extraServiceName}>{service.name}{isPrimary ? ' (seçili)' : ''}</Text>
                      {!service.isPriceHidden && service.originalPrice != null && <Text style={styles.originalPrice}>{service.originalPrice} TL</Text>}
                      <Text style={styles.extraServiceMeta}>
                        {service.isPriceHidden
                          ? `${service.durationMinutes} dk`
                          : `${service.durationMinutes} dk · ${service.maxPrice != null && service.maxPrice !== service.price ? `${service.price} – ${service.maxPrice} TL` : `${service.price} TL`}`}
                      </Text>
                    </View>
                    <Feather name={selected ? 'check-circle' : 'circle'} size={18} color={selected ? colors.primary : colors.textTertiary} />
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.stepTitle, { marginTop: spacing[6] }]}>Randevu Notu (İsteğe Bağlı)</Text>
            <TextInput
              placeholder="İşletmeye iletmek istediğiniz özel bir not var mı?"
              placeholderTextColor={colors.textTertiary}
              style={styles.notesInput}
              multiline
              numberOfLines={4}
              maxLength={200}
              value={notes}
              onChangeText={setNotes}
            />
            <Text style={styles.notesLength}>{`${notes.length}/200`}</Text>
          </Animated.View>
        )}
      </ScrollView>

      {/* FOOTER WIZARD NAVIGATION BUTTONS */}
      <View style={[styles.bookingFooter, { paddingBottom: Math.max(insets.bottom, spacing[3]) }]}>
        {step === 1 && (
          <Button
            title="Devam Et"
            variant="primary"
            style={{ flex: 2 }}
            disabled={!selectedService}
            onPress={nextStep}
          />
        )}

        {step === 2 && (
          <Button
            title="Devam Et"
            variant="primary"
            style={{ flex: 2 }}
            disabled={!selectedDate || !selectedSlot}
            onPress={nextStep}
          />
        )}

        {step === 3 && (
          <Button
            title={isAuthenticated ? 'Onayla ve Bitir' : 'Giriş Yap ve Onayla'}
            variant="primary"
            style={{ flex: 2 }}
            loading={createAppointmentMutation.isPending || couponChecking}
            onPress={handleConfirmBooking}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerSafeArea: {
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
    backgroundColor: colors.background,
  },
  headerBackButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerNextButton: {
    minWidth: 70,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[2],
  },
  headerButtonText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.primary,
  },
  headerTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing[2],
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    height: 4,
    backgroundColor: colors.border,
  },
  stepIndicatorLine: {
    flex: 1,
    height: '100%',
  },
  stepLineActive: {
    backgroundColor: colors.primary,
  },
  stepLineInactive: {
    backgroundColor: colors.border,
  },
  scrollContent: {
    padding: spacing[4],
    paddingBottom: 100,
  },
  stepContainer: {
    flex: 1,
  },
  stepTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing[3],
  },
  // Bölüm akordeonu: hizmet kartından bir kademe baskın dursun diye dolgulu
  // zemin + renk noktası. İkon/emoji yok, ayırt edicilik renkte.
  serviceSecGroup: { marginBottom: spacing[3] },
  serviceSecHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
  },
  serviceSecDot: { width: 10, height: 10, borderRadius: 5 },
  serviceSecName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  serviceSecSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  // Açılan bölümün içeriği: sola girinti, hangi bölüme ait olduğu görünsün.
  serviceSecBody: { paddingLeft: spacing[3], paddingTop: spacing[3] },

  // Kategori başlığı: kart değil, listeyi ikiye ayıran hafif bir ayraç.
  serviceCatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[2],
    marginTop: spacing[1],
  },
  serviceCatName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textSecondary,
  },
  serviceCatCount: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  serviceEmpty: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: spacing[4],
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing[4],
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceCardSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  serviceName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  serviceDuration: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  servicePrice: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  originalPrice: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    textDecorationLine: 'line-through',
    marginBottom: 2,
  },
  campaignText: {
    fontSize: 11,
    color: '#E11D48',
    fontWeight: fontWeight.bold,
    marginTop: 3,
  },
  serviceTextSelected: {
    color: colors.primary,
  },

  // Seçili hizmet kompakt kart (hizmet zaten seçildiyse)
  selectedServiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[3],
    backgroundColor: colors.primary + '0C',
    borderWidth: 1.5,
    borderColor: colors.primary + '55',
    borderRadius: radius.lg,
    marginBottom: spacing[3],
  },
  selectedServiceIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedServiceName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  selectedServiceMeta: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  changeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.primary + '15',
  },
  changeBtnText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.primary,
  },
  staffScroll: {
    flexDirection: 'row',
    paddingVertical: spacing[2],
  },
  staffCard: {
    alignItems: 'center',
    padding: spacing[3],
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginRight: spacing[3],
    width: 100,
    borderWidth: 1,
    borderColor: colors.border,
  },
  staffCardSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  anyStaffCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[2],
  },
  staffName: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    marginTop: spacing[1],
    textAlign: 'center',
  },
  stepSubtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing[2],
    lineHeight: fontSize.sm * 1.4,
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
  todayLabelSelected: {
    color: colors.white,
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
  slotsContainer: {
    gap: spacing[3],
  },
  periodControl: {
    flexDirection: 'row',
    padding: spacing[1],
    backgroundColor: colors.surfaceContainer,
    borderRadius: radius.md,
  },
  periodButton: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  periodButtonActive: {
    backgroundColor: colors.surfaceBright,
    ...shadow.sm,
  },
  periodButtonText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textTertiary,
  },
  periodButtonTextActive: {
    color: colors.textPrimary,
    fontWeight: fontWeight.semibold,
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
  allSlotsFullText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginBottom: spacing[2],
  },
  // Dolu slot: soluk, kesikli cerceve, tiklanamaz
  slotChipFull: {
    backgroundColor: colors.surfaceContainer,
    borderStyle: 'dashed',
    opacity: 0.7,
  },
  slotTextFull: {
    color: colors.textTertiary,
    textDecorationLine: 'line-through',
  },
  slotFullLabel: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    lineHeight: 12,
  },
  selectedTimeSummary: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    borderRadius: radius.md,
    backgroundColor: colors.accentLight,
  },
  selectedTimeSummaryText: {
    fontSize: fontSize.sm,
    color: colors.primaryContainer,
    fontWeight: fontWeight.semibold,
  },
  summaryCard: {
    padding: spacing[4],
    gap: spacing[3],
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  summaryLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  summaryVal: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  totalLabel: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
  },
  totalVal: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  // ── Kupon alanı ──
  couponBox: {
    marginTop: spacing[3],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  couponToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[3],
  },
  couponToggleText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  couponBody: {
    paddingHorizontal: spacing[3],
    paddingBottom: spacing[3],
    gap: spacing[2],
  },
  couponRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  couponInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    height: 44,
    paddingHorizontal: spacing[3],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
  },
  couponInput: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    padding: 0,
  },
  couponApplyBtn: {
    height: 44,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  couponApplyBtnDisabled: {
    opacity: 0.5,
  },
  couponApplyText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.white,
  },
  couponResultRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
  },
  couponValidText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.success,
    lineHeight: fontSize.sm * 1.4,
  },
  couponInvalidText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.error,
    lineHeight: fontSize.sm * 1.4,
  },
  couponHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    lineHeight: fontSize.xs * 1.4,
  },
  extraServicesBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    marginBottom: spacing[2],
  },
  extraServiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    padding: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  extraServiceRowSelected: {
    backgroundColor: colors.primaryLight,
  },
  extraServiceName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  extraServiceMeta: {
    marginTop: 2,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  notesInput: {
    height: 100,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing[3],
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  notesLength: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    alignSelf: 'flex-end',
    marginTop: spacing[1],
  },
  bookingFooter: {
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  // SUCCESS PAGE STYLES
  successContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[6],
  },
  successCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[6],
    ...shadow.lg,
  },
  successTitle: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing[2],
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: fontSize.md * 1.5,
    paddingHorizontal: spacing[4],
  },
});
