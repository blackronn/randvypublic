import { useEffect, useState } from 'react';
import { APP_VERSION_LABEL } from '@/constants/app-version';
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { QRShareSheet } from '@/components/business/QRShareSheet';
import { resolveImageUrl } from '@/utils/resolve-url';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api';
import { colors, fontSize, fontWeight, radius, spacing, shadow } from '@/constants/theme';
import type { BusinessImage } from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { resetToAfterLogout } from '@/lib/session-exit';

const COVER_HEIGHT = 200;

interface BusinessSubscription {
  status: 'TRIALING' | 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  endDate: string;
}

interface PortfolioImage {
  id: string;
  url: string;
  caption?: string | null;
  sortOrder: number;
}

// Profil tamamlama karti buradan panel menusune tasindi
// (components/panel/SetupProgressCard): kart artik gercek kurulum adimlarini
// (hizmet, personel, saat, fotograf) sayiyor ve iki yerde birden "2/5"
// gostermiyor.

// ─── Ana ekran ────────────────────────────────────────────────────────────────
function BusinessProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { business, businessId, isOwner } = useOwnedBusiness();
  // Ekrani `settings.view` aciyor; icindeki her duzenleme kendi yetkisine
  // bagli. Abonelik kartinin sahiplikle ilgisi var, yetkiyle degil.
  const perm = useMyPermissions();
  const canEditSettings = perm.has(PERM.SETTINGS_MANAGE);
  const canManageGallery = perm.has(PERM.GALLERY_MANAGE);
  const canManagePortfolio = perm.has(PERM.PORTFOLIO_MANAGE);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingPortfolio, setUploadingPortfolio] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  const { data: subscription, isLoading: subscriptionLoading } = useApiQuery<BusinessSubscription | null>(
    ['business-subscription', businessId],
    `/api/businesses/${businessId}/subscription`,
    { enabled: !!businessId && isOwner },
  );

  const { data: galleryImages, refetch: refetchImages } = useApiQuery<BusinessImage[]>(
    ['business-images', businessId],
    `/api/businesses/${businessId}/images`,
    { enabled: !!businessId },
  );

  const { data: portfolioImages, refetch: refetchPortfolio } = useApiQuery<PortfolioImage[]>(
    ['business-portfolio', businessId],
    `/api/businesses/${businessId}/portfolio`,
    { enabled: !!businessId },
  );

  /**
   * Musteri tarafindaki isletme sayfasinin onbellegini de dusurur.
   *
   * Panel fotograflari AYRI uclardan okuyor (/images, /portfolio); musteri
   * sayfasi ise hepsini isletme detayi yanitinin icinde ['business-detail',
   * slug] anahtariyla aliyor. Yalnizca panel listesini tazelemek yetmiyordu:
   * staleTime 60 saniye oldugu icin fotografi ekleyip hemen musteri sayfasina
   * gecen kullanici bir dakika boyunca yukleme ONCESI yaniti goruyordu —
   * portfolyo bos geldigi icin "Portfolyo" sekmesi hic olusmuyor ve ozellik
   * bozuk gorunuyordu.
   *
   * Slug burada elimizde olmadigi icin anahtarin onekiyle dusuruluyor.
   */
  const invalidatePublicProfile = () => {
    void queryClient.invalidateQueries({ queryKey: ['business-detail'] });
  };

  // Menudeki "Isletmeni tamamla" karti fotograf adimini galeriden sayiyor;
  // ekleme/silme sonrasi dusurulmezse kullanici menuye dondugunde eski
  // sayaci gorur (staleTime 60 sn).
  const invalidateSetupStatus = () => {
    void queryClient.invalidateQueries({ queryKey: ['business-setup-status', businessId] });
  };

  useEffect(() => {
    // WhatsApp tercihleri Entegrasyonlar ekranindan yonetiliyor.
  }, [business?.whatsappConfirmationEnabled, business?.whatsappReminderEnabled]);

  // WhatsApp uygunluk kontrolu ve ayar degistirme Entegrasyonlar ekraninda.

  // ── Cover fotoğrafı ────────────────────────────────────────────────────────
  const coverUri =
    (galleryImages?.length ?? 0) > 0
      ? galleryImages![0].url
      : business?.coverUrl ?? null;

  // ── Galeri fotoğrafı ekle ─────────────────────────────────────────────────
  const handleAddPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Toast.show({ type: 'error', text1: 'Galeri erişimi gerekli' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });
    if (result.canceled) return;

    setUploadingImage(true);
    try {
      const asset = result.assets[0];
      const formData = new FormData();
      formData.append('image', { uri: asset.uri, name: 'gallery.jpg', type: 'image/jpeg' } as any);
      const uploadRes = await api.post('/api/upload/image?type=gallery', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = (uploadRes.data as any)?.data?.url;
      if (!url) throw new Error('URL alınamadı');
      await api.post(`/api/businesses/${businessId}/images`, { url });
      Toast.show({ type: 'success', text1: 'Fotoğraf eklendi' });
      void refetchImages();
      invalidatePublicProfile();
      invalidateSetupStatus();
    } catch {
      Toast.show({ type: 'error', text1: 'Fotoğraf eklenemedi' });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDeletePhoto = (imageId: string) => {
    Alert.alert('Fotoğraf Sil', 'Bu fotoğraf silinsin mi?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/businesses/${businessId}/images/${imageId}`);
          void refetchImages();
          invalidatePublicProfile();
          invalidateSetupStatus();
        },
      },
    ]);
  };

  const handleAddPortfolioPhoto = async () => {
    if ((portfolioImages ?? []).length >= 10) {
      Toast.show({ type: 'error', text1: 'Portfolyo en fazla 10 fotoğraf olabilir' });
      return;
    }
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Toast.show({ type: 'error', text1: 'Galeri erişimi gerekli' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled) return;

    setUploadingPortfolio(true);
    try {
      const asset = result.assets[0];
      const formData = new FormData();
      formData.append('image', { uri: asset.uri, name: 'portfolio.jpg', type: 'image/jpeg' } as any);
      const uploadRes = await api.post('/api/upload/image?type=portfolio', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = (uploadRes.data as any)?.data?.url;
      if (!url) throw new Error('URL alınamadı');
      await api.post(`/api/businesses/${businessId}/portfolio`, { url });
      Toast.show({ type: 'success', text1: 'Portfolyo fotoğrafı eklendi' });
      void refetchPortfolio();
      invalidatePublicProfile();
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Portfolyo fotoğrafı eklenemedi', text2: error?.response?.data?.message });
    } finally {
      setUploadingPortfolio(false);
    }
  };

  const handleDeletePortfolioPhoto = (imageId: string) => {
    Alert.alert('Portfolyo Fotoğrafı Sil', 'Bu portfolyo fotoğrafı silinsin mi?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/businesses/${businessId}/portfolio/${imageId}`);
          void refetchPortfolio();
          invalidatePublicProfile();
        },
      },
    ]);
  };

  // Eski basit Share kalıyor — fallback olarak Native share için Modal kapalıyken
  // Asıl paylaşım QRShareSheet üzerinden, QR + link + sosyal medya kısayollarıyla.
  const handleShare = () => {
    if (!business?.slug) {
      // QR yok → eski davranış
      void Share.share({ message: `Randvy'de ${business?.name ?? 'işletmemi'} takip et!` }).catch(() => {});
      return;
    }
    setShareSheetOpen(true);
  };

  const handleLogout = () => {
    Alert.alert('Çıkış Yap', 'Hesabından çıkmak istiyor musun?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Çıkış Yap',
        style: 'destructive',
        onPress: async () => {
          await logout();
          queryClient.clear();
          resetToAfterLogout('/(auth)/login');
        },
      },
    ]);
  };

  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || '?';

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Geri dön"
        >
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>İşletme Bilgileri &amp; Galeri</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
      >

        {/* ── Cover ── */}
        <View style={s.coverContainer}>
          {coverUri ? (
            <Image source={{ uri: resolveImageUrl(coverUri) }} style={s.coverImage} resizeMode="cover" />
          ) : (
            <View style={[s.coverImage, s.coverPlaceholder]}>
              <Feather name="image" size={40} color={colors.border} />
            </View>
          )}

          {/* Gradient overlay */}
          <View style={s.coverOverlay} />

          {/* Cover actions */}
          <View style={[s.coverActions, { paddingTop: spacing[3] }]}>
            <TouchableOpacity
              style={s.coverBtn}
              onPress={() => business?.slug && router.push(`/business/${business.slug}` as any)}
            >
              <Feather name="eye" size={14} color={colors.textPrimary} />
            </TouchableOpacity>
            {canEditSettings && (
              <TouchableOpacity style={s.coverBtn} onPress={handleShare}>
                <Feather name="grid" size={14} color={colors.textPrimary} />
                <Text style={s.coverBtnText}>QR &amp; Paylaş</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* ── Ana Kart ── */}
        <View style={s.mainCard}>

          {/* Logo — yalnızca gerçek logo varsa göster (placeholder ev simgesi kaldırıldı) */}
          {business?.avatarUrl && (
            <View style={s.avatarRing}>
              <Image source={{ uri: resolveImageUrl(business.avatarUrl) }} style={s.avatarImg} />
            </View>
          )}

          {/* İşletme adı */}
          <Text style={s.bizName}>{business?.name ?? '—'}</Text>

          {/* Kategori */}
          {business?.category && (
            <Text style={s.category}>{business.category.name}</Text>
          )}

          {/* Puan — ismin altında ayrı satır (artık yazıyla üst üste binmiyor) */}
          {business?.avgRating ? (
            <View style={s.ratingRow}>
              <Feather name="star" size={13} color={colors.star} />
              <Text style={s.ratingText}>{business.avgRating.toFixed(1)}</Text>
              {business.reviewCount ? (
                <Text style={s.ratingCount}>({business.reviewCount})</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* ── Iletisim & Adres (salt okunur) ──
            Menu bu ekrani "adres, iletisim" diye tanitiyor; duzenleme ayri
            ekranda (isletme-bilgileri) cunku formun adres+harita adimi uzun.
            Kategori/slug/puan burada kalir, slug asla degismez. */}
        <View style={s.accountSection}>
          <Text style={s.sectionTitle}>İletişim &amp; Adres</Text>
          <View style={s.accountCard}>
            <View style={s.accountRow}>
              <Feather name="phone" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>Telefon</Text>
                <Text style={s.accountValue}>{business?.phone || '—'}</Text>
              </View>
            </View>
            <View style={s.accountRow}>
              <Feather name="mail" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>E-posta</Text>
                <Text style={s.accountValue}>{business?.email || '—'}</Text>
              </View>
            </View>
            <View style={s.accountRow}>
              <Feather name="globe" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>Web sitesi</Text>
                <Text style={s.accountValue} numberOfLines={1}>{business?.website || '—'}</Text>
              </View>
            </View>
            <View style={s.accountRow}>
              <Feather name="map-pin" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>Adres</Text>
                <Text style={s.accountValue}>
                  {[business?.address?.street, business?.address?.district, business?.address?.city]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </Text>
                {business?.address && business.address.latitude == null && (
                  <Text style={s.accountHint}>Harita konumu seçilmemiş</Text>
                )}
              </View>
            </View>
            <View style={[s.accountRow, { borderBottomWidth: 0 }]}>
              <Feather name="clock" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>İptal Politikası</Text>
                <Text style={s.accountValue}>
                  {`Randevudan en geç ${business?.cancellationMinHours ?? 2} saat öncesine kadar`}
                </Text>
              </View>
            </View>
          </View>
          {canEditSettings && (
            <TouchableOpacity
              style={s.accountAction}
              onPress={() => router.push('/business-panel/isletme-bilgileri' as any)}
            >
              <Feather name="edit-2" size={16} color={colors.primary} />
              <Text style={s.accountActionText}>Bilgileri Düzenle</Text>
              <Feather name="chevron-right" size={16} color={colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>

        {/* ── Galeri ── */}
        {(canManageGallery || (galleryImages && galleryImages.length > 0)) && (
          <View style={s.gallerySection}>
            <Text style={s.sectionTitle}>İşletme Fotoğrafları</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.galleryScroll}>
              {(galleryImages ?? []).map((img) => (
                <View key={img.id} style={s.galleryItem}>
                  <Image source={{ uri: resolveImageUrl(img.url) }} style={s.galleryImg} resizeMode="cover" />
                  {canManageGallery && (
                    <TouchableOpacity style={s.galleryDelete} onPress={() => handleDeletePhoto(img.id)}>
                      <Feather name="x" size={11} color={colors.white} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {canManageGallery && (galleryImages ?? []).length < 6 && (
                <TouchableOpacity style={s.galleryAdd} onPress={handleAddPhoto} disabled={uploadingImage}>
                  <Feather name={uploadingImage ? 'loader' : 'plus'} size={22} color={colors.textTertiary} />
                  <Text style={s.galleryAddCount}>{(galleryImages ?? []).length}/6</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        )}

        {/* ── Portfolyo ── */}
        {(canManagePortfolio || (portfolioImages && portfolioImages.length > 0)) && (
          <View style={s.gallerySection}>
            <View style={s.sectionHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.sectionTitle}>Portfolyo</Text>
                <Text style={s.sectionSubtitle}>Yaptığınız işleri müşterilerinize gösterin.</Text>
              </View>
              <Text style={s.sectionCounter}>{(portfolioImages ?? []).length}/10</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.galleryScroll}>
              {(portfolioImages ?? []).map((img) => (
                <View key={img.id} style={s.portfolioItem}>
                  <Image source={{ uri: resolveImageUrl(img.url) }} style={s.galleryImg} resizeMode="cover" />
                  {canManagePortfolio && (
                    <TouchableOpacity style={s.galleryDelete} onPress={() => handleDeletePortfolioPhoto(img.id)}>
                      <Feather name="x" size={11} color={colors.white} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {canManagePortfolio && (portfolioImages ?? []).length < 10 && (
                <TouchableOpacity style={s.galleryAdd} onPress={handleAddPortfolioPhoto} disabled={uploadingPortfolio}>
                  <Feather name={uploadingPortfolio ? 'loader' : 'plus'} size={22} color={colors.textTertiary} />
                  <Text style={s.galleryAddCount}>{(portfolioImages ?? []).length}/10</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        )}

        {/*
          WhatsApp bildirim ayarlari Entegrasyonlar ekranina tasindi.
          Ayni ayarin ikinci bir kopyasi burada tutulmuyor; degerler ayni
          API alanlarindan (whatsappConfirmationEnabled / whatsappReminderEnabled)
          okundugu icin kayitli tercihler korunuyor.
        */}
        {canEditSettings && (
          <TouchableOpacity
            style={s.integrationsLink}
            onPress={() => router.push('/business-panel/entegrasyonlar' as any)}
            activeOpacity={0.75}
          >
            <Feather name="zap" size={18} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={s.integrationsTitle}>Entegrasyonlar</Text>
              <Text style={s.integrationsSubtitle}>
                Otomatik onay, mesaj bildirimleri ve takvim ayarları
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        )}

        {/* ── Hesap bilgileri ── */}
        <View style={s.accountSection}>
          <Text style={s.sectionTitle}>Hesap</Text>
          <View style={s.accountCard}>
            <View style={s.accountRow}>
              <Feather name="mail" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>E-posta</Text>
                <Text style={s.accountValue}>{user?.email}</Text>
              </View>
            </View>
            <View style={[s.accountRow, { borderBottomWidth: 0 }]}>
              <Feather name="shield" size={16} color={colors.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={s.accountLabel}>Üyelik</Text>
                <Text style={s.accountValue}>{user?.isVerified ? 'Doğrulandı ✓' : 'Doğrulanmadı'}</Text>
              </View>
            </View>
          </View>

          <TouchableOpacity style={s.accountAction} onPress={() => router.push('/email-change' as any)}>
            <Feather name="mail" size={16} color={colors.primary} />
            <Text style={s.accountActionText}>E-posta Değiştir</Text>
            <Feather name="chevron-right" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity style={s.accountAction} onPress={() => router.push('/change-password' as any)}>
            <Feather name="lock" size={16} color={colors.primary} />
            <Text style={s.accountActionText}>Şifre Değiştir</Text>
            <Feather name="chevron-right" size={16} color={colors.textTertiary} />
          </TouchableOpacity>

          <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
            <Feather name="log-out" size={16} color={colors.error} />
            <Text style={s.logoutText}>Çıkış Yap</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.version}>{APP_VERSION_LABEL}</Text>
      </ScrollView>

      {/* ── Floating Settings Button ── */}
      {canEditSettings && (
        <TouchableOpacity
          style={[s.fab, { bottom: 24 + (0) }]}
          activeOpacity={0.85}
          onPress={() => router.push('/business-panel/ayarlar' as any)}
        >
          <Feather name="settings" size={17} color={colors.white} />
          <Text style={s.fabText}>Ayarlar</Text>
        </TouchableOpacity>
      )}

      {/* ── QR & Paylaş Sheet ── */}
      {business?.slug && (
        <QRShareSheet
          visible={shareSheetOpen}
          onClose={() => setShareSheetOpen(false)}
          slug={business.slug}
          name={business.name}
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },

  // Cover
  coverContainer: { height: COVER_HEIGHT, backgroundColor: colors.primaryLight },
  coverImage: { width: '100%', height: '100%' },
  coverPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  coverOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  coverActions: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
  },
  coverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 4 },
      android: { elevation: 3 },
    }),
  },
  coverBtnText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.textPrimary },

  // Main card
  mainCard: {
    backgroundColor: colors.white,
    marginHorizontal: spacing[4],
    marginTop: -32,
    borderRadius: radius.xl,
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: spacing[4],
    paddingHorizontal: spacing[4],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12 },
      android: { elevation: 4 },
    }),
  },
  avatarRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: colors.white,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    marginTop: -44,
    marginBottom: spacing[2],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  avatarImg: { width: '100%', height: '100%' },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing[2],
  },
  ratingText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },
  ratingCount: { fontSize: fontSize.xs, color: colors.textTertiary },
  bizName: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.textPrimary, textAlign: 'center' },
  category: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 4 },

  // Gallery
  gallerySection: { marginTop: spacing[5], paddingHorizontal: spacing[4] },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing[3], marginBottom: spacing[3] },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionSubtitle: { marginTop: 4, fontSize: fontSize.sm, color: colors.textSecondary },
  sectionCounter: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  galleryScroll: { gap: spacing[2] },
  galleryItem: { width: 96, height: 96, borderRadius: radius.md, overflow: 'hidden', position: 'relative' },
  portfolioItem: { width: 112, height: 112, borderRadius: radius.lg, overflow: 'hidden', position: 'relative' },
  galleryImg: { width: '100%', height: '100%' },
  galleryDelete: {
    position: 'absolute', top: 4, right: 4,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center', justifyContent: 'center',
  },
  galleryAdd: {
    width: 96, height: 96, borderRadius: radius.md,
    borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  galleryAddCount: { fontSize: fontSize.xs, color: colors.textTertiary },

  // WhatsApp notifications
  integrationsLink: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    marginTop: spacing[5], marginHorizontal: spacing[4], padding: spacing[3],
    borderRadius: radius.lg, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
  },
  integrationsTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  integrationsSubtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  whatsappSection: { marginTop: spacing[5], paddingHorizontal: spacing[4] },
  whatsappCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: '#128c7e33',
  },
  whatsappHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginBottom: spacing[3],
  },
  whatsappIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#128c7e18',
  },
  whatsappTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  whatsappSubtitle: { marginTop: 2, fontSize: fontSize.xs, color: colors.textSecondary },
  whatsappLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    padding: spacing[3],
    borderRadius: radius.md,
    backgroundColor: '#fffbeb',
    marginBottom: spacing[2],
  },
  whatsappLockedText: { flex: 1, fontSize: fontSize.xs, color: '#92400e' },
  whatsappOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
  },
  whatsappOptionCopy: { flex: 1 },
  whatsappOptionTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  whatsappOptionText: { marginTop: 2, fontSize: 11, lineHeight: 16, color: colors.textTertiary },
  whatsappDivider: { height: 1, backgroundColor: colors.border + '55', marginVertical: spacing[1] },

  // Account
  accountSection: { marginTop: spacing[5], paddingHorizontal: spacing[4] },
  accountCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border + '33',
    overflow: 'hidden',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: colors.border + '22',
  },
  accountLabel: { fontSize: fontSize.xs, color: colors.textTertiary, marginBottom: 1 },
  accountValue: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium },
  accountHint: { fontSize: fontSize.xs, color: colors.warning, marginTop: 2 },
  accountAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: spacing[2],
    paddingHorizontal: spacing[4],
    paddingVertical: 13,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border + '33',
  },
  accountActionText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.semibold },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    marginTop: spacing[3],
    paddingVertical: 13,
    borderRadius: radius.lg,
    backgroundColor: colors.error + '10',
    borderWidth: 1,
    borderColor: colors.error + '25',
  },
  logoutText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.error },

  version: { textAlign: 'center', fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing[6] },

  // FAB
  fab: {
    position: 'absolute',
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: radius.full,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 12 },
      android: { elevation: 8 },
    }),
  },
  fabText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(BusinessProfileScreen, {
  any: [PERM.SETTINGS_VIEW],
  title: 'İşletme Bilgileri',
});
