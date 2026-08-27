'use client';
import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { resolveImageUrl } from '@/utils/resolve-url';
import { useAuthStore } from '@/stores/auth.store';
import Toast from 'react-native-toast-message';
import { useBookingStore } from '@/stores/booking.store';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { StarRating } from '@/components/ui/StarRating';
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

const { width: W, height: H } = Dimensions.get('window');
const GALLERY_H = 260;
type Tab = 'services' | 'portfolio' | 'reviews' | 'team' | 'details';

// ─── Types ────────────────────────────────────────────────────────────────────
interface BusinessDetail {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  phone: string;
  email?: string | null;
  website?: string | null;
  socialLinks?: { platform: string; url: string }[];
  avatarUrl?: string | null;
  coverUrl?: string | null;
  isVerified: boolean;
  avgRating: number;
  reviewCount: number;
  category?: { id: string; name: string; slug: string } | null;
  /**
   * İşletmenin tanımladığı bölümler ("Erkek Bölümü", "Kadın Bölümü"…).
   * Sunucu yalnızca AKTİF olanları döner; gizlenen bölüm listede yoktur.
   */
  sections?: Array<{ id: string; name: string; color?: string | null }>;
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
    /** Bağlı olduğu bölüm; null = bölümsüz ("Genel"). */
    sectionId?: string | null;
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
  portfolioImages?: Array<{ id: string; url: string; caption?: string | null; sortOrder: number }>;
}

const DAY_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// ─── Lightbox ─────────────────────────────────────────────────────────────────
function Lightbox({
  images,
  index,
  visible,
  onClose,
}: {
  images: { id: string; url: string }[];
  index: number;
  visible: boolean;
  onClose: () => void;
}) {
  const ref = useRef<FlatList>(null);
  const [cur, setCur] = useState(index);
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent
      onShow={() => { setTimeout(() => { ref.current?.scrollToIndex({ index, animated: false }); setCur(index); }, 50); }}
      onRequestClose={onClose}>
      <StatusBar hidden />
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.96)', justifyContent: 'center' }}>
        <TouchableOpacity style={lb.close} onPress={onClose}>
          <Feather name="x" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={lb.counter}>{cur + 1} / {images.length}</Text>
        <FlatList ref={ref} data={images} keyExtractor={i => i.id} horizontal pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, idx) => ({ length: W, offset: W * idx, index: idx })}
          onScroll={e => setCur(Math.round(e.nativeEvent.contentOffset.x / W))}
          scrollEventThrottle={16}
          renderItem={({ item }) => (
            <View style={{ width: W, height: H, justifyContent: 'center', alignItems: 'center' }}>
              <Image source={{ uri: item.url }} style={{ width: W, height: H * 0.75 }} resizeMode="contain" />
            </View>
          )}
        />
        {images.length > 1 && (
          <View style={lb.dots}>
            {images.map((_, i) => <View key={i} style={[lb.dot, i === cur && lb.dotActive]} />)}
          </View>
        )}
      </View>
    </Modal>
  );
}

const lb = StyleSheet.create({
  close: { position: 'absolute', top: 52, right: 16, zIndex: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  counter: { position: 'absolute', top: 56, alignSelf: 'center', color: '#fff', fontSize: 13, zIndex: 10 },
  dots: { position: 'absolute', bottom: 44, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { width: 18, backgroundColor: '#fff' },
});

// ─── Services Tab ─────────────────────────────────────────────────────────────
type ServiceItem = BusinessDetail['services'][number];
type SectionSummary = NonNullable<BusinessDetail['sections']>[number];
/** Sabit kimlik: her render'da yeni [] üretmek useMemo'ları boşa düşürüyordu. */
const NO_SECTIONS: SectionSummary[] = [];

function ServicesTab({
  services,
  sections,
  onSelect,
}: {
  services: ServiceItem[];
  sections: SectionSummary[];
  onSelect: (s: ServiceItem) => void;
}) {
  const [search, setSearch] = useState('');
  /**
   * KAPALI kategoriler tutulur, açık olanlar değil. Kategoriler varsayılan
   * olarak AÇIK: bölüm değiştirince listeye yeni kategoriler giriyor ve
   * "açıklar" listesi tutulsaydı bunlar kapalı doğardı — kullanıcı bölüme
   * geçtiğinde boş başlıklar görürdü.
   */
  const [closedCats, setClosedCats] = useState<string[]>([]);
  /** AÇIK bölümler. Varsayılan boş: bölümler kapalı gelir, dokununca açılır. */
  const [openSections, setOpenSections] = useState<string[]>([]);
  const [sectionKey, setSectionKey] = useState<string>(ALL_SECTIONS_KEY);

  const sectionTabs = useMemo(
    () => buildSectionTabs(sections, services),
    [sections, services],
  );
  const activeSection = resolveActiveKey(sectionTabs, sectionKey);

  const q = search.toLowerCase().trim();

  /**
   * "Tümü" görünümü: bölümler kapalı akordeon. Belirli bir bölüm seçiliyken
   * zaten onun içindeyiz — orada bölüm başlığı tekrar olurdu, doğrudan
   * kategoriler çizilir (aşağıdaki categoryView).
   */
  const sectionView = useMemo(() => {
    if (activeSection !== ALL_SECTIONS_KEY) return [];
    return groupBySection(sections, services)
      .map(sec => {
        const groups = groupByCategory(sec.items.filter(s => matchesQuery(s, q)));
        return {
          ...sec,
          groups,
          // Aramada sayı EŞLEŞENİ gösterir; arama yokken toplamla aynıdır.
          count: groups.reduce((n, g) => n + g.items.length, 0),
        };
      })
      .filter(sec => sec.groups.length > 0);
  }, [activeSection, sections, services, q]);

  const categoryView = useMemo(() => {
    if (sectionView.length > 0) return [];
    return groupByCategory(
      filterBySection(services, sections, activeSection).filter(s => matchesQuery(s, q)),
    );
  }, [sectionView, services, sections, activeSection, q]);

  const toggle = (key: string) =>
    setClosedCats(cur => cur.includes(key) ? cur.filter(x => x !== key) : [...cur, key]);
  const toggleSection = (key: string) =>
    setOpenSections(cur => cur.includes(key) ? cur.filter(x => x !== key) : [...cur, key]);

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <View>
        {/* Bölüm şeridi — tek kovalı listelerde hiç çizilmez */}
        <SectionTabs tabs={sectionTabs} activeKey={activeSection} onSelect={setSectionKey} />

        {/* Search */}
        <View style={st.searchBox}>
          <Feather name="search" size={15} color={colors.textTertiary} />
          <TextInput
            style={st.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Hizmet ara…"
            placeholderTextColor={colors.textTertiary}
            returnKeyType="search"
            onSubmitEditing={Keyboard.dismiss}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
              <Feather name="x" size={15} color={colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>

        {sectionView.length === 0 && categoryView.length === 0 && (
          <Text style={st.empty}>Sonuç bulunamadı</Text>
        )}

        {/* "Tümü": bölümler kapalı akordeon olarak listelenir */}
        {sectionView.map(sec => {
          // Aramada akordeon zorla açılır: kullanıcı sonucu görmek için
          // ayrıca bölüme dokunmak zorunda kalmasın.
          const open = q.length > 0 || openSections.includes(sec.key);
          return (
            <View key={sec.key} style={st.secGroup}>
              <TouchableOpacity
                style={st.secHeader}
                onPress={() => toggleSection(sec.key)}
                activeOpacity={0.7}
              >
                <View style={[st.secDot, { backgroundColor: sec.color ?? colors.outline }]} />
                <View style={{ flex: 1 }}>
                  <Text style={st.secName}>{sec.name}</Text>
                  <Text style={st.secSub}>{sec.count} hizmet</Text>
                </View>
                <Feather
                  name={open ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>

              {open && (
                <View style={st.secBody}>
                  {sec.groups.map(group => (
                    <CategoryBlock
                      key={group.key}
                      group={group}
                      isOpen={!closedCats.includes(group.key)}
                      onToggle={() => toggle(group.key)}
                      onSelect={onSelect}
                    />
                  ))}
                </View>
              )}
            </View>
          );
        })}

        {/* Bölüm seçili ya da bölüm yok: doğrudan kategoriler */}
        {categoryView.map(group => (
          <CategoryBlock
            key={group.key}
            group={group}
            isOpen={!closedCats.includes(group.key)}
            onToggle={() => toggle(group.key)}
            onSelect={onSelect}
          />
        ))}
      </View>
    </TouchableWithoutFeedback>
  );
}

/** Arama süzgeci. Boş sorgu her hizmeti geçirir. */
function matchesQuery(service: ServiceItem, q: string): boolean {
  if (!q) return true;
  return (
    service.name.toLowerCase().includes(q) ||
    (service.description?.toLowerCase().includes(q) ?? false)
  );
}

/**
 * Açılır kapanır kategori kartı. Hem "Tümü"deki bölüm akordeonunun içinde hem
 * de bölüm seçiliyken doğrudan kullanılır — iki yerde de aynı kart görünsün
 * diye ayrı bileşen.
 */
function CategoryBlock({
  group,
  isOpen,
  onToggle,
  onSelect,
}: {
  group: CategoryGroup<ServiceItem>;
  isOpen: boolean;
  onToggle: () => void;
  onSelect: (s: ServiceItem) => void;
}) {
  return (
    <View style={st.catGroup}>
      <TouchableOpacity style={st.catHeader} onPress={onToggle} activeOpacity={0.7}>
        <View style={{ flex: 1 }}>
          <Text style={st.catName}>{group.name}</Text>
          {!isOpen && <Text style={st.catSub}>{group.items.length} hizmet</Text>}
        </View>
        <Feather name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textTertiary} />
      </TouchableOpacity>

      {isOpen && group.items.map(svc => (
        <View key={svc.id} style={st.serviceRow}>
          <View style={{ flex: 1, marginRight: spacing[3] }}>
            <Text style={st.svcName}>{svc.name}</Text>
            {svc.description ? (
              <Text style={st.svcDesc} numberOfLines={2}>{svc.description}</Text>
            ) : null}
            <Text style={st.svcMeta}>{svc.durationMinutes} dk</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            {!svc.isPriceHidden && svc.originalPrice != null && (
              <Text style={st.svcOriginalPrice}>
                {svc.originalMaxPrice != null && svc.originalMaxPrice !== svc.originalPrice
                  ? `${svc.originalPrice} – ${svc.originalMaxPrice}`
                  : svc.originalPrice}{' '}
                {svc.currency === 'TRY' ? '₺' : svc.currency}
              </Text>
            )}
            {/* Fiyat gizliyse alan tamamen boş kalır (işletme tercihi). */}
            {!svc.isPriceHidden && (
              <Text style={st.svcPrice}>
                {svc.maxPrice != null && svc.maxPrice !== svc.price
                  ? `${svc.price} – ${svc.maxPrice}`
                  : svc.price}{' '}
                {svc.currency === 'TRY' ? '₺' : svc.currency}
              </Text>
            )}
            {svc.campaign && <Text style={st.campaignBadge}>{svc.campaign.name}</Text>}
            <TouchableOpacity style={st.selectBtn} onPress={() => onSelect(svc)} activeOpacity={0.8}>
              <Text style={st.selectBtnText}>Seç</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
}

// ─── Reviews Tab ──────────────────────────────────────────────────────────────
function ReviewsTab({ reviews, avgRating, reviewCount }: { reviews: BusinessDetail['reviews']; avgRating: number; reviewCount: number }) {
  return (
    <View>
      {/* Summary */}
      <View style={rv.summary}>
        <Text style={rv.big}>{avgRating.toFixed(1)}</Text>
        <View>
          <StarRating value={avgRating} size={17} readonly />
          <Text style={rv.total}>{reviewCount} değerlendirme</Text>
        </View>
      </View>

      {reviews.length === 0 && <Text style={st.empty}>Henüz yorum yok.</Text>}
      {reviews.map((r, i) => (
        <View key={i} style={rv.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={rv.name}>{r.customerFirstName}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Feather name="star" size={12} color="#f59e0b" />
              <Text style={rv.score}>{r.rating}</Text>
            </View>
          </View>
          {r.comment && <Text style={rv.comment}>{r.comment}</Text>}
          <Text style={rv.date}>{new Date(r.createdAt).toLocaleDateString('tr-TR')}</Text>
        </View>
      ))}
    </View>
  );
}

// ─── Portfolio Tab ───────────────────────────────────────────────────────────
function PortfolioTab({
  images,
  onOpen,
}: {
  images: Array<{ id: string; url: string; caption?: string | null }>;
  onOpen: (index: number) => void;
}) {
  if (images.length === 0) return <Text style={st.empty}>Henüz portfolyo fotoğrafı eklenmedi.</Text>;
  return (
    <View style={pf.grid}>
      {images.map((image, index) => (
        <TouchableOpacity key={image.id} activeOpacity={0.9} style={pf.item} onPress={() => onOpen(index)}>
          <Image source={{ uri: image.url }} style={pf.image} resizeMode="cover" />
          {image.caption ? (
            <View style={pf.captionOverlay}>
              <Text style={pf.caption} numberOfLines={2}>{image.caption}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      ))}
    </View>
  );
}

// ─── Team Tab ─────────────────────────────────────────────────────────────────
function TeamTab({ staff }: { staff: BusinessDetail['staff'] }) {
  if (staff.length === 0) return <Text style={st.empty}>Kayıtlı personel yok.</Text>;
  return (
    <View style={{ gap: spacing[3] }}>
      {staff.map(m => (
        <View key={m.id} style={tm.card}>
          <Avatar source={m.avatarUrl} name={`${m.firstName} ${m.lastName}`} size="md" />
          <View style={{ flex: 1, marginLeft: spacing[3] }}>
            <Text style={tm.name}>{m.firstName} {m.lastName}</Text>
            {m.bio ? <Text style={tm.bio} numberOfLines={2}>{m.bio}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

// ─── Details Tab ──────────────────────────────────────────────────────────────
function DetailsTab({ business }: { business: BusinessDetail }) {
  const [showAllHours, setShowAllHours] = useState(false);
  const today = new Date().getDay();
  const todayH = business.businessHours.find(h => h.dayOfWeek === today);

  const handleLink = (url: string) => void Linking.openURL(url);
  const handleMap = () => {
    if (!business.address) return;
    const { latitude, longitude } = business.address;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`);
  };

  return (
    <View style={{ gap: spacing[4] }}>
      {/* Address */}
      {business.address && (
        <View style={dt.block}>
          <Text style={dt.title}>Adres</Text>
          <TouchableOpacity style={dt.row} onPress={handleMap} activeOpacity={0.7}>
            <View style={dt.icon}><Feather name="map-pin" size={16} color={colors.primary} /></View>
            <Text style={dt.val}>
              {business.address.street}{business.address.district ? `, ${business.address.district}` : ''}, {business.address.city}
            </Text>
            <Feather name="external-link" size={14} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Contact */}
      <View style={dt.block}>
        <Text style={dt.title}>İletişim</Text>
        <TouchableOpacity style={dt.row} onPress={() => handleLink(`tel:${business.phone}`)} activeOpacity={0.7}>
          <View style={dt.icon}><Feather name="phone" size={16} color={colors.primary} /></View>
          <Text style={dt.val}>{business.phone}</Text>
        </TouchableOpacity>
        {business.email && (
          <TouchableOpacity style={dt.row} onPress={() => handleLink(`mailto:${business.email}`)} activeOpacity={0.7}>
            <View style={dt.icon}><Feather name="mail" size={16} color={colors.primary} /></View>
            <Text style={dt.val}>{business.email}</Text>
          </TouchableOpacity>
        )}
        {business.website && !(business.socialLinks ?? []).some((sl) => sl.platform === 'WEBSITE') && (
          <TouchableOpacity style={dt.row} onPress={() => handleLink(business.website!)} activeOpacity={0.7}>
            <View style={dt.icon}><Feather name="globe" size={16} color={colors.primary} /></View>
            <Text style={[dt.val, { color: colors.primary }]}>{business.website}</Text>
          </TouchableOpacity>
        )}
        {(business.socialLinks ?? []).map((sl) => {
          const icon = ({ INSTAGRAM: 'instagram', FACEBOOK: 'facebook', TWITTER: 'twitter', YOUTUBE: 'youtube', TIKTOK: 'music', WEBSITE: 'globe' } as Record<string, keyof typeof Feather.glyphMap>)[sl.platform] ?? 'link';
          const label = ({ INSTAGRAM: 'Instagram', FACEBOOK: 'Facebook', TWITTER: 'X', YOUTUBE: 'YouTube', TIKTOK: 'TikTok', WEBSITE: 'Web Sitesi' } as Record<string, string>)[sl.platform] ?? sl.platform;
          return (
            <TouchableOpacity key={sl.platform} style={dt.row} onPress={() => handleLink(sl.url)} activeOpacity={0.7}>
              <View style={dt.icon}><Feather name={icon} size={16} color={colors.primary} /></View>
              <Text style={[dt.val, { color: colors.primary }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Hours */}
      {business.businessHours.length > 0 && (
        <View style={dt.block}>
          <TouchableOpacity style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
            onPress={() => setShowAllHours(v => !v)} activeOpacity={0.7}>
            <Text style={dt.title}>Çalışma Saatleri</Text>
            <Feather name={showAllHours ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textTertiary} />
          </TouchableOpacity>
          <Text style={dt.todayH}>
            {todayH?.isClosed ? '🔴 Bugün kapalı' : `🟢 Bugün: ${todayH?.openTime} – ${todayH?.closeTime}`}
          </Text>
          {showAllHours && (
            <View style={{ marginTop: spacing[3], gap: spacing[2] }}>
              {/* Pazartesi-once: ayar ekraniyla ayni sira. (dayOfWeek+6)%7
                  Pazar'i (0) sona atar; etiket zaten gun numarasindan geliyor. */}
              {[...business.businessHours]
                .sort((a, b) => ((a.dayOfWeek + 6) % 7) - ((b.dayOfWeek + 6) % 7))
                .map(h => (
                <View key={h.dayOfWeek} style={[dt.hRow, h.dayOfWeek === today && dt.hRowToday]}>
                  <Text style={[dt.hDay, h.dayOfWeek === today && { color: colors.primary, fontWeight: fontWeight.semibold }]}>
                    {DAY_NAMES[h.dayOfWeek]}
                  </Text>
                  <Text style={dt.hTime}>{h.isClosed ? 'Kapalı' : `${h.openTime} – ${h.closeTime}`}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Description */}
      {business.description && (
        <View style={dt.block}>
          <Text style={dt.title}>Hakkında</Text>
          <Text style={dt.desc}>{business.description}</Text>
        </View>
      )}
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function BusinessProfileScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const setBusiness = useBookingStore(s => s.setBusiness);
  const setService = useBookingStore(s => s.setService);
  const isAuthed = useAuthStore((st) => st.isAuthenticated);

  const [tab, setTab] = useState<Tab>('services');
  const [isFav, setIsFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [galIdx, setGalIdx] = useState(0);
  const [lbIdx, setLbIdx] = useState(0);
  const [lbVisible, setLbVisible] = useState(false);
  const [lightboxImages, setLightboxImages] = useState<Array<{ id: string; url: string }>>([]);

  const { data: business, isLoading, error } = useApiQuery<BusinessDetail>(
    ['business-detail', slug],
    `/api/businesses/${slug}`,
  );

  // Favori durumunu (giriş yapıldıysa) sunucudan yükle
  useEffect(() => {
    if (!isAuthed || !business?.id) return;
    let alive = true;
    api
      .get(`/api/favorites/${business.id}/status`)
      .then((r) => {
        if (alive) setIsFav(!!((r.data?.data ?? r.data) as { isFavorite?: boolean })?.isFavorite);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isAuthed, business?.id]);

  if (isLoading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={s.loadTxt}>Yükleniyor…</Text>
      </View>
    );
  }
  if (error || !business) {
    return (
      <View style={s.center}>
        <Feather name="alert-circle" size={48} color={colors.error} />
        <Text style={{ color: colors.textSecondary, marginTop: 12 }}>İşletme bulunamadı</Text>
        <Button title="Geri Dön" onPress={() => router.back()} style={{ marginTop: 16 }} />
      </View>
    );
  }

  const onShare = async () => {
    try {
      const url = `https://randvy.com/salon/${business.slug}`;
      await Share.share({ message: `${business.name} — Randvy'de hemen randevu al: ${url}`, url });
    } catch {
      /* kullanıcı paylaşımı iptal etti */
    }
  };

  const toggleFav = async () => {
    if (!isAuthed) {
      router.push('/(auth)/login');
      return;
    }
    if (favBusy) return;
    const next = !isFav;
    setIsFav(next); // optimistic
    setFavBusy(true);
    try {
      if (next) await api.post(`/api/favorites/${business.id}`);
      else await api.delete(`/api/favorites/${business.id}`);
      // Favoriler ekranı ['my-favorites'] cache'inden besleniyor; invalidate
      // edilmezse eklenen işletme liste bayatlayana kadar orada görünmüyordu.
      void qc.invalidateQueries({ queryKey: ['my-favorites'] });
    } catch {
      setIsFav(!next); // geri al
      Toast.show({ type: 'error', text1: 'İşlem başarısız', text2: 'Lütfen tekrar dene' });
    } finally {
      setFavBusy(false);
    }
  };

  // Görsel URL'lerini absolute'a çevir — relative (/uploads/...) veya localhost URL'ler
  // RN <Image>'da boş/beyaz görünüyordu. Tek noktada çözülür → hem galeri hem Lightbox.
  const images = business.images?.length > 0
    ? business.images.map(i => ({ id: i.id, url: resolveImageUrl(i.url) }))
    : business.coverUrl ? [{ id: 'cover', url: resolveImageUrl(business.coverUrl) }] : [];
  const portfolioImages = (business.portfolioImages ?? []).map((image) => ({
    id: image.id,
    url: resolveImageUrl(image.url),
    caption: image.caption,
  }));

  const handleSelectService = (svc: ServiceItem) => {
    setBusiness(business.id, business.slug, business.name);
    setService({
      id: svc.id,
      name: svc.name,
      durationMinutes: svc.durationMinutes,
      price: svc.price,
      maxPrice: svc.maxPrice,
      // Bayrak store'a TASINMALI: eksik kalirsa randevu akisindaki "secilen
      // hizmet" karti korumasiz kalir ve gizli fiyatli hizmet "₺0" gorunur.
      isPriceHidden: svc.isPriceHidden,
      originalPrice: svc.originalPrice,
      originalMaxPrice: svc.originalMaxPrice,
      campaign: svc.campaign,
      currency: svc.currency,
    });
    router.push(`/business/${business.id}/book`);
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: 'services', label: 'Hizmetler' },
    ...(portfolioImages.length > 0 ? [{ key: 'portfolio' as const, label: 'Portfolyo' }] : []),
    { key: 'reviews', label: 'Yorumlar' },
    { key: 'team', label: 'Ekip' },
    { key: 'details', label: 'Detaylar' },
  ];

  return (
    <View style={[s.root, { paddingBottom: insets.bottom }]}>
      <Lightbox images={lightboxImages.length > 0 ? lightboxImages : images} index={lbIdx} visible={lbVisible} onClose={() => setLbVisible(false)} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Gallery ───────────────────────────────────────────── */}
          <View style={s.galWrap}>
            {images.length === 0 ? (
              <View style={[s.galSlide, { backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
                <Feather name="image" size={40} color={colors.primary + '60'} />
              </View>
            ) : (
              <FlatList
                data={images}
                keyExtractor={i => i.id}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={e => setGalIdx(Math.round(e.nativeEvent.contentOffset.x / W))}
                renderItem={({ item, index }) => (
                  <TouchableOpacity activeOpacity={0.9} onPress={() => { setLightboxImages(images); setLbIdx(index); setLbVisible(true); }}>
                    <Image source={{ uri: item.url }} style={s.galSlide} resizeMode="cover" />
                  </TouchableOpacity>
                )}
              />
            )}

            {/* Dots */}
            {images.length > 1 && (
              <View style={s.galDots}>
                {images.map((_, i) => <View key={i} style={[s.galDot, i === galIdx && s.galDotActive]} />)}
              </View>
            )}

            {/* Header buttons */}
            {/*
              Fotoğrafın üstünde native başlık var; galeri zaten güvenli alanın
              altında başlıyor. Buraya insets.top eklemek butonları fotoğrafın
              ortasına kadar itiyordu — sabit küçük bir boşluk yeterli.
            */}
            <View style={[s.headerBtns, { top: 8 }]}>
              {/* Geri butonu üstteki başlıkta; burada yalnızca paylaş + favori. */}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity style={s.headerBtn} onPress={onShare}>
                  <Feather name="share" size={18} color={colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity style={[s.headerBtn, isFav && s.headerBtnFav]} onPress={toggleFav} disabled={favBusy}>
                  <Feather name="heart" size={18} color={isFav ? '#fff' : colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* ── Business Info ─────────────────────────────────────── */}
          <View style={s.info}>
            <Text style={s.bizName}>{business.name}</Text>
            {business.address && (
              <View style={s.addrRow}>
                <Feather name="map-pin" size={13} color={colors.textTertiary} />
                <Text style={s.addrTxt}>
                  {business.address.street}{business.address.district ? `, ${business.address.district}` : ''}, {business.address.city}
                </Text>
              </View>
            )}
            {business.avgRating > 0 && (
              <TouchableOpacity style={s.ratingRow} activeOpacity={0.7} onPress={() => setTab('reviews')}>
                <StarRating value={business.avgRating} size={14} readonly />
                <Text style={s.ratingTxt}>{business.avgRating.toFixed(1)}</Text>
                <Text style={s.ratingCnt}>({business.reviewCount} yorum)</Text>
              </TouchableOpacity>
            )}
            {business.category && (
              <Text style={s.catTag}>{business.category.name}</Text>
            )}
          </View>

          {/* ── Tabs ─────────────────────────────────────────────── */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabBar} contentContainerStyle={s.tabBarContent}>
            {TABS.map(t => (
              <TouchableOpacity key={t.key} style={s.tabBtn} onPress={() => { Keyboard.dismiss(); setTab(t.key); }}>
                <Text style={[s.tabTxt, tab === t.key && s.tabTxtActive]}>{t.label}</Text>
                {tab === t.key && <View style={s.tabUnder} />}
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* ── Tab Content ───────────────────────────────────────── */}
          <View style={s.tabContent}>
            {tab === 'services' && (
              <ServicesTab
                services={business.services}
                sections={business.sections ?? NO_SECTIONS}
                onSelect={handleSelectService}
              />
            )}
            {tab === 'reviews' && (
              <ReviewsTab reviews={business.reviews} avgRating={business.avgRating} reviewCount={business.reviewCount} />
            )}
            {tab === 'portfolio' && (
              <PortfolioTab
                images={portfolioImages}
                onOpen={(index) => {
                  setLightboxImages(portfolioImages);
                  setLbIdx(index);
                  setLbVisible(true);
                }}
              />
            )}
            {tab === 'team' && <TeamTab staff={business.staff} />}
            {tab === 'details' && <DetailsTab business={business} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Sticky Bottom ─────────────────────────────────────────── */}
      <View style={[s.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* flex:1 + minWidth:0 şart: RN'de flexShrink varsayılanı 0 olduğu için
            uzun işletme adı kutuyu büyütüp Randevu Al butonunu ekran dışına
            itiyordu. Ad tek satırda üç noktayla kırpılır, buton hep görünür. */}
        <View style={s.bottomInfo}>
          <Text style={s.bottomLabel}>Hemen randevu al</Text>
          <Text style={s.bottomSub} numberOfLines={1}>{business.name}</Text>
        </View>
        <Button
          title="Randevu Al"
          onPress={() => {
            Keyboard.dismiss();
            setBusiness(business.id, business.slug, business.name);
            router.push(`/business/${business.id}/book`);
          }}
          style={s.bottomBtn}
        />
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  loadTxt: { color: colors.textSecondary, marginTop: 8, fontSize: fontSize.sm },
  scroll: { paddingBottom: 100 },

  // Gallery
  galWrap: { position: 'relative', height: GALLERY_H, backgroundColor: colors.primaryLight },
  galSlide: { width: W, height: GALLERY_H },
  galDots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  galDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  galDotActive: { width: 18, backgroundColor: '#fff' },
  // Geri sol ust kosede, paylas+favori sag ust kosede: fotografin kenarlarina
  // yaslanmalari icin bosluk minimumda.
  headerBtns: { position: 'absolute', left: 6, right: 6, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-start' },
  headerBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center', ...shadow.sm },
  headerBtnFav: { backgroundColor: '#ef4444' },

  // Info
  info: { paddingHorizontal: spacing[4], paddingTop: spacing[4], paddingBottom: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '30' },
  bizName: { fontSize: 22, fontWeight: fontWeight.bold, color: colors.textPrimary, marginBottom: 6 },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  addrTxt: { fontSize: fontSize.sm, color: colors.textSecondary, flex: 1 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 6 },
  ratingTxt: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  ratingCnt: { fontSize: fontSize.xs, color: '#f59e0b' },
  catTag: { fontSize: fontSize.xs, color: colors.textTertiary },

  // Tabs
  tabBar: { borderBottomWidth: 1, borderBottomColor: colors.border + '30', backgroundColor: '#fff' },
  tabBarContent: { flexGrow: 1 },
  tabBtn: { minWidth: 92, flex: 1, alignItems: 'center', paddingVertical: 12, position: 'relative' },
  tabTxt: { fontSize: fontSize.sm, color: colors.textTertiary, fontWeight: fontWeight.medium },
  tabTxtActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  tabUnder: { position: 'absolute', bottom: 0, left: 12, right: 12, height: 2, borderRadius: 1, backgroundColor: colors.primary },

  // Content
  tabContent: { padding: spacing[4] },

  // Bottom
  bottom: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#fff',
    borderTopWidth: 1, borderTopColor: colors.border + '40',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingTop: 12,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 8 },
    }),
  },
  bottomInfo: { flex: 1, minWidth: 0, marginRight: spacing[3] },
  bottomLabel: { fontSize: fontSize.xs, color: colors.textTertiary },
  bottomSub: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  bottomBtn: { minWidth: 140, flexShrink: 0 },
});

// ─── Service tab styles ───────────────────────────────────────────────────────
const st = StyleSheet.create({
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.surface, borderRadius: radius.lg,
    paddingHorizontal: spacing[3], height: 42,
    borderWidth: 1, borderColor: colors.border + '40',
    marginBottom: spacing[3],
  },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  empty: { fontSize: fontSize.sm, color: colors.textTertiary, fontStyle: 'italic', paddingVertical: spacing[4], textAlign: 'center' },

  // Bölüm akordeonu: kategori kartından bir kademe daha baskın dursun diye
  // dolgulu zemin + renk noktası. İkon/emoji yok, ayırt edicilik renkte.
  secGroup: { marginBottom: spacing[2] },
  secHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    backgroundColor: colors.surface, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border + '60',
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
  },
  secDot: { width: 10, height: 10, borderRadius: 5 },
  secName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  secSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  // Açılan bölümün içeriği: sola girinti, hangi bölüme ait olduğu görünsün.
  secBody: { paddingLeft: spacing[3], paddingTop: spacing[2] },

  catGroup: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border + '40', marginBottom: spacing[2], overflow: 'hidden' },
  catHeader: { flexDirection: 'row', alignItems: 'center', padding: spacing[3] },
  catName: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  catSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },

  serviceRow: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '25' },
  svcName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  svcDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 3, lineHeight: 17 },
  svcMeta: { fontSize: 12, color: colors.textTertiary, marginTop: 4 },
  svcPrice: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primary, marginBottom: 8 },
  svcOriginalPrice: { fontSize: 11, color: colors.textTertiary, textDecorationLine: 'line-through', marginBottom: 2 },
  campaignBadge: { fontSize: 10, color: '#E11D48', fontWeight: fontWeight.bold, marginTop: -4, marginBottom: 7 },
  selectBtn: { backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.md },
  selectBtnText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: '#fff' },
});

// ─── Review styles ────────────────────────────────────────────────────────────
const rv = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], padding: spacing[4], backgroundColor: colors.surface, borderRadius: radius.lg, marginBottom: spacing[3] },
  big: { fontSize: 40, fontWeight: fontWeight.bold, color: colors.textPrimary },
  total: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  card: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border + '40', padding: spacing[3], marginBottom: spacing[2] },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  score: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  comment: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 },
  date: { fontSize: 11, color: colors.textTertiary, marginTop: 6 },
});

// ─── Portfolio styles ────────────────────────────────────────────────────────
const pf = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  item: {
    width: (W - spacing[4] * 2 - spacing[2]) / 2,
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  image: { width: '100%', height: '100%' },
  captionOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing[2],
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  caption: { fontSize: fontSize.xs, color: '#fff', fontWeight: fontWeight.medium },
});

// ─── Team styles ──────────────────────────────────────────────────────────────
const tm = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border + '40', padding: spacing[3] },
  name: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  bio: { fontSize: 12, color: colors.textSecondary, marginTop: 3 },
});

// ─── Details styles ───────────────────────────────────────────────────────────
const dt = StyleSheet.create({
  block: { backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border + '40', padding: spacing[3] },
  title: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary, marginBottom: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingVertical: 6 },
  icon: { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.primary + '12', alignItems: 'center', justifyContent: 'center' },
  val: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary },
  todayH: { fontSize: fontSize.sm, color: colors.textSecondary },
  hRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  hRowToday: { backgroundColor: colors.primaryLight, paddingHorizontal: 6, borderRadius: 4 },
  hDay: { fontSize: fontSize.sm, color: colors.textSecondary, width: 100 },
  hTime: { fontSize: fontSize.sm, color: colors.textPrimary },
  desc: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 21 },
});
