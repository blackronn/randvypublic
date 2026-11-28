import { useState, useEffect, useRef } from 'react';
import { APP_VERSION_LABEL } from '@/constants/app-version';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useAuthStore } from '@/stores/auth.store';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { useApiQuery } from '@/hooks/useApi';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PERM, type PermissionKey } from '@/constants/permissions';
import { api } from '@/services/api';
import { SetupProgressCard } from '@/components/panel/SetupProgressCard';
import { resetToAfterLogout } from '@/lib/session-exit';

interface MenuItem {
  icon: keyof typeof Feather.glyphMap;
  /**
   * Feather'da olmayan glyph'ler icin (ornegin QR kodu) MaterialCommunityIcons
   * ikonu; verilirse `icon` yerine bu cizilir. Ayni @expo/vector-icons
   * paketinden geldigi icin yeni native bagimlilik gerektirmez.
   */
  mciIcon?: keyof typeof MaterialCommunityIcons.glyphMap;
  iconBg?: string;
  label: string;
  subtitle?: string;
  href?: string;
  onPress?: () => void;
  badge?: string;
  danger?: boolean;
  /**
   * Bu ogeyi acan yetkiler. EN AZ BIRI yetiyor: bir ekran birden fazla is
   * yapiyorsa (ornegin Paketler hem satis hem sablon), herhangi birine yetkisi
   * olan ekrani gormeli.
   *
   * Bos birakilirsa oge herkese gorunur (kendi profili, cikis gibi).
   */
  perm?: PermissionKey[];
  /** Yetkiyle acilmayan, yalnizca isletme sahibine ait ogeler (abonelik). */
  ownerOnly?: boolean;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

/** GET /api/businesses/:id/deletion-request yaniti (bekleyen ya da son talep). */
interface DeletionRequestSummary {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  reason: string | null;
  adminNote: string | null;
  createdAt: string;
}

function Row({ item }: { item: MenuItem }) {
  const router = useRouter();

  const handlePress = () => {
    if (item.onPress) { item.onPress(); return; }
    if (item.href) router.push(item.href as any);
  };

  const bgColor = item.iconBg
    ? item.iconBg + '18'
    : item.danger
      ? colors.error + '15'
      : colors.primaryLight + '22';
  const iconColor = item.iconBg ?? (item.danger ? colors.error : colors.primary);

  return (
    <TouchableOpacity style={s.row} activeOpacity={0.65} onPress={handlePress}>
      <View style={[s.rowIcon, { backgroundColor: bgColor }]}>
        {item.mciIcon ? (
          <MaterialCommunityIcons name={item.mciIcon} size={18} color={iconColor} />
        ) : (
          <Feather name={item.icon} size={18} color={iconColor} />
        )}
      </View>
      <View style={s.rowTexts}>
        <Text style={[s.rowLabel, item.danger && { color: colors.error }]}>{item.label}</Text>
        {item.subtitle && <Text style={s.rowSub}>{item.subtitle}</Text>}
      </View>
      {item.badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{item.badge}</Text>
        </View>
      )}
      {!item.danger && (
        <Feather name="chevron-right" size={16} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

// ─── Auto-confirm switch (kompakt, raporların üstünde) ───────────────────────
function AutoConfirmToggle() {
  const { businessId, staffId, staffProfile } = useOwnedBusiness();
  const qc = useQueryClient();

  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (staffProfile?.autoConfirmAppointments !== undefined) {
      setEnabled(staffProfile.autoConfirmAppointments);
    }
  }, [staffProfile?.autoConfirmAppointments]);

  const handleToggle = async (next: boolean) => {
    if (!businessId || !staffId) {
      Toast.show({ type: 'error', text1: 'Personel profili bulunamadı' });
      return;
    }
    setEnabled(next); // optimistic
    setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/auto-confirm`, {
        autoConfirmAppointments: next,
      });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
      Toast.show({
        type: 'success',
        text1: next ? 'Otomatik onay AÇIK' : 'Otomatik onay KAPALI',
        text2: next ? 'Sana alınan randevular otomatik onaylanacak' : 'Manuel onaylama gerekecek',
      });
    } catch {
      setEnabled(!next);
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.autoConfirmCard}>
      <View style={[s.autoConfirmIcon, { backgroundColor: enabled ? '#10b981' : colors.primary }]}>
        <Feather name="zap" size={14} color={colors.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.autoConfirmTitle}>Otomatik Onay</Text>
        <Text style={s.autoConfirmSub}>
          {enabled ? 'Gelen randevular direkt onaylanır' : 'Randevuları manuel onaylıyorsun'}
        </Text>
      </View>
      <Switch
        value={enabled}
        disabled={saving || !businessId || !staffId}
        onValueChange={handleToggle}
        trackColor={{ false: colors.border, true: '#10b98155' }}
        thumbColor={enabled ? '#10b981' : (colors.outline ?? '#fff')}
      />
    </View>
  );
}

export default function MenuScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { business, businessId } = useOwnedBusiness();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  // ROL DEGIL YETKI. "Isletme Yonetimi" bolumu eskiden role gore gizleniyordu;
  // artik her oge kendi yetkisine bakiyor ve yetkilendirilmis personel de
  // yalnizca acabildigi ekranlari goruyor.
  const perm = useMyPermissions();
  const isOwner = user?.role === 'BUSINESS_OWNER';
  const [deletePromptOpen, setDeletePromptOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const isStaff = user?.role === 'STAFF';

  /**
   * ISLETME SILME = ADMIN ONAYLI TALEP.
   *
   * Isletme sahibi "sil" dediginde veri aninda gitmez: talep admin paneline
   * duser, sahip uygulamayi kullanmaya devam eder ve sonucu bildirimle ogrenir.
   * Bu yuzden sahip icin sifre modali/logout yerine sebep soran kucuk bir
   * form acilir. Musteri/personel hesaplari eski aninda-silme yolunda kalir
   * (magaza kurali: musteri hesabini kendisi silebilmeli).
   */
  const deletionSheetRef = useRef<GorhomBottomSheet>(null);
  const [deletionReason, setDeletionReason] = useState('');
  const [submittingDeletion, setSubmittingDeletion] = useState(false);
  const deletionQueryKey = ['business-deletion-request', businessId];
  const { data: deletionRequest } = useApiQuery<DeletionRequestSummary | null>(
    deletionQueryKey,
    `/api/businesses/${businessId}/deletion-request`,
    { enabled: Boolean(isOwner && businessId) },
  );
  const pendingDeletion = deletionRequest?.status === 'PENDING' ? deletionRequest : null;

  const openDeletionRequest = () => {
    setDeletionReason('');
    deletionSheetRef.current?.expand();
  };

  const submitDeletionRequest = async () => {
    if (!businessId) return;
    setSubmittingDeletion(true);
    try {
      await api.post(`/api/businesses/${businessId}/deletion-request`, {
        reason: deletionReason.trim() || null,
      });
      deletionSheetRef.current?.close();
      Toast.show({
        type: 'success',
        text1: 'Talebiniz alındı',
        text2: 'İnceleme sonucunu bildirimle ileteceğiz.',
      });
      void qc.invalidateQueries({ queryKey: deletionQueryKey });
    } catch (e: any) {
      const data = e?.response?.data;
      Toast.show({
        type: 'error',
        text1: 'Talep gönderilemedi',
        text2: data?.message ?? data?.details?.[0]?.message ?? 'Bilinmeyen hata',
      });
    } finally {
      setSubmittingDeletion(false);
    }
  };

  const cancelDeletionRequest = () => {
    if (!businessId) return;
    Alert.alert('Silme talebini iptal et', 'Bekleyen silme talebiniz geri çekilecek. Devam edilsin mi?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Talebi İptal Et',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/businesses/${businessId}/deletion-request`);
            Toast.show({ type: 'success', text1: 'Silme talebiniz iptal edildi' });
            void qc.invalidateQueries({ queryKey: deletionQueryKey });
          } catch (e: any) {
            Toast.show({
              type: 'error',
              text1: 'İptal edilemedi',
              text2: e?.response?.data?.message ?? 'Bilinmeyen hata',
            });
          }
        },
      },
    ]);
  };

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '';

  /**
   * Kendi hesabini kalici olarak siler.
   *
   * Iki asamali: once ne kaybedilecegi acikca yazilir, sonra sifre istenir.
   * Sifre sunucuda dogrulanir — oturumu ele geciren biri tek dokunusla hesabi
   * silememeli. Isletme SAHIBI bu yola girmez: isletme silme admin onayli
   * talep akisidir (openDeletionRequest).
   *
   * Sifre icin `Alert.prompt` kullanilmadi: o yalnizca iOS'ta calisiyor,
   * Android'de sessizce hicbir sey olmuyordu.
   */
  const handleDeleteAccount = () => {
    // Sahip: dogrudan silme kapali (sunucu da 422 doner); talep akisina git.
    if (isOwner && businessId) {
      openDeletionRequest();
      return;
    }
    const warning = 'Hesabın kalıcı olarak silinecek. Bu işlem geri alınamaz.';

    Alert.alert('Hesabı Sil', warning, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Devam Et',
        style: 'destructive',
        onPress: () => {
          setDeletePassword('');
          setDeletePromptOpen(true);
        },
      },
    ]);
  };

  const confirmDeleteAccount = async () => {
    if (!deletePassword) {
      Toast.show({ type: 'error', text1: 'Şifre gerekli' });
      return;
    }
    setDeleting(true);
    try {
      await api.delete('/api/auth/me', { data: { password: deletePassword } });
      setDeletePromptOpen(false);
      await logout();
      qc.clear();
      Toast.show({ type: 'success', text1: 'Hesabın silindi' });
      resetToAfterLogout('/(auth)/login');
    } catch (e: any) {
      // Sunucu bazen `message` yerine dogrulama `details`i donuyor; ikisi de
      // yoksa en azindan HTTP kodunu goster — "tekrar deneyin" demek sebebi
      // gizliyor ve sorunu bulmayi imkansizlastiriyordu.
      const data = e?.response?.data;
      const reason =
        data?.message
        ?? data?.details?.[0]?.message
        ?? data?.error
        ?? (e?.response?.status ? `Sunucu hatası (${e.response.status})` : e?.message)
        ?? 'Bilinmeyen hata';
      Toast.show({ type: 'error', text1: 'Hesap silinemedi', text2: reason });
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Çıkış Yap', 'Hesabından çıkmak istiyor musun?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Çıkış',
        style: 'destructive',
        onPress: async () => {
          await logout();
          qc.clear();
          resetToAfterLogout('/(auth)/login');
        },
      },
    ]);
  };

  const goToHome = () => {
    router.replace({ pathname: '/(tabs)', params: { tab: 'index' } });
  };

  /**
   * Menu iskeleti. Her oge yetkisini kendi tasiyor; asagida yetkiye gore
   * suzuluyor ve bosalan bolum hic cizilmiyor.
   *
   * Kapsam ayrimi olan yerlerde DAR anahtar soruluyor (`reports.view.own`,
   * `checkouts.view.own`); genis yetki dar olani kapsadigi icin ikinci bir
   * kontrol yazmaya gerek yok (bkz. constants/permissions.ts IMPLIES).
   */
  const allSections: MenuSection[] = [
    {
      title: 'Raporlar',
      items: [
        { icon: 'bar-chart-2', iconBg: '#6366f1', label: 'Gelir Raporu', subtitle: 'Günlük, haftalık ve aylık gelir takibi', href: '/business-panel/rapor', perm: [PERM.REPORTS_VIEW_OWN] },
        { icon: 'list', iconBg: '#3b82f6', label: 'Tüm Randevular', subtitle: 'Geçmiş ve gelecek randevuları gör', href: '/business-panel/appointments', perm: [PERM.APPOINTMENTS_VIEW_OWN] },
        { icon: 'shopping-bag', iconBg: '#10b981', label: 'Adisyon & Satışlar', subtitle: 'Satış oluştur, tahsilat al ve geçmişi gör', href: '/business-panel/checkout', perm: [PERM.CHECKOUTS_VIEW_OWN, PERM.CHECKOUTS_CREATE] },
        { icon: 'trending-down', iconBg: '#ef4444', label: 'Masraflar', subtitle: 'Gider ekle, kategorilere ayır ve takip et', href: '/business-panel/masraflar', perm: [PERM.EXPENSES_VIEW] },
        { icon: 'dollar-sign', iconBg: '#0ea5e9', label: 'Kasa Raporu', subtitle: 'Gelir, masraf ve net kasa özeti', href: '/business-panel/kasa-raporu', perm: [PERM.CASH_REPORT_VIEW] },
        { icon: 'clock', iconBg: '#f97316', label: 'Bekleme Listesi', subtitle: 'Yer arayan müşteriler; iptal olunca otomatik teklif gider', href: '/business-panel/bekleme-listesi', perm: [PERM.WAITLIST_VIEW] },
      ],
    },
    {
      title: 'İşletme Yönetimi',
      items: [
        { icon: 'credit-card', iconBg: '#f59e0b', label: 'Borç Takibi', subtitle: 'Borcu olan müşteriler ve tahsilat', href: '/business-panel/borc-takibi', perm: [PERM.DEBTS_VIEW] },
        { icon: 'zap', iconBg: '#8b5cf6', label: 'Entegrasyonlar', subtitle: 'Otomatik onay, mesaj bildirimleri ve takvim', href: '/business-panel/entegrasyonlar', perm: [PERM.SETTINGS_VIEW, PERM.SETTINGS_MANAGE] },
        { icon: 'message-square', iconBg: '#14b8a6', label: 'Müşteri Geri Bildirimleri', subtitle: 'Yorumları ve puanları incele', href: '/business-panel/geri-bildirimler', perm: [PERM.REVIEWS_VIEW] },
        { icon: 'scissors', iconBg: '#0c8a5c', label: 'Hizmetler Kurulumu', subtitle: 'Hizmet ekle, düzenle ve kategorilere ayır', href: '/business-panel/services', perm: [PERM.SERVICES_VIEW] },
        { icon: 'gift', iconBg: '#8b5cf6', label: 'Paketler', subtitle: 'Seans paketleri oluştur, sat ve müşteri paketlerini yönet', href: '/business-panel/paketler', perm: [PERM.PACKAGES_TEMPLATES_MANAGE, PERM.PACKAGES_SELL, PERM.PACKAGES_ADJUST] },
        { icon: 'package', iconBg: '#d97706', label: 'Ürünler ve Stok', subtitle: 'Ürün ekle, stok hareketi gir ve kâr raporunu gör', href: '/business-panel/urunler', perm: [PERM.PRODUCTS_VIEW] },
        { icon: 'layers', iconBg: '#0891b2', label: 'Kaynaklar', subtitle: 'Oda, kabin ve cihazları tanımla, hizmetlere bağla', href: '/business-panel/kaynaklar', perm: [PERM.RESOURCES_VIEW] },
        { icon: 'tag', iconBg: '#e11d48', label: 'Kampanyalar', subtitle: 'Süreli indirim ve hizmet kampanyaları oluştur', href: '/business-panel/campaigns', perm: [PERM.CAMPAIGNS_MANAGE] },
        { icon: 'percent', iconBg: '#e11d48', label: 'Kuponlar', subtitle: 'İndirim kodu tanımla, adisyonda kullandır', href: '/business-panel/kuponlar', perm: [PERM.COUPONS_VIEW] },
        { icon: 'clock', iconBg: '#10b981', label: 'İşletme Çalışma Saatleri', subtitle: 'Salonun açılış ve kapanış saatleri', href: '/business-panel/settings', ownerOnly: true },
        ...(isOwner ? [{ icon: 'user', iconBg: '#0c8a5c', label: 'Kendi Çalışma Saatlerim', subtitle: 'Kendi saatlerim ve randevu başlangıç aralığım', href: '/business-panel/my-profile?hours=1' } as MenuItem] : []),
        // Sahibin de bir personel kaydi var; "Kazancimi goster" gibi kisisel
        // tercihleri bu ekranda. Baska yerden ulasilamiyordu.
        ...(isOwner ? [{ icon: 'eye', iconBg: '#0c8a5c', label: 'Profilim', subtitle: 'Kişisel ayarlarım ve kazanç gösterimi', href: '/business-panel/my-profile' } as MenuItem] : []),
        { icon: 'users', iconBg: '#f59e0b', label: 'Personel Yönetimi', subtitle: 'Personel ekle, düzenle ve izinleri yönet', href: '/business-panel/staff', perm: [PERM.STAFF_VIEW] },
        // Buradaki giris YONETICI gorunumu (kurallar, hakedis, odeme). Yalnizca
        // kendi primini goren personel bunu degil, asagidaki "Primim"i gorur.
        { icon: 'award', iconBg: '#6366f1', label: 'Prim', subtitle: 'Prim kurallarını belirle, hakediş ve ödemeleri takip et', href: '/business-panel/prim', perm: [PERM.COMMISSIONS_RULES_VIEW, PERM.COMMISSIONS_VIEW_ALL, PERM.COMMISSIONS_PAYOUT] },
        { icon: 'umbrella', iconBg: '#ef4444', label: 'İzinler & Tatiller', subtitle: 'Tatil günlerini işaretle, randevu alınmasını engelle', href: '/business-panel/time-off', perm: [PERM.TIMEOFF_VIEW] },
        { icon: 'briefcase', iconBg: '#3b82f6', label: 'İşletme Bilgileri & Galeri', subtitle: 'İşletme adı, adres, iletişim ve fotoğraflar', href: '/business-panel/profile', perm: [PERM.SETTINGS_VIEW] },
        // Duzenleme formuna dogrudan giris; profil ekrani settings.view ile
        // acildigi icin salt-okunur kalan personel bu satiri hic gormez.
        { icon: 'edit-2', iconBg: '#3b82f6', label: 'Bilgileri Düzenle', subtitle: 'Ad, açıklama, telefon, e-posta, web sitesi ve adres', href: '/business-panel/isletme-bilgileri', perm: [PERM.SETTINGS_MANAGE] },
        { icon: 'grid', mciIcon: 'qrcode', iconBg: '#0ea5e9', label: 'QR Kod & Url', subtitle: 'QR kodun ve randevu linkin — kopyala, paylaş', href: '/business-panel/online-randevu', perm: [PERM.SETTINGS_VIEW] },
        { icon: 'share-2', iconBg: '#ec4899', label: 'Sosyal Medya', subtitle: 'Instagram, TikTok, Facebook ve diğer hesaplar', href: '/business-panel/social-media', perm: [PERM.SOCIAL_MANAGE] },
      ],
    },
    {
      // Abonelik bir YETKI degil MULKIYET meselesi: parayi isletme sahibi
      // oduyor, yetkilendirilmis personelin gorecegi bir sey yok.
      title: 'Abonelik & Ödeme',
      items: [
        { icon: 'credit-card', iconBg: '#8b5cf6', label: 'Abonelik', subtitle: 'Plan detayları, bitiş tarihi ve ödeme geçmişi', href: '/business-panel/abonelik', ownerOnly: true },
      ],
    },
    ...(isStaff
      ? [
          {
            title: 'Personel',
            items: [
              // Kendi profili yetkiye bagli degil; herkes kendi bilgisini gorur.
              { icon: 'user', iconBg: '#0c8a5c', label: 'Profilim', subtitle: 'Bio, hizmetler ve çalışma saatlerini düzenle', href: '/business-panel/my-profile' },
              { icon: 'clock', iconBg: '#10b981', label: 'Kendi Çalışma Saatlerim', subtitle: 'Kendi saatlerim ve randevu başlangıç aralığım', href: '/business-panel/my-profile?hours=1' },
              // Personel yalnizca kendi primini gorur; sunucu ozeti kendi
              // kaydina daraltiyor, kurallar ucu ise 403 donuyor.
              //
              // Yonetici gorunumune yetkisi olan personelde bu satir cikarilir;
              // aksi halde ayni ekran menude iki kez gorunurdu.
              ...(perm.hasAny(PERM.COMMISSIONS_RULES_VIEW, PERM.COMMISSIONS_VIEW_ALL, PERM.COMMISSIONS_PAYOUT)
                ? []
                : [{ icon: 'award', iconBg: '#6366f1', label: 'Primim', subtitle: 'Tahakkuk eden, hak edilen ve ödenen prim özetin', href: '/business-panel/prim', perm: [PERM.COMMISSIONS_VIEW_OWN] }]),
            ] as MenuItem[],
          },
        ]
      : []),
    {
      title: 'Hesap',
      items: [
        {
          icon: 'home',
          iconBg: '#0c8a5c',
          label: 'Ana Sayfaya Geç',
          subtitle: 'İşletme hesabından çıkmadan normal ana sayfaya dön',
          onPress: goToHome,
        },
        {
          icon: 'help-circle',
          iconBg: '#14b8a6',
          label: 'Yardım & Destek',
          subtitle: 'Destek kaydı oluştur, sık sorulanları gör',
          href: '/business-panel/profile-help',
        },
        // Sahipte bekleyen talep varsa satir "inceleniyor · iptal et"e doner;
        // yoksa talep acma girisi. Personel/musteri icin eski aninda-silme.
        ...(isOwner && pendingDeletion
          ? [{
              icon: 'clock' as const,
              iconBg: '#f59e0b',
              label: 'Silme talebi inceleniyor',
              subtitle: `Gönderildi: ${new Date(pendingDeletion.createdAt).toLocaleDateString('tr-TR')} · Dokunarak iptal et`,
              onPress: cancelDeletionRequest,
            }]
          : [{
              icon: 'trash-2' as const,
              label: isOwner ? 'İşletmeyi Sil' : 'Hesabı Sil',
              subtitle: isOwner
                ? 'Silme talebi oluştur; admin onayından sonra işletme ve hesabın kalıcı olarak silinir'
                : 'Hesabın ve tüm verilerin kalıcı olarak silinir',
              onPress: handleDeleteAccount,
              danger: true,
            }]),
        {
          icon: 'log-out',
          label: 'Çıkış Yap',
          onPress: handleLogout,
          danger: true,
        },
      ],
    },
  ];

  /**
   * Yetkiye gore suzme.
   *
   * Yetkiler henuz yuklenmediyse (`perm.isLoading`) yetkiye bagli ogeler
   * cizilmez; yarim saniyelik bir liste "once gorunup sonra kaybolma"
   * yanip sonmesinden iyi. Yetkisiz ogesi kalmayan bolum hic basilmaz.
   */
  const sections: MenuSection[] = allSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.ownerOnly) return isOwner;
        if (!item.perm) return true;
        if (perm.isLoading) return false;
        return perm.hasAny(...item.perm);
      }),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <>
    <ScrollView
      style={[s.container, { paddingTop: insets.top }]}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
    >
      {/* ── Profil Kartı ── */}
      <View style={s.profileCard}>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initials}</Text>
        </View>
        <View style={s.profileInfo}>
          <Text style={s.profileName}>
            {user?.firstName} {user?.lastName}
          </Text>
          <Text style={s.profileRole}>
            {isOwner ? 'İşletme Sahibi' : 'Personel'}
          </Text>
          {business?.name ? (
            <Text style={s.profileBiz}>{business.name}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          style={s.editBtn}
          onPress={() => router.push(isStaff ? '/business-panel/my-profile' as any : '/business-panel/profile' as any)}
        >
          <Feather name="edit-2" size={15} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* ── Otomatik Onay Switch (kompakt — raporların üstünde) ── */}
      {/* Otomatik onay ayari Entegrasyonlar ekranina tasindi; burada ikinci
          bir kopyasi tutulmuyor. */}

      {/* ── Kurulum karti: "Isletmeni tamamla" — Raporlar'in hemen ustunde ──
          Hizmet/personel/saat/fotograf adimlarini sayar; hepsi bitince kendini
          gizler. Adimlar ayar ekranlarina gittigi icin settings.view ister. */}
      {businessId && perm.has(PERM.SETTINGS_VIEW) && (
        <SetupProgressCard businessId={businessId} />
      )}

      {/* ── Menü Bölümleri ── */}
      {sections.map((section) => (
        <View key={section.title} style={s.section}>
          <Text style={s.sectionTitle}>{section.title.toUpperCase()}</Text>
          <View style={s.sectionCard}>
            {section.items.map((item, i) => (
              <View key={item.label}>
                <Row item={item} />
                {i < section.items.length - 1 && <View style={s.divider} />}
              </View>
            ))}
          </View>
        </View>
      ))}

      {/* ── Versiyon ── */}
      <Text style={s.version}>{APP_VERSION_LABEL}</Text>

      <View style={{ height: 80 }} />
    </ScrollView>

      {/* Hesap silme onayi — sifre. Alert.prompt Android'de calismadigi icin
          platformdan bagimsiz bir pencere kullaniliyor. */}
      <Modal
        visible={deletePromptOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeletePromptOpen(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Şifreni gir</Text>
            <Text style={s.modalText}>
              Silme işlemini onaylamak için hesap şifreni yaz. Bu işlem geri alınamaz.
            </Text>
            <TextInput
              style={s.modalInput}
              value={deletePassword}
              onChangeText={setDeletePassword}
              placeholder="Şifre"
              placeholderTextColor={colors.textTertiary}
              secureTextEntry
              autoCapitalize="none"
            />
            <View style={s.modalActions}>
              <TouchableOpacity
                onPress={() => setDeletePromptOpen(false)}
                disabled={deleting}
                hitSlop={8}
              >
                <Text style={s.modalCancel}>Vazgeç</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void confirmDeleteAccount()}
                disabled={deleting || !deletePassword}
                hitSlop={8}
              >
                <Text style={[s.modalDelete, (deleting || !deletePassword) && { opacity: 0.5 }]}>
                  {deleting ? 'Siliniyor…' : 'Hesabı Sil'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Isletme silme TALEBI formu (yalnizca sahip). Sifre istenmez: veri
          silinmiyor, admin onayina gidiyor; sahip uygulamayi kullanmaya
          devam eder. */}
      <AppBottomSheet
        ref={deletionSheetRef}
        title="İşletmeyi Sil"
        snapPoints={['65%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.deletionWarn}>
          Talebiniz admin tarafından incelenecek. Talebiniz onaylandığında işletme
          hesabınız ve verileriniz (randevular, adisyonlar, müşteriler, masraflar ve
          tüm geçmiş) kalıcı olarak silinir; bu işlem geri alınamaz.
        </Text>
        <Text style={s.deletionHint}>
          İnceleme tamamlanana kadar uygulamayı kullanmaya devam edebilir, talebi
          dilediğiniz an iptal edebilirsiniz.
        </Text>
        <Input
          label="Sebep (isteğe bağlı)"
          value={deletionReason}
          onChangeText={setDeletionReason}
          placeholder="İşletmemi kapatıyorum"
          multiline
          maxLength={1000}
          inputComponent={BottomSheetTextInput}
        />
        <Button
          title="Silme Talebi Gönder"
          variant="danger"
          onPress={() => void submitDeletionRequest()}
          loading={submittingDeletion}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
        <Button
          title="Vazgeç"
          variant="ghost"
          onPress={() => deletionSheetRef.current?.close()}
          fullWidth
          style={{ marginTop: spacing[2] }}
        />
      </AppBottomSheet>
    </>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing[4] },

  deletionWarn: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    lineHeight: 20,
    marginBottom: spacing[2],
  },
  deletionHint: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: spacing[4],
  },

  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: spacing[4],
    gap: spacing[3],
    marginBottom: spacing[4],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },

  // Otomatik onay kompakt kart
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center', justifyContent: 'center', padding: spacing[5],
  },
  modalCard: {
    width: '100%', borderRadius: radius.lg, backgroundColor: colors.white,
    padding: spacing[4], gap: spacing[2],
  },
  modalTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  modalText: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 18 },
  modalInput: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: 10,
    fontSize: fontSize.sm, color: colors.textPrimary, marginTop: spacing[1],
  },
  modalActions: {
    flexDirection: 'row', justifyContent: 'flex-end',
    gap: spacing[5], marginTop: spacing[2],
  },
  modalCancel: { fontSize: fontSize.sm, color: colors.textSecondary },
  modalDelete: { fontSize: fontSize.sm, color: colors.error, fontWeight: fontWeight.semibold },
  autoConfirmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[3],
    paddingVertical: 10,
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border + '40',
  },
  autoConfirmIcon: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  autoConfirmTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  autoConfirmSub: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: colors.primaryLight + '44',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: fontWeight.bold, color: colors.primary },
  profileInfo: { flex: 1 },
  profileName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  profileRole: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.medium, marginTop: 2 },
  profileBiz: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  editBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.primaryLight + '33',
    alignItems: 'center', justifyContent: 'center',
  },

  section: { marginBottom: spacing[4] },
  sectionTitle: {
    fontSize: 11, fontWeight: fontWeight.semibold,
    color: colors.textTertiary, letterSpacing: 0.8,
    marginBottom: spacing[2], marginLeft: spacing[1],
  },
  sectionCard: {
    backgroundColor: colors.white, borderRadius: radius.xl,
    overflow: 'hidden', borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing[4], paddingVertical: 14, gap: spacing[3],
  },
  rowIcon: {
    width: 38, height: 38, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  rowTexts: { flex: 1 },
  rowLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  rowSub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  badge: {
    backgroundColor: colors.primary, borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  badgeText: { fontSize: 11, color: '#fff', fontWeight: fontWeight.bold },
  divider: { height: 1, backgroundColor: colors.border + '33', marginLeft: 68 },

  version: {
    textAlign: 'center', fontSize: fontSize.xs,
    color: colors.textTertiary, marginTop: spacing[2],
  },
});
