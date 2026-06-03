import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
  ScrollView,
  Image,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { MiniMapPreview } from '@/components/maps/MiniMapPreview';
import { useApiQuery } from '@/hooks/useApi';
import { useBookingStore } from '@/stores/booking.store';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const COVER_HEIGHT = 220;

interface BusinessDetail {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  phone: string;
  email?: string | null;
  website?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  isVerified: boolean;
  avgRating: number;
  reviewCount: number;
  category?: { id: string; name: string; slug: string } | null;
  address?: {
    street: string;
    city: string;
    district?: string | null;
    latitude: number;
    longitude: number;
  } | null;
  businessHours: Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }>;
  services: Array<{
    id: string;
    name: string;
    description?: string | null;
    durationMinutes: number;
    price: number;
    currency: string;
    categoryId?: string | null;
    category?: { id: string; name: string; icon?: string | null } | null;
  }>;
  staff: Array<{
    id: string;
    firstName: string;
    lastName: string;
    avatarUrl?: string | null;
    bio?: string | null;
  }>;
  reviews: Array<{
    rating: number;
    comment?: string | null;
    customerFirstName: string;
    createdAt: string;
  }>;
  images: Array<{ id: string; url: string; sortOrder: number }>;
}

// ─── Lightbox Modal ───────────────────────────────────────────────────────────
function ImageLightbox({
  images,
  initialIndex,
  visible,
  onClose,
}: {
  images: Array<{ id: string; url: string }>;
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
}) {
  const flatRef = useRef<FlatList>(null);
  const [current, setCurrent] = useState(initialIndex);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setCurrent(idx);
  };

  // Reset to correct slide when opening
  const handleShow = () => {
    setTimeout(() => {
      flatRef.current?.scrollToIndex({ index: initialIndex, animated: false });
      setCurrent(initialIndex);
    }, 50);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onShow={handleShow}
      onRequestClose={onClose}
    >
      <StatusBar hidden />
      <View style={lb.container}>
        {/* Close */}
        <TouchableOpacity style={lb.closeBtn} onPress={onClose}>
          <Feather name="x" size={24} color={colors.white} />
        </TouchableOpacity>

        {/* Counter */}
        <View style={lb.counter}>
          <Text style={lb.counterText}>{current + 1} / {images.length}</Text>
        </View>

        {/* Pager */}
        <FlatList
          ref={flatRef}
          data={images}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          getItemLayout={(_, index) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * index,
            index,
          })}
          renderItem={({ item }) => (
            <View style={lb.slide}>
              <Image
                source={{ uri: item.url }}
                style={lb.image}
                resizeMode="contain"
              />
            </View>
          )}
        />

        {/* Dots */}
        {images.length > 1 && (
          <View style={lb.dots}>
            {images.map((_, i) => (
              <View key={i} style={[lb.dot, i === current && lb.dotActive]} />
            ))}
          </View>
        )}
      </View>
    </Modal>
  );
}

const lb = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  counterText: {
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  slide: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT * 0.75,
  },
  dots: {
    position: 'absolute',
    bottom: 50,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  dotActive: {
    backgroundColor: colors.white,
    width: 18,
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function BusinessProfileScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const setBookingBusiness = useBookingStore((s) => s.setBusiness);
  const setBookingService = useBookingStore((s) => s.setService);

  const [isFavorited, setIsFavorited] = useState(false);
  const [showAllHours, setShowAllHours] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxVisible, setLightboxVisible] = useState(false);

  const { data: business, isLoading, error } = useApiQuery<BusinessDetail>(
    ['business-detail', slug],
    `/api/businesses/${slug}`,
  );

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>İşletme yükleniyor...</Text>
      </View>
    );
  }

  if (error || !business) {
    return (
      <View style={styles.errorContainer}>
        <Feather name="alert-circle" size={48} color={colors.error} />
        <Text style={styles.errorText}>İşletme bilgisi yüklenemedi.</Text>
        <Button title="Geri Dön" onPress={() => router.back()} style={{ marginTop: spacing[4] }} />
      </View>
    );
  }

  const handleOpenMap = () => {
    if (!business.address) return;
    const { latitude, longitude } = business.address;
    const label = encodeURIComponent(`${business.name}`);
    const url = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}&query_place_id=${label}`;
    void Linking.openURL(url);
  };

  const handleSelectService = (service: typeof business.services[number]) => {
    setBookingBusiness(business.id, business.slug, business.name);
    setBookingService({
      id: service.id,
      name: service.name,
      durationMinutes: service.durationMinutes,
      price: service.price,
      currency: service.currency,
    });
    router.push(`/business/${business.id}/book`);
  };

  const handleBookingCTA = () => {
    setBookingBusiness(business.id, business.slug, business.name);
    router.push(`/business/${business.id}/book`);
  };

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
    setLightboxVisible(true);
  };

  // Cover: first gallery image → coverUrl → placeholder
  const coverSource =
    business.images?.length > 0
      ? { uri: business.images[0].url }
      : business.coverUrl
      ? { uri: business.coverUrl }
      : require('@/assets/images/placeholder-cover.png');

  const today = new Date().getDay();
  const todayHours = business.businessHours.find((h) => h.dayOfWeek === today);

  const getDayName = (day: number) => {
    const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    return days[day];
  };

  const galleryImages = (business.images ?? []).map((img) => ({ id: img.id, url: img.url }));

  return (
    <View style={styles.container}>
      {/* Lightbox */}
      <ImageLightbox
        images={galleryImages}
        initialIndex={lightboxIndex}
        visible={lightboxVisible}
        onClose={() => setLightboxVisible(false)}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* ── Cover ── */}
        <TouchableOpacity
          activeOpacity={galleryImages.length > 0 ? 0.9 : 1}
          onPress={() => galleryImages.length > 0 && openLightbox(0)}
          style={styles.coverContainer}
        >
          <Image source={coverSource} style={styles.coverImage} resizeMode="cover" />

          {/* Photo count badge */}
          {galleryImages.length > 1 && (
            <View style={styles.photoBadge}>
              <Feather name="image" size={12} color={colors.white} />
              <Text style={styles.photoBadgeText}>{galleryImages.length} fotoğraf</Text>
            </View>
          )}

          {/* Header buttons */}
          <View style={styles.overlayHeader}>
            <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
              <Feather name="arrow-left" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerBtn} onPress={() => setIsFavorited(!isFavorited)}>
              <Feather
                name="heart"
                size={20}
                color={isFavorited ? colors.secondary : colors.textPrimary}
              />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>

        {/* ── Avatar + Info ── */}
        <View style={styles.profileSection}>
          <View style={styles.avatarContainer}>
            <Avatar
              src={business.avatarUrl || undefined}
              name={business.name}
              size="xl"
              style={styles.avatar}
            />
          </View>

          <Text style={styles.name}>{business.name}</Text>

          <View style={styles.categoryRow}>
            {business.category && (
              <Badge variant="primary" style={{ marginRight: spacing[2] }}>
                {business.category.name}
              </Badge>
            )}
            <View style={styles.ratingRow}>
              <Feather name="star" size={14} color={colors.star} style={{ marginRight: 4 }} />
              <Text style={styles.ratingVal}>{business.avgRating.toFixed(1)}</Text>
              <Text style={styles.ratingCount}>{`(${business.reviewCount} yorum)`}</Text>
            </View>
          </View>

          {business.description && (
            <Text style={styles.description}>{business.description}</Text>
          )}
        </View>

        {/* ── Gallery thumbnails ── */}
        {galleryImages.length > 0 && (
          <View style={styles.gallerySection}>
            <Text style={styles.sectionHeaderTitle}>Fotoğraflar</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.galleryScroll}
            >
              {galleryImages.map((img, i) => (
                <TouchableOpacity
                  key={img.id}
                  activeOpacity={0.8}
                  onPress={() => openLightbox(i)}
                >
                  <Image
                    source={{ uri: img.url }}
                    style={styles.galleryThumb}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── Address & Map ── */}
        {business.address && (
          <Card style={styles.sectionCard}>
            <Text style={styles.cardTitle}>Konum & Adres</Text>
            <Text style={styles.addressText}>
              {`${business.address.street}, ${business.address.district || ''} ${business.address.city}`}
            </Text>
            <TouchableOpacity activeOpacity={0.9} onPress={handleOpenMap} style={styles.mapContainer}>
              <MiniMapPreview
                style={styles.map}
                latitude={business.address.latitude}
                longitude={business.address.longitude}
                title={business.name}
              />
              <View style={styles.mapOverlay}>
                <Feather name="map" size={16} color={colors.white} style={{ marginRight: 6 }} />
                <Text style={styles.mapOverlayText}>Haritada Aç</Text>
              </View>
            </TouchableOpacity>
          </Card>
        )}

        {/* ── Business Hours ── */}
        <Card style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.hoursHeader}
            activeOpacity={0.7}
            onPress={() => setShowAllHours(!showAllHours)}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Çalışma Saatleri</Text>
              <Text style={styles.todayHoursText}>
                {todayHours?.isClosed
                  ? 'Bugün Kapalı'
                  : `Bugün: ${todayHours?.openTime} - ${todayHours?.closeTime}`}
              </Text>
            </View>
            <Feather
              name={showAllHours ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={colors.textSecondary}
            />
          </TouchableOpacity>

          {showAllHours && (
            <View style={styles.hoursList}>
              {business.businessHours.map((h) => (
                <View key={h.dayOfWeek} style={[styles.hoursRow, h.dayOfWeek === today && styles.hoursRowToday]}>
                  <Text style={[styles.hoursDay, h.dayOfWeek === today && styles.hoursDayToday]}>
                    {getDayName(h.dayOfWeek)}
                  </Text>
                  <Text style={styles.hoursTime}>
                    {h.isClosed ? 'Kapalı' : `${h.openTime} - ${h.closeTime}`}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Card>

        {/* ── Services (Kategori bazlı accordion) ── */}
        <View style={styles.servicesSection}>
          <Text style={styles.sectionHeaderTitle}>Hizmetlerimiz</Text>
          {business.services.length === 0 ? (
            <Text style={styles.emptySectionText}>Kayıtlı aktif hizmet bulunmamaktadır.</Text>
          ) : (
            <ServiceCategoryGroups
              services={business.services}
              onSelect={handleSelectService}
            />
          )}
        </View>

        {/* ── Staff ── */}
        <View style={styles.staffSection}>
          <Text style={[styles.sectionHeaderTitle, { paddingHorizontal: spacing[4] }]}>Ekibimiz</Text>
          {business.staff.length === 0 ? (
            <Text style={[styles.emptySectionText, { paddingHorizontal: spacing[4] }]}>
              Kayıtlı personel bulunmamaktadır.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.staffScroll}>
              {business.staff.map((member) => (
                <View key={member.id} style={styles.staffItem}>
                  <Avatar
                    src={member.avatarUrl || undefined}
                    name={`${member.firstName} ${member.lastName}`}
                    size="lg"
                    style={{ marginBottom: spacing[2] }}
                  />
                  <Text style={styles.staffNameText}>
                    {`${member.firstName} ${member.lastName}`}
                  </Text>
                  <Text style={styles.staffBio} numberOfLines={2}>
                    {member.bio || 'Uzman Stilist'}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        {/* ── Reviews ── */}
        <View style={[styles.reviewsSection, { marginBottom: spacing[12] }]}>
          <Text style={styles.sectionHeaderTitle}>Değerlendirmeler</Text>
          {business.reviews.length === 0 ? (
            <Text style={styles.emptySectionText}>Bu işletmeye henüz değerlendirme yapılmamış.</Text>
          ) : (
            business.reviews.slice(0, 3).map((r, index) => (
              <Card key={index} style={styles.reviewItem}>
                <View style={styles.reviewHeader}>
                  <Text style={styles.reviewCustomer}>{r.customerFirstName}</Text>
                  <View style={styles.ratingRow}>
                    <Feather name="star" size={12} color={colors.star} style={{ marginRight: 2 }} />
                    <Text style={styles.reviewRating}>{r.rating}</Text>
                  </View>
                </View>
                {r.comment && <Text style={styles.reviewComment}>{r.comment}</Text>}
                <Text style={styles.reviewDate}>
                  {new Date(r.createdAt).toLocaleDateString('tr-TR')}
                </Text>
              </Card>
            ))
          )}
        </View>
      </ScrollView>

      {/* ── Sticky Booking Bar ── */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomBarTextContainer}>
          <Text style={styles.bottomBarLabel}>Uygun Saatler İçin</Text>
          <Text style={styles.bottomBarValue}>Şimdi Randevu Al</Text>
        </View>
        <Button
          title="Randevu Al"
          variant="primary"
          style={styles.bottomBarBtn}
          onPress={handleBookingCTA}
        />
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  loadingText: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: spacing[2] },
  errorContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[8] },
  errorText: { fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center' },
  scrollContent: { paddingBottom: 100 },

  // Cover
  coverContainer: { height: COVER_HEIGHT, backgroundColor: colors.primaryLight },
  coverImage: { width: '100%', height: '100%' },
  photoBadge: {
    position: 'absolute',
    bottom: spacing[3],
    right: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  photoBadgeText: { color: colors.white, fontSize: fontSize.xs, fontWeight: fontWeight.semibold },
  overlayHeader: {
    position: 'absolute',
    top: spacing[12],
    left: spacing[4],
    right: spacing[4],
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },

  // Profile section
  profileSection: {
    alignItems: 'center',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[4],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  avatarContainer: {
    marginTop: -48,
    padding: 4,
    backgroundColor: colors.background,
    borderRadius: radius.full,
    elevation: 4,
  },
  avatar: { borderWidth: 2, borderColor: colors.background },
  name: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    marginTop: spacing[2],
    textAlign: 'center',
  },
  categoryRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing[2] },
  ratingRow: { flexDirection: 'row', alignItems: 'center' },
  ratingVal: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginRight: 4 },
  ratingCount: { fontSize: fontSize.xs, color: colors.textTertiary },
  description: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[3],
    lineHeight: fontSize.md * 1.4,
  },

  // Gallery thumbnails
  gallerySection: { marginTop: spacing[6], paddingHorizontal: spacing[4] },
  galleryScroll: { gap: spacing[2], paddingBottom: spacing[1] },
  galleryThumb: {
    width: 110,
    height: 82,
    borderRadius: radius.md,
  },

  // Cards
  sectionCard: { marginHorizontal: spacing[4], marginTop: spacing[4], padding: spacing[4] },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary, marginBottom: spacing[2] },
  addressText: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: fontSize.sm * 1.4 },
  mapContainer: { height: 120, borderRadius: radius.md, overflow: 'hidden', marginTop: spacing[3], borderWidth: 1, borderColor: colors.border },
  map: { width: '100%', height: '100%' },
  mapOverlay: {
    position: 'absolute',
    bottom: spacing[2],
    right: spacing[2],
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.overlay,
    paddingVertical: spacing[1],
    paddingHorizontal: spacing[3],
    borderRadius: radius.full,
  },
  mapOverlayText: { fontSize: fontSize.xs, color: colors.white, fontWeight: fontWeight.semibold },

  // Hours
  hoursHeader: { flexDirection: 'row', alignItems: 'center' },
  todayHoursText: { fontSize: fontSize.sm, color: colors.textSecondary },
  hoursList: { marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.border, gap: spacing[2] },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  hoursRowToday: { backgroundColor: colors.primaryLight, paddingHorizontal: spacing[2], borderRadius: radius.sm },
  hoursDay: { fontSize: fontSize.sm, color: colors.textSecondary },
  hoursDayToday: { color: colors.primary, fontWeight: fontWeight.semibold },
  hoursTime: { fontSize: fontSize.sm, color: colors.textPrimary },

  // Services
  servicesSection: { marginTop: spacing[6], paddingHorizontal: spacing[4] },
  sectionHeaderTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, marginBottom: spacing[3] },
  serviceItem: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing[4], marginBottom: spacing[3] },
  serviceDetails: { flex: 1, marginRight: spacing[3] },
  serviceName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  serviceDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: spacing[1], lineHeight: fontSize.xs * 1.3 },
  serviceMetaRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing[2] },
  serviceMetaText: { fontSize: fontSize.xs, color: colors.textTertiary },
  serviceActions: { alignItems: 'flex-end', justifyContent: 'space-between' },
  servicePrice: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primary, marginBottom: spacing[2] },
  emptySectionText: { fontSize: fontSize.sm, color: colors.textTertiary, fontStyle: 'italic', paddingLeft: spacing[2] },

  // Staff
  staffSection: { marginTop: spacing[6] },
  staffScroll: { paddingHorizontal: spacing[4], paddingBottom: spacing[2] },
  staffItem: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: spacing[3],
    borderRadius: radius.md,
    marginRight: spacing[3],
    width: 120,
    borderWidth: 1,
    borderColor: colors.border,
  },
  staffNameText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary, textAlign: 'center' },
  staffBio: { fontSize: fontSize.xs, color: colors.textSecondary, textAlign: 'center', marginTop: spacing[1] },

  // Reviews
  reviewsSection: { marginTop: spacing[6], paddingHorizontal: spacing[4] },
  reviewItem: { padding: spacing[4], marginBottom: spacing[3] },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewCustomer: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  reviewRating: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginLeft: 2 },
  reviewComment: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: spacing[2], lineHeight: fontSize.sm * 1.3 },
  reviewDate: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[2] },

  // Bottom bar
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[4],
    zIndex: 100,
  },
  bottomBarTextContainer: { flex: 1 },
  bottomBarLabel: { fontSize: fontSize.xs, color: colors.textTertiary },
  bottomBarValue: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  bottomBarBtn: { flex: 1, maxWidth: 160 },

  // Service Category Accordion
  catGroup: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border + '40',
    marginBottom: spacing[2],
    overflow: 'hidden',
  },
  catHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing[3],
  },
  catTitle: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  catCount: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  catService: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing[3],
    borderTopWidth: 1,
    borderTopColor: colors.border + '30',
    gap: spacing[3],
  },
  catServiceName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  catServiceDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  catServiceMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  catServicePrice: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primary, marginBottom: spacing[1] },
});

// ─── Service Category Accordion Component ─────────────────────────────────────
type ServiceItem = {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  currency: string;
  categoryId?: string | null;
  category?: { id: string; name: string; icon?: string | null } | null;
};

function ServiceCategoryGroups({
  services,
  onSelect,
}: {
  services: ServiceItem[];
  onSelect: (s: ServiceItem) => void;
}) {
  const groups = React.useMemo(() => {
    const map = new Map<string, { name: string; icon?: string | null; services: ServiceItem[] }>();
    services.forEach((s) => {
      const cid = s.categoryId ?? 'uncategorized';
      const cname = s.category?.name ?? 'Diğer';
      if (!map.has(cid)) map.set(cid, { name: cname, icon: s.category?.icon ?? null, services: [] });
      map.get(cid)!.services.push(s);
    });
    return Array.from(map.entries());
  }, [services]);

  // Tek kategori varsa default açık; çok kategori varsa hepsi açık başlasın
  const [open, setOpen] = useState<string[]>(() => groups.map(([id]) => id));
  const toggle = (id: string) =>
    setOpen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <View>
      {groups.map(([id, group]) => {
        const isOpen = open.includes(id);
        return (
          <View key={id} style={styles.catGroup}>
            <TouchableOpacity
              style={styles.catHeader}
              onPress={() => toggle(id)}
              activeOpacity={0.7}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.catTitle}>{group.name}</Text>
                <Text style={styles.catCount}>{group.services.length} hizmet</Text>
              </View>
              <Feather
                name={isOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textTertiary}
              />
            </TouchableOpacity>
            {isOpen &&
              group.services.map((service) => (
                <View key={service.id} style={styles.catService}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catServiceName}>{service.name}</Text>
                    {service.description ? (
                      <Text style={styles.catServiceDesc} numberOfLines={2}>
                        {service.description}
                      </Text>
                    ) : null}
                    <Text style={styles.catServiceMeta}>{service.durationMinutes} dk</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.catServicePrice}>
                      {service.price} {service.currency === 'TRY' ? '₺' : service.currency}
                    </Text>
                    <Button
                      title="Seç"
                      size="sm"
                      variant="outline"
                      onPress={() => onSelect(service)}
                    />
                  </View>
                </View>
              ))}
          </View>
        );
      })}
    </View>
  );
}
