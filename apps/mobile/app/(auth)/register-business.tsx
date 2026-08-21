import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { goBackSafely } from '@/utils/safe-back';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import Toast from 'react-native-toast-message';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Button, Input } from '@/components/ui';
import { OtpInput } from '@/components/auth/OtpInput';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';
import { getApiError } from '@/utils/api-error';
import { LocationPickerModal } from '@/components/LocationPickerModal';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

// ─── Types ────────────────────────────────────────────────────────────────────
interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: { main_text: string; secondary_text: string };
}
interface PlaceDetails {
  name: string;
  formatted_address: string;
  formatted_phone_number?: string;
  website?: string;
  geometry: { location: { lat: number; lng: number } };
  address_components: { long_name: string; short_name: string; types: string[] }[];
}
interface Category {
  id: string;
  name: string;
  slug?: string | null;
  iconUrl?: string | null;
  children?: CategoryOption[];
}

function parseAddr(comps: PlaceDetails['address_components']) {
  let street = '', num = '', city = '', district = '', postalCode = '';
  for (const c of comps) {
    if (c.types.includes('route')) street = c.long_name;
    if (c.types.includes('street_number')) num = c.long_name;
    if (c.types.includes('locality')) city = c.long_name;
    if (c.types.includes('administrative_area_level_1') && !city) city = c.long_name;
    if (c.types.includes('sublocality_level_1')) district = c.long_name;
    if (c.types.includes('administrative_area_level_2') && !district) district = c.long_name;
    if (c.types.includes('postal_code')) postalCode = c.long_name;
  }
  return { street: num ? `${street} No:${num}` : street, city, district, postalCode };
}

/** Adresi elle girme penceresinin stilleri. */
const mm = StyleSheet.create({
  flex: { flex: 1 },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxHeight: '92%',
    flexShrink: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingVertical: spacing[4],
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  formScroll: { flexShrink: 1 },
  formContent: { padding: spacing[4], gap: spacing[4] },
  addressInput: { minHeight: 88, textAlignVertical: 'top', paddingTop: spacing[3] },
  footer: { paddingHorizontal: spacing[4], paddingBottom: spacing[4], gap: spacing[1] },
  mapRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], minHeight: 44,
  },
  mapText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
});

type Step = 1 | 2 | 3 | 4 | 5;

const ALL_STEPS: Step[] = [1, 2, 3, 4, 5];

/** Ilerleme basligindaki adim adlari ve tek cumlelik aciklamalari. */
const STEP_META: Record<Step, { title: string; desc: string }> = {
  1: { title: 'Hesabın', desc: 'İşletmeni bu hesapla yöneteceksin.' },
  2: { title: 'İşletmen', desc: 'Müşterilerin seni bu adla bulacak.' },
  3: { title: 'Kategori', desc: 'İşletmen hangi alanda hizmet veriyor?' },
  4: { title: 'İletişim', desc: 'Müşterilerin sana nasıl ulaşacak?' },
  5: { title: 'Doğrulama', desc: 'Telefonuna gönderdiğimiz 6 haneli kodu gir.' },
};

/** Kategori kartinda gorsel gostermek icin gereken alanlar. */
interface CategoryOption {
  id: string;
  name: string;
  slug?: string | null;
  iconUrl?: string | null;
}

/** Kategori gorselleri web ile ayni proxy'den gelir. */
const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://randvy.com';
const CATEGORY_IMAGE_VERSION = '20260719';

function categoryImageUrl(category: CategoryOption): string | undefined {
  const adminImage = category.iconUrl?.trim();
  if (adminImage) return adminImage;
  if (!category.slug) return undefined;
  return `${SITE_URL}/api/category-images/${category.slug}?v=${CATEGORY_IMAGE_VERSION}`;
}

/** Girilen numarayi "+90 5XX XXX XX XX" bicimine getirir. */
function formatOwnerPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(-10);
  if (d.length < 10) return raw.trim();
  return `+90 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}

// ─── Kategori karti ───────────────────────────────────────────────────────────
/**
 * Gorselli kategori karti. Gorsel gelene kadar yumusak bir yer tutucu durur;
 * gorsel yuklenince ustune solarak biner. Secili kartin cercevesi ve kose
 * isareti belirginlesir.
 */
function CategoryCard({
  category, active, width, onPress,
}: { category: CategoryOption; active: boolean; width: number; onPress: () => void }) {
  const img = categoryImageUrl(category);
  const opacity = useSharedValue(0);
  const imageStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={category.name}
      onPress={onPress}
      style={({ pressed }) => [
        s.catCard,
        { width },
        active ? s.catCardActive : null,
        pressed ? s.catCardPressed : null,
      ]}
    >
      <View style={s.catImageWrap}>
        <Feather name="image" size={20} color={colors.textTertiary} />
        {img ? (
          <Animated.Image
            source={{ uri: img }}
            resizeMode="cover"
            style={[s.catImage, imageStyle]}
            onLoad={() => { opacity.value = withTiming(1, { duration: 220 }); }}
          />
        ) : null}
        {active ? (
          <View style={s.catCheck}>
            <Feather name="check" size={14} color={colors.white} />
          </View>
        ) : null}
      </View>
      <Text style={[s.catLabel, active ? s.catLabelActive : null]} numberOfLines={1} ellipsizeMode="tail">
        {category.name}
      </Text>
    </Pressable>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function RegisterBusinessScreen() {
  const isLoggedIn = useAuthStore(st => st.isAuthenticated);
  const updateUser = useAuthStore(st => st.updateUser);
  const login = useAuthStore(st => st.login);
  const { width: windowWidth } = useWindowDimensions();

  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  /**
   * Kurulum adimlari:
   *  1 Hesap + yasal onay · 2 Isletme adi/adres · 3 Kategori · 4 Iletisim · 5 Dogrulama
   *
   * Hesap 4. adimin sonunda olusturulur, 5. adimda dogrulanir ve isletme kaydi
   * atilir (bkz. startVerification / submitOtp).
   *
   * Giris yapmis kullanici (musteri hesabindan isletme aciyor) hesap adimina
   * ihtiyac duymaz; akisa `firstStep`ten girer. Ilerleme gostergesi yalnizca
   * bu kullanicinin gorecegi adimlari sayar (atlanan adimlar gosterilmez).
   *
   * `firstStep` acilista bir kez belirlenir: dogrulama adimi oturum acinca
   * `isLoggedIn` true'ya doner, sayac o anda 5/5'ten 3/3'e sicramamali.
   */
  // Giris yapmis kullanici hesap (1) ve dogrulama (5) adimlarini atlar; akisa
  // ISLETMEN (2) adimindan girer — kategoriden degil. Onceden 3'tu ve bu,
  // 5 adima gecilirken guncellenmemis eski bir numaraydi: 3 artik kategori
  // oldugu icin isletme adi/adresi hic sorulmuyor ve akis cikmaza giriyordu.
  const [firstStep] = useState<Step>(() => (isLoggedIn ? 2 : 1));
  const [step, setStep] = useState<Step>(firstStep);
  // Giris yapmis kullanicinin dogrulanacak bir hesabi zaten var; 5. adim
  // onun icin yok. Sayac ve son-adim etiketi bu listeden turer.
  const visibleSteps = useMemo(
    () => ALL_STEPS.filter((n) => n >= firstStep && !(isLoggedIn && n === 5)),
    [firstStep, isLoggedIn],
  );
  const stepIndex = Math.max(0, visibleSteps.indexOf(step));
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === visibleSteps.length - 1;
  const [otp, setOtp] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setInterval(() => setResendCountdown(s => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  // Adim degisince sayfa basa sarilir; klavye acik kaldiysa kapanir.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  // ── Categories ──
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  useEffect(() => {
    api.get('/api/categories').then((res: any) => {
      const cats: Category[] = res.data?.data ?? [];
      setCategories(cats.flatMap(c => [
        { id: c.id, name: c.name, slug: c.slug, iconUrl: c.iconUrl },
        ...(c.children ?? []),
      ]));
    }).catch(() => {});
  }, []);

  // ── Owner fields (sadece login değilse) ──
  const [ownerFirst, setOwnerFirst] = useState('');
  const [ownerLast, setOwnerLast] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [ownerPassConfirm, setOwnerPassConfirm] = useState('');

  // ── Business fields ──
  const [bizName, setBizName] = useState('');
  const [bizPlaceId, setBizPlaceId] = useState('');
  const [bizCatId, setBizCatId] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizEmail, setBizEmail] = useState('');
  const [bizWebsite, setBizWebsite] = useState('');
  const [bizDesc, setBizDesc] = useState('');
  const [bizAddr, setBizAddr] = useState({
    street: '', city: '', district: '', postalCode: '', latitude: null as number | null, longitude: null as number | null,
  });
  const [googleFilled, setGoogleFilled] = useState(false);
  const [showManualAddress, setShowManualAddress] = useState(false);
  const [manualAddressError, setManualAddressError] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  // Modal kapanırken önce odağı ve klavyeyi temizlemek, özellikle Android'de
  // klavyenin kapanmış modalın üzerinde kalmasını engeller.
  const closeManualAddress = useCallback(() => {
    Keyboard.dismiss();
    setShowManualAddress(false);
  }, []);

  useEffect(() => {
    if (!showManualAddress) Keyboard.dismiss();
  }, [showManualAddress]);

  // ── Errors ──
  const [errs, setErrs] = useState<Record<string, string>>({});

  // ── Places autocomplete ──
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleNameChange = useCallback((text: string) => {
    setBizName(text);
    setBizPlaceId('');
    setGoogleFilled(false);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.length < 2) { setPredictions([]); setShowPredictions(false); return; }
    debounceRef.current = setTimeout(async () => {
      setLoadingSearch(true);
      try {
        const res: any = await api.get(`/api/places/autocomplete?input=${encodeURIComponent(text)}`);
        const data: PlacePrediction[] = res.data?.data ?? [];
        setPredictions(data);
        setShowPredictions(data.length > 0);
      } catch { setPredictions([]); setShowPredictions(false); }
      finally { setLoadingSearch(false); }
    }, 300);
  }, []);

  const handleSelectPlace = async (p: PlacePrediction) => {
    Keyboard.dismiss();
    setShowPredictions(false);
    setBizName(p.structured_formatting.main_text);
    setBizPlaceId(p.place_id);
    setLoadingDetails(true);
    try {
      const res: any = await api.get(`/api/places/details?placeId=${p.place_id}`);
      const d: PlaceDetails = res.data?.data;
      if (!d) return;
      const addr = parseAddr(d.address_components ?? []);
      setBizAddr({
        street: addr.street || d.formatted_address,
        city: addr.city,
        district: addr.district,
        postalCode: addr.postalCode,
        latitude: d.geometry?.location?.lat || null,
        longitude: d.geometry?.location?.lng || null,
      });
      if (!bizPhone && d.formatted_phone_number) setBizPhone(d.formatted_phone_number.replace(/\s/g, ''));
      if (!bizWebsite && d.website) setBizWebsite(d.website);
      setGoogleFilled(true);
    } catch { setGoogleFilled(true); }
    finally { setLoadingDetails(false); }
  };

  const clearBizName = () => {
    setBizName('');
    setBizPlaceId('');
    setShowPredictions(false);
    setGoogleFilled(false);
    setBizAddr({ street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null });
  };

  const saveManualAddress = async () => {
    Keyboard.dismiss();
    if (!bizAddr.city.trim() || !bizAddr.street.trim()) {
      setManualAddressError('İl ve açık adres zorunludur.');
      return;
    }
    setManualAddressError('');
    setGeocoding(true);
    let coordinates = { latitude: bizAddr.latitude, longitude: bizAddr.longitude };
    try {
      const query = [bizAddr.street, bizAddr.district, bizAddr.city, bizAddr.postalCode, 'Türkiye'].filter(Boolean).join(', ');
      // Geocode yalnızca haritanın başlangıç merkezini belirler; sonucu
      // beklemek zorunda değiliz. API'ye ulaşılamadığında istek takılıp
      // harita hiç açılmıyordu, o yüzden kısa bir süre sınırı koyuyoruz.
      const res: any = await Promise.race([
        api.get(`/api/places/geocode?address=${encodeURIComponent(query)}`),
        new Promise((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      const found = res?.data?.data;
      if (found?.latitude && found?.longitude) coordinates = found;
    } catch { /* Geocode tutmazsa konum haritadan seçtirilir. */ }
    setBizAddr((a) => ({ ...a, ...coordinates }));
    setBizPlaceId('');
    setGoogleFilled(false);
    setGeocoding(false);
    closeManualAddress();

    // Adres araması her zaman doğru koordinat vermiyor. Elle adres girildiğinde
    // konumu her hâlükârda haritadan onaylatıyoruz; aksi halde koordinat boş
    // veya yanlış kalıyor ve işletme haritada görünmüyordu.
    //
    // iOS'ta kapanmakta olan modalın üstüne yeni modal sunulursa yenisi hiç
    // görünmüyor; manuel adres modalının dismiss animasyonunu bekliyoruz.
    setTimeout(() => setShowLocationPicker(true), 400);
  };

  // ── Adim dogrulamalari ──
  /** 1. adim: hesap alanlari + yasal onay. */
  const validateAccount = () => {
    const e: Record<string, string> = {};
    if (!ownerFirst.trim()) e.ownerFirst = 'Ad gerekli';
    if (!ownerLast.trim()) e.ownerLast = 'Soyad gerekli';
    if (!ownerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) e.ownerEmail = 'Geçerli e-posta girin';
    if (ownerPhone.replace(/\D/g, '').length < 10) e.ownerPhone = 'Geçerli cep telefonu girin (10 hane)';
    if (ownerPass.length < 8) e.ownerPass = 'En az 8 karakter';
    else if (!/[A-Z]/.test(ownerPass)) e.ownerPass = 'Büyük harf içermeli';
    else if (!/[a-z]/.test(ownerPass)) e.ownerPass = 'Küçük harf içermeli';
    else if (!/[0-9]/.test(ownerPass)) e.ownerPass = 'Rakam içermeli';
    if (ownerPass !== ownerPassConfirm) e.ownerPassConfirm = 'Şifreler eşleşmiyor';
    if (!termsAccepted) e.terms = 'İşletme Üyelik Sözleşmesi kabul edilmelidir.';
    setErrs(e);
    return Object.keys(e).length === 0;
  };

  /** 2. adim: isletme adi ve adres (koordinat sart, yoksa haritada gorunmez). */
  const validateNameAddress = () => {
    const e: Record<string, string> = {};
    if (!bizName.trim()) e.name = 'İşletme adı gerekli';
    if (!bizAddr.city.trim()) e.address = 'İl gerekli';
    if (!bizAddr.street.trim()) e.address = 'Açık adres gerekli';
    if (bizAddr.latitude == null || bizAddr.longitude == null) e.address = 'Konumu haritadan seçin';
    setErrs(e);
    return Object.keys(e).length === 0;
  };

  /** 4. adim: iletisim. */
  const validateContact = () => {
    const e: Record<string, string> = {};
    const ph = bizPhone.replace(/\D/g, '');
    if (!ph || ph.length < 10) e.phone = 'Geçerli telefon girin (10 hane)';
    if (bizEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bizEmail.trim())) e.bizEmail = 'Geçerli e-posta girin';
    setErrs(e);
    return Object.keys(e).length === 0;
  };

  // ── Validate ──
  const validate = () => {
    const e: Record<string, string> = {};

    // Owner (sadece login değilse)
    if (!isLoggedIn) {
      if (!ownerFirst.trim()) e.ownerFirst = 'Ad gerekli';
      if (!ownerLast.trim()) e.ownerLast = 'Soyad gerekli';
      if (!ownerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) e.ownerEmail = 'Geçerli e-posta girin';
      const ownerPhoneDigits = ownerPhone.replace(/\D/g, '');
      if (ownerPhoneDigits.length < 10) e.ownerPhone = 'Geçerli cep telefonu girin (10 hane)';
      if (ownerPass.length < 8) e.ownerPass = 'En az 8 karakter';
      else if (!/[A-Z]/.test(ownerPass)) e.ownerPass = 'Büyük harf içermeli';
      else if (!/[a-z]/.test(ownerPass)) e.ownerPass = 'Küçük harf içermeli';
      else if (!/[0-9]/.test(ownerPass)) e.ownerPass = 'Rakam içermeli';
      if (ownerPass !== ownerPassConfirm) e.ownerPassConfirm = 'Şifreler eşleşmiyor';
    }

    // Business
    if (!bizName.trim()) e.name = 'İşletme adı gerekli';
    if (!bizAddr.city.trim()) e.address = 'İl gerekli';
    if (!bizAddr.street.trim()) e.address = 'Açık adres gerekli';
    // Koordinat olmadan işletme haritada ve yakındakiler aramasında çıkmıyor.
    if (bizAddr.latitude == null || bizAddr.longitude == null) {
      e.address = 'Konumu haritadan seçin';
    }
    if (!bizCatId) e.cat = 'Kategori seçin';
    const ph = bizPhone.replace(/\D/g, '');
    if (!ph || ph.length < 10) e.phone = 'Geçerli telefon girin (10 hane)';
    // Sozlesme kutusu 1. adimda; giris yapmis kullanici o adimi hic gormez.
    // Onun icin isletme sozlesmesi asagida, iletisim adiminda ayrica onaylatilir.
    if (!termsAccepted) e.terms = 'İşletme Üyelik Sözleşmesi kabul edilmelidir.';

    setErrs(e);
    return Object.keys(e).length === 0;
  };

  /** 1. adim: hesap alanlarini dogrular; kayit son adimda yapilir. */
  const submitAccount = () => {
    Keyboard.dismiss();
    if (!validateAccount()) return;
    setApiError('');
    setStep(2);
  };

  /**
   * Son adim: hesabi olusturur ve dogrulama koduna gecer.
   *
   * Kayit ve dogrulama bilerek en sona birakildi. Basta yapildiginda kurulum
   * yarida kalirsa ortada dogrulanmamis bir hesap kaliyordu; ayrica telefon
   * veya e-posta cakismasi, kullanici hicbir isletme bilgisi girmeden hata
   * olarak donuyordu.
   */
  const startVerification = async () => {
    Keyboard.dismiss();
    if (!validateContact()) return;
    setApiError('');
    setSubmitting(true);
    const normalizedPhone = `+90${ownerPhone.replace(/\D/g, '').slice(-10)}`;
    try {
      await authService.register({
        firstName: ownerFirst.trim(),
        lastName: ownerLast.trim(),
        email: ownerEmail.trim(),
        password: ownerPass,
        phone: normalizedPhone,
        role: 'BUSINESS_OWNER',
        termsAccepted: true,
        termsVersion: '2026-08-14', // API BUSINESS_MEMBERSHIP surumu ile ayni olmali
      });
      setResendCountdown(60);
      setStep(5);
    } catch (err) {
      const { status } = getApiError(err);
      if (status === 409) {
        try {
          await authService.login({ email: ownerEmail.trim(), password: ownerPass });
          setApiError('Bu hesap zaten doğrulanmış. Giriş yaparak devam et.');
        } catch (loginError) {
          const failure = getApiError(loginError);
          if (failure.status === 403 && failure.message.toLocaleLowerCase('tr').includes('doğrulanmamış')) {
            await authService.resendVerification(ownerEmail.trim());
            setResendCountdown(60);
            setStep(5);
            return;
          }
          // Hesap var ama sifre tutmuyor: dogrulanmis mi bilemiyoruz. Kodu yine de
          // gonderip dogrulama adimina geciyoruz — kod yalnizca e-postanin/telefonun
          // sahibine ulasir ve dogrulama oturumu kendisi acar, sifreye gerek kalmaz.
          try {
            await authService.resendVerification(ownerEmail.trim());
            setApiError('Bu e-posta zaten kayıtlı. Sahibiysen gönderdiğimiz kodla devam edebilirsin.');
            setResendCountdown(60);
            setStep(5);
          } catch {
            setApiError('Bu e-posta veya telefon başka bir hesapta kayıtlı. Mevcut hesabınla giriş yap.');
          }
        }
      } else {
        setApiError(getApiError(err).message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  /** 5. adim: dogrulama. Basarili olunca oturum acilir ve isletme kaydedilir. */
  const submitOtp = async () => {
    Keyboard.dismiss();
    if (otp.trim().length < 4) return;
    setApiError('');
    setSubmitting(true);
    try {
      // Dogrulama token dondurur; sonraki adimlarda bu oturum kullanilir.
      // `verifyEmail` token'lari yalnizca DONDURUR, saklamaz. Store'a yazilmazsa
      // istek araci Authorization basligini ekleyemiyor ve hemen ardindan gelen
      // isletme olusturma istegi "yetkilendirme token'i gerekli" ile donuyordu.
      const auth = await authService.verifyEmail(otp.trim(), ownerEmail.trim());
      await login({
        user: auth.user,
        accessToken: auth.accessToken,
        refreshToken: auth.refreshToken,
      });
      await handleSubmit();
    } catch (err) {
      setApiError(getApiError(err).message || 'Doğrulama başarısız. Kodu kontrol et.');
    } finally {
      setSubmitting(false);
    }
  };

  const resendCode = async () => {
    if (resendCountdown > 0) return;
    setResendMessage('');
    try {
      await authService.resendVerification(ownerEmail.trim());
      setResendMessage('Yeni doğrulama kodu gönderildi.');
      setResendCountdown(60);
    } catch (err) {
      setResendMessage(getApiError(err).message || 'Kod gönderilemedi.');
    }
  };

  // ── Submit ──
  const handleSubmit = async () => {
    Keyboard.dismiss();
    if (!validate()) return;
    setApiError('');
    setSubmitting(true);

    const bizPayload = {
      name: bizName.trim(),
      categoryId: bizCatId,
      phone: bizPhone.replace(/\s/g, ''),
      email: bizEmail.trim() || undefined,
      website: bizWebsite.trim() || undefined,
      description: bizDesc.trim() || undefined,
      googlePlaceId: bizPlaceId || undefined,
      address: bizAddr,
    };

    try {
      // Bu noktada oturum daima aciktir: dogrulama adimi tamamlanmadan buraya
      // gelinmiyor. Onceden `isLoggedIn` kontrolu vardi ama dogrulamanin actigi
      // oturum React durumuna henuz yansimamis olabiliyordu; bayrak eski degerde
      // kalinca kayit ISTEGI TEKRAR gonderiliyor ve "e-posta zaten kayitli"
      // hatasi aliniyordu.
      await api.post('/api/businesses', bizPayload);
      // Musteri hesabinin uzerine acildiysa rol backend'de BUSINESS_OWNER'a
      // yukseliyor; eski rolle panele girilirse yetki kontrolleri geri atar.
      try {
        const me = await authService.getMe();
        await updateUser(me);
      } catch {
        /* tazeleme basarisizsa panel kendi sorgusuyla toparlar */
      }
      Toast.show({
        type: 'success',
        text1: 'İşletmen oluşturuldu!',
        text2: 'İşletme panelin kullanıma hazır',
      });
      router.replace('/business-panel');
    } catch (err) {
      const { message } = getApiError(err);
      // Bu asamada yalnizca isletme olusturma istegi yapiliyor; hesap zaten
      // acilmis ve dogrulanmis oluyor, dolayisiyla kayit kurtarma yollari
      // burada gecerli degil.
      setApiError(message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Adim gezinmesi ──────────────────────────────────────────────────────────
  /** Bir onceki gorunur adima doner; ilk adimdaysa ekrandan cikar. */
  const goPrev = () => {
    Keyboard.dismiss();
    if (isFirstStep) { goBackSafely(); return; }
    setErrs({});
    setStep(visibleSteps[stepIndex - 1]);
  };

  /**
   * Devam dugmesi bu adimin zorunlu alanlari dolana kadar sonuk gorunur ama
   * dokunulabilir kalir: dokununca dogrulama calisir ve eksik alan isaretlenir.
   * (Gercekten pasif bir dugme neyin eksik oldugunu soyleyemezdi.)
   */
  const stepReady = (() => {
    switch (step) {
      case 1:
        return Boolean(
          ownerFirst.trim() && ownerLast.trim() && ownerEmail.trim()
          && ownerPhone.replace(/\D/g, '').length >= 10
          && ownerPass && ownerPassConfirm && termsAccepted,
        );
      case 2:
        return Boolean(
          bizName.trim() && bizAddr.city.trim() && bizAddr.street.trim()
          && bizAddr.latitude != null && bizAddr.longitude != null,
        );
      case 3:
        return Boolean(bizCatId);
      case 4:
        return bizPhone.replace(/\D/g, '').length >= 10;
      case 5:
        return otp.length === 6;
    }
  })();

  const goNext = () => {
    switch (step) {
      case 1:
        submitAccount();
        return;
      case 2:
        Keyboard.dismiss();
        if (validateNameAddress()) setStep(3);
        return;
      case 3:
        if (!bizCatId) { setErrs({ cat: 'Devam etmek için bir kategori seç.' }); return; }
        setErrs({});
        setStep(4);
        return;
      case 4:
        // Giris yapmis kullanicinin olusturulacak hesabi ve dogrulanacak kodu
        // yok; iletisim adimi son adimdir, isletme dogrudan olusturulur.
        if (isLoggedIn) {
          Keyboard.dismiss();
          if (!validateContact()) return;
          void handleSubmit();
          return;
        }
        void startVerification();
        return;
      case 5:
        // API 6 haneli kod bekliyor; eksik kodla istek atmak yerine ne eksik soyluyoruz.
        if (otp.length < 6) { setErrs({ otp: '6 haneli kodu eksiksiz gir.' }); return; }
        setErrs({});
        void submitOtp();
        return;
    }
  };

  // KVKK + sozlesme onayi. Iki yerde gerekli: 1. adimda herkes icin; giris
  // yapmis kullanici 1. adimi hic gormedigi icin ayni blok 4. adimda (onun
  // son adimi) da cizilir. Aksi halde termsAccepted hep false kalir ve
  // validate() sessizce takilirdi.
  const legalBlock = (
    <View style={s.legalBlock}>
      <Text style={s.legalText}>
        Kişisel veri işlemleri için{' '}
        <Text
          style={s.legalLink}
          onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/privacy')}
        >
          KVKK Aydınlatma Metni
        </Text>
        &apos;ni inceleyebilirsin.
      </Text>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: termsAccepted }}
        style={s.termsRow}
        onPress={() => {
          setTermsAccepted((value) => !value);
          setErrs((current) => ({ ...current, terms: '' }));
        }}
      >
        <Feather
          name={termsAccepted ? 'check-square' : 'square'}
          size={22}
          color={termsAccepted ? colors.primary : colors.textTertiary}
        />
        <Text style={s.legalText}>
          <Text
            style={s.legalLink}
            onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/terms')}
          >
            İşletme Üyelik Sözleşmesi
          </Text>
          &apos;ni okudum ve kabul ediyorum.
        </Text>
      </Pressable>
      {errs.terms ? <Text style={s.errText}>{errs.terms}</Text> : null}
    </View>
  );

  const nextLabel = isLastStep ? 'Kaydı Tamamla' : 'Devam';
  const meta = STEP_META[step];
  const stepDesc = step === 5 && ownerPhone.trim()
    ? `${formatOwnerPhone(ownerPhone)} numarasına gönderdiğimiz 6 haneli kodu gir.`
    : meta.desc;
  const catCardWidth = Math.floor((windowWidth - spacing[4] * 2 - spacing[3]) / 2);
  const addressVisible = Boolean(bizAddr.street || bizAddr.city);

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      {/* ── Ust cubuk + ilerleme ── */}
      <View style={s.topBar}>
        <TouchableOpacity
          onPress={goPrev}
          style={s.topBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={isFirstStep ? 'Geri dön' : 'Önceki adım'}
        >
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.topTitle}>İşletme Kaydı</Text>
        <View style={s.trialPill}>
          <Text style={s.trialPillText}>1 AY ÜCRETSİZ</Text>
        </View>
      </View>
      <View
        style={s.progressRow}
        accessibilityRole="progressbar"
        accessibilityLabel={`Adım ${stepIndex + 1} / ${visibleSteps.length}`}
      >
        {visibleSteps.map((n) => (
          <View key={n} style={[s.progressSeg, n <= step ? s.progressSegOn : null]} />
        ))}
      </View>

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          <Animated.View key={step} entering={FadeIn.duration(180)}>
            {/* ── Adim basligi ── */}
            <View style={s.stepHeader}>
              <Text style={s.stepEyebrow}>ADIM {stepIndex + 1} / {visibleSteps.length}</Text>
              <Text style={s.stepTitle}>{meta.title}</Text>
              <Text style={s.stepDesc}>{stepDesc}</Text>
            </View>

            {apiError ? (
              <View style={s.errorBox}>
                <Feather name="alert-circle" size={16} color={colors.error} />
                <Text style={s.apiError}>{apiError}</Text>
              </View>
            ) : null}

            {/* ══════════════════════════════════════════════════════════
                1. HESAP (sadece giris yapmamissa)
            ══════════════════════════════════════════════════════════ */}
            {step === 1 && (
              <View style={s.stepBody}>
                {!isLoggedIn && (
                  <>
                    <View style={s.row2}>
                      <View style={s.col}>
                        <Input
                          label="Ad"
                          placeholder="Adın"
                          value={ownerFirst}
                          onChangeText={setOwnerFirst}
                          error={errs.ownerFirst}
                          autoCapitalize="words"
                          textContentType="givenName"
                        />
                      </View>
                      <View style={s.col}>
                        <Input
                          label="Soyad"
                          placeholder="Soyadın"
                          value={ownerLast}
                          onChangeText={setOwnerLast}
                          error={errs.ownerLast}
                          autoCapitalize="words"
                          textContentType="familyName"
                        />
                      </View>
                    </View>

                    <Input
                      label="E-posta"
                      placeholder="ornek@email.com"
                      value={ownerEmail}
                      onChangeText={setOwnerEmail}
                      error={errs.ownerEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      textContentType="emailAddress"
                      leftIcon={<Feather name="mail" size={18} color={colors.textTertiary} />}
                    />

                    <View style={s.field}>
                      <Input
                        label="Cep Telefonu"
                        placeholder="5XX XXX XX XX"
                        value={ownerPhone}
                        onChangeText={setOwnerPhone}
                        error={errs.ownerPhone}
                        keyboardType="phone-pad"
                        textContentType="telephoneNumber"
                        leftIcon={<Text style={s.prefix}>+90</Text>}
                      />
                      <Text style={s.helper}>Doğrulama kodunu bu numaraya WhatsApp ile göndereceğiz.</Text>
                    </View>

                    <View style={s.field}>
                      <Input
                        label="Şifre"
                        placeholder="••••••••"
                        value={ownerPass}
                        onChangeText={setOwnerPass}
                        error={errs.ownerPass}
                        secureTextEntry
                        leftIcon={<Feather name="lock" size={18} color={colors.textTertiary} />}
                      />
                      <PasswordStrength password={ownerPass} />
                    </View>

                    <Input
                      label="Şifre Tekrar"
                      placeholder="••••••••"
                      value={ownerPassConfirm}
                      onChangeText={setOwnerPassConfirm}
                      error={errs.ownerPassConfirm}
                      secureTextEntry
                      leftIcon={<Feather name="lock" size={18} color={colors.textTertiary} />}
                    />
                  </>
                )}

                {legalBlock}

                {!isLoggedIn && (
                  <Pressable onPress={() => router.push('/(auth)/login' as any)} style={s.loginRow}>
                    <Text style={s.loginText}>
                      Zaten hesabın var mı?{' '}
                      <Text style={s.legalLink}>Giriş Yap</Text>
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                2. ISLETME ADI + ADRES (Google'dan dolar veya elle)
            ══════════════════════════════════════════════════════════ */}
            {step === 2 && (
              <View style={s.stepBody}>
                <View style={s.field}>
                  <Input
                    label="İşletme Adı"
                    placeholder="İşletmenin adını yaz"
                    value={bizName}
                    onChangeText={handleNameChange}
                    error={errs.name}
                    autoCorrect={false}
                    returnKeyType="search"
                    leftIcon={<Feather name="search" size={18} color={colors.textTertiary} />}
                    rightIcon={
                      loadingSearch || loadingDetails ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : bizName.length > 0 ? (
                        <TouchableOpacity onPress={clearBizName} hitSlop={10} accessibilityLabel="Temizle">
                          <Feather name="x-circle" size={18} color={colors.textTertiary} />
                        </TouchableOpacity>
                      ) : null
                    }
                  />
                  {!googleFilled && !showPredictions && bizName.length === 0 ? (
                    <Text style={s.helper}>
                      Yazmaya başla, Google&apos;dan seçince adres ve telefon kendiliğinden dolsun.
                    </Text>
                  ) : null}

                  {/* Google onerileri */}
                  {showPredictions && predictions.length > 0 && (
                    <View style={s.dropdown}>
                      {predictions.slice(0, 5).map((p, i) => (
                        <TouchableOpacity
                          key={p.place_id}
                          style={[s.predRow, i < predictions.slice(0, 5).length - 1 && s.predBorder]}
                          onPress={() => void handleSelectPlace(p)}
                          activeOpacity={0.7}
                        >
                          <View style={s.predIcon}>
                            <Feather name="map-pin" size={14} color={colors.primary} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.predMain} numberOfLines={1}>{p.structured_formatting.main_text}</Text>
                            <Text style={s.predSub} numberOfLines={1}>{p.structured_formatting.secondary_text}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity style={s.predSkip} onPress={() => { setShowPredictions(false); Keyboard.dismiss(); }}>
                        <Feather name="edit-2" size={13} color={colors.textSecondary} />
                        <Text style={s.predSkipText}>Listede yok, elle devam et</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                <TouchableOpacity
                  style={s.linkRow}
                  onPress={() => { Keyboard.dismiss(); setShowPredictions(false); setShowManualAddress(true); }}
                >
                  <Feather name="edit-2" size={15} color={colors.primary} />
                  <Text style={s.linkText}>
                    {googleFilled && (!bizAddr.latitude || !bizAddr.longitude)
                      ? 'Konum tam çekilemedi — adresi veya pini düzelt'
                      : 'İşletmeni bulamadın mı? Adresi elle gir'}
                  </Text>
                </TouchableOpacity>
                {/* Adres karti henuz yokken adres hatasi burada gorunur. */}
                {!addressVisible && errs.address ? <Text style={s.errText}>{errs.address}</Text> : null}

                {/* Google ozeti */}
                {googleFilled && (
                  <View style={s.googleCard}>
                    <View style={s.googleHead}>
                      <Feather name="check-circle" size={16} color={colors.primaryContainer} />
                      <Text style={s.googleTitle}>Google&apos;dan bilgiler alındı</Text>
                    </View>
                    {bizPhone ? (
                      <View style={s.googleRow}>
                        <Feather name="phone" size={14} color={colors.textSecondary} />
                        <Text style={s.googleText}>+90 {bizPhone.replace(/^\+?90/, '').trim()}</Text>
                      </View>
                    ) : null}
                    {bizWebsite ? (
                      <View style={s.googleRow}>
                        <Feather name="globe" size={14} color={colors.textSecondary} />
                        <Text style={s.googleText} numberOfLines={1}>{bizWebsite}</Text>
                      </View>
                    ) : null}
                    {(bizAddr.street || bizAddr.city) ? (
                      <View style={s.googleRow}>
                        <Feather name="map-pin" size={14} color={colors.textSecondary} />
                        <Text style={s.googleText} numberOfLines={2}>
                          {[bizAddr.street, bizAddr.district, bizAddr.city].filter(Boolean).join(', ')}
                        </Text>
                      </View>
                    ) : null}
                    <Text style={s.googleHint}>
                      Adresi aşağıdan, telefon ve web sitesini iletişim adımında düzenleyebilirsin.
                    </Text>
                  </View>
                )}

                {/* Adres karti */}
                {addressVisible ? (
                  <View style={s.addrCard}>
                    <View style={s.addrHead}>
                      <Feather name="map-pin" size={16} color={colors.primary} />
                      <Text style={s.addrTitle}>Adres</Text>
                    </View>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>Sokak</Text>
                      <TextInput style={s.addrInput} value={bizAddr.street} onChangeText={v => setBizAddr(a => ({ ...a, street: v }))} placeholder="Sokak / Cadde" placeholderTextColor={colors.textTertiary} />
                    </View>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>İlçe</Text>
                      <TextInput style={s.addrInput} value={bizAddr.district} onChangeText={v => setBizAddr(a => ({ ...a, district: v }))} placeholder="İlçe" placeholderTextColor={colors.textTertiary} />
                    </View>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>Şehir</Text>
                      <TextInput style={s.addrInput} value={bizAddr.city} onChangeText={v => setBizAddr(a => ({ ...a, city: v }))} placeholder="Şehir" placeholderTextColor={colors.textTertiary} />
                    </View>
                    {bizAddr.latitude != null && bizAddr.longitude != null ? (
                      <View style={s.addrFoot}>
                        <Feather name="crosshair" size={14} color={colors.success} />
                        <Text style={s.addrCoord}>Konum haritada işaretli</Text>
                        <TouchableOpacity onPress={() => setShowLocationPicker(true)} hitSlop={10} style={s.addrLinkHit}>
                          <Text style={s.addrLink}>Haritada düzenle</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <Button
                        title="Konumu haritadan seç"
                        variant="outline"
                        size="sm"
                        onPress={() => setShowLocationPicker(true)}
                        leftIcon={<Feather name="map-pin" size={15} color={colors.primary} />}
                        style={s.addrMapBtn}
                      />
                    )}
                    {errs.address ? <Text style={s.errText}>{errs.address}</Text> : null}
                  </View>
                ) : null}
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                3. KATEGORI
            ══════════════════════════════════════════════════════════ */}
            {step === 3 && (
              <View style={s.stepBody}>
                {errs.cat ? (
                  <View style={s.inlineWarn}>
                    <Feather name="alert-circle" size={15} color={colors.error} />
                    <Text style={s.errText}>{errs.cat}</Text>
                  </View>
                ) : null}
                {categories.length === 0 ? (
                  <View style={s.catLoading}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={s.helper}>Kategoriler yükleniyor…</Text>
                  </View>
                ) : (
                  <View style={s.catGrid}>
                    {categories.map((cat) => (
                      <CategoryCard
                        key={cat.id}
                        category={cat}
                        width={catCardWidth}
                        active={bizCatId === cat.id}
                        onPress={() => {
                          setBizCatId(cat.id);
                          setErrs((current) => ({ ...current, cat: '' }));
                        }}
                      />
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                4. ILETISIM
            ══════════════════════════════════════════════════════════ */}
            {step === 4 && (
              <View style={s.stepBody}>
                <Input
                  label="İşletme Telefonu"
                  placeholder="5XX XXX XX XX"
                  value={bizPhone}
                  onChangeText={setBizPhone}
                  error={errs.phone}
                  keyboardType="phone-pad"
                  leftIcon={<Text style={s.prefix}>+90</Text>}
                />
                <Input
                  label="E-posta (opsiyonel)"
                  placeholder="info@isletmen.com"
                  value={bizEmail}
                  onChangeText={setBizEmail}
                  error={errs.bizEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  leftIcon={<Feather name="mail" size={18} color={colors.textTertiary} />}
                />
                <Input
                  label="Web Sitesi (opsiyonel)"
                  placeholder="https://"
                  value={bizWebsite}
                  onChangeText={setBizWebsite}
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                  leftIcon={<Feather name="globe" size={18} color={colors.textTertiary} />}
                />
                <Input
                  label="İşletme Açıklaması (opsiyonel)"
                  placeholder="Müşterilerine işletmeni kısaca tanıt…"
                  value={bizDesc}
                  onChangeText={setBizDesc}
                  multiline
                  numberOfLines={4}
                  style={s.multiline}
                />
                {isLoggedIn && legalBlock}
              </View>
            )}

            {/* ══════════════════════════════════════════════════════════
                5. DOGRULAMA
            ══════════════════════════════════════════════════════════ */}
            {step === 5 && (
              <View style={s.otpBody}>
                <OtpInput
                  value={otp}
                  onChange={(value) => {
                    setOtp(value);
                    if (errs.otp) setErrs((current) => ({ ...current, otp: '' }));
                  }}
                  error={errs.otp}
                />
                <View style={s.resendRow}>
                  <Text style={s.resendText}>Kod gelmedi mi?</Text>
                  <Pressable
                    onPress={() => void resendCode()}
                    disabled={resendCountdown > 0}
                    hitSlop={8}
                    style={s.resendHit}
                    accessibilityRole="button"
                  >
                    <Text style={[s.resendLink, resendCountdown > 0 ? s.resendLinkOff : null]}>
                      {resendCountdown > 0 ? `Tekrar gönder (${resendCountdown}s)` : 'Kodu tekrar gönder'}
                    </Text>
                  </Pressable>
                </View>
                {resendMessage ? <Text style={s.resendMsg}>{resendMessage}</Text> : null}
              </View>
            )}
          </Animated.View>
        </ScrollView>

        {/* ── Sabit alt serit: Geri + Devam / Kaydi Tamamla ── */}
        <View style={s.footerBar}>
          {!isFirstStep ? (
            <Button
              title="Geri"
              variant="outline"
              onPress={goPrev}
              disabled={submitting}
              leftIcon={<Feather name="chevron-left" size={18} color={submitting ? colors.textTertiary : colors.primary} />}
            />
          ) : null}
          <Button
            title={nextLabel}
            onPress={goNext}
            loading={submitting}
            style={[s.footerNext, !stepReady && !submitting ? s.footerMuted : null]}
            rightIcon={isLastStep ? undefined : <Feather name="arrow-right" size={18} color={colors.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>

      {/* ── Adresi elle gir ── */}
      <Modal visible={showManualAddress} animationType="slide" transparent onRequestClose={closeManualAddress}>
        <KeyboardAvoidingView
          style={mm.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <Pressable style={mm.overlay} onPress={Keyboard.dismiss}>
            <Pressable style={mm.sheet} onPress={(event) => event.stopPropagation()}>
              <View style={mm.header}>
                <Text style={mm.title}>Adresi elle gir</Text>
                <Pressable onPress={closeManualAddress} hitSlop={10} accessibilityLabel="Adres girişini kapat">
                  <Feather name="x" size={20} color={colors.textSecondary} />
                </Pressable>
              </View>
              <ScrollView
                style={mm.formScroll}
                contentContainerStyle={mm.formContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                showsVerticalScrollIndicator={false}
              >
                <Input label="İl" placeholder="Örn. İstanbul" value={bizAddr.city} onChangeText={city => setBizAddr(a => ({ ...a, city }))} onBlur={Keyboard.dismiss} />
                <Input label="İlçe" placeholder="Örn. Kadıköy" value={bizAddr.district} onChangeText={district => setBizAddr(a => ({ ...a, district }))} onBlur={Keyboard.dismiss} />
                <Input label="Mahalle / Sokak / Açık adres" placeholder="Mahalle, cadde, sokak, bina no" multiline style={mm.addressInput} value={bizAddr.street} onChangeText={street => setBizAddr(a => ({ ...a, street }))} onBlur={Keyboard.dismiss} />
                <Input label="Posta kodu (opsiyonel)" placeholder="34000" keyboardType="number-pad" value={bizAddr.postalCode} onChangeText={postalCode => setBizAddr(a => ({ ...a, postalCode }))} onBlur={Keyboard.dismiss} />
                <Text style={s.helper}>
                  Adresi kaydettikten sonra işletmenin tam konumunu haritadan
                  işaretleyeceksin. Harita yalnızca konum içindir, adresi değiştirmez.
                </Text>
                {manualAddressError ? <Text style={s.errText}>{manualAddressError}</Text> : null}
              </ScrollView>
              <View style={mm.footer}>
                <Button
                  title={geocoding ? 'Konum aranıyor…' : 'Devam et ve konumu seç'}
                  onPress={() => void saveManualAddress()}
                  loading={geocoding}
                  disabled={geocoding}
                  fullWidth
                />
                {/*
                  Adres araması takılırsa veya kullanıcı doğrudan haritaya gitmek
                  isterse ikinci bir giriş. Modal kapanmadan harita açılırsa iOS
                  yeni modalı hiç göstermiyor, o yüzden dismiss'i bekliyoruz.
                */}
                <TouchableOpacity
                  style={mm.mapRow}
                  onPress={() => {
                    closeManualAddress();
                    setTimeout(() => setShowLocationPicker(true), 400);
                  }}
                >
                  <Feather name="map-pin" size={16} color={colors.primary} />
                  <Text style={mm.mapText}>Konumu haritadan seç</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      <LocationPickerModal
        visible={showLocationPicker}
        initial={{ latitude: bizAddr.latitude, longitude: bizAddr.longitude }}
        addressLabel={[bizAddr.street, bizAddr.district, bizAddr.city].filter(Boolean).join(', ')}
        onCancel={() => setShowLocationPicker(false)}
        onConfirm={(coords) => {
          setBizAddr((a) => ({ ...a, ...coords }));
          setShowLocationPicker(false);
          setErrs((current) => ({ ...current, address: '' }));
        }}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },

  // Ust cubuk + ilerleme
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingLeft: spacing[2], paddingRight: spacing[4], paddingVertical: spacing[1],
  },
  topBack: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  topTitle: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  trialPill: {
    paddingHorizontal: spacing[3], paddingVertical: spacing[1],
    borderRadius: radius.full, backgroundColor: colors.primaryLight,
  },
  trialPillText: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primaryContainer, letterSpacing: 0.4 },
  progressRow: {
    flexDirection: 'row', gap: spacing[1],
    paddingHorizontal: spacing[4], paddingTop: spacing[1], paddingBottom: spacing[2],
  },
  progressSeg: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: colors.border },
  progressSegOn: { backgroundColor: colors.primary },

  // Sayfa
  scroll: { flexGrow: 1, paddingHorizontal: spacing[4], paddingTop: spacing[4], paddingBottom: spacing[6] },
  stepHeader: { marginBottom: spacing[5], gap: spacing[1] },
  stepEyebrow: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary, letterSpacing: 0.8 },
  stepTitle: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  stepDesc: { fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary },
  stepBody: { gap: spacing[4] },
  field: { gap: spacing[2] },
  row2: { flexDirection: 'row', gap: spacing[3] },
  col: { flex: 1 },
  prefix: { fontSize: fontSize.md, color: colors.textSecondary, fontWeight: fontWeight.medium },
  helper: { fontSize: fontSize.xs, lineHeight: 16, color: colors.textTertiary },
  errText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.medium },
  multiline: { minHeight: 104, textAlignVertical: 'top', paddingTop: spacing[3] },
  inlineWarn: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },

  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.errorContainer, padding: spacing[3],
    borderRadius: radius.md, marginBottom: spacing[4],
  },
  apiError: { flex: 1, color: colors.error, fontSize: fontSize.sm, lineHeight: 18 },

  // Yasal + giris baglantisi
  legalBlock: { gap: spacing[3], marginTop: spacing[1] },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
  legalText: { flex: 1, fontSize: fontSize.xs, lineHeight: 18, color: colors.textSecondary },
  legalLink: { color: colors.primary, fontWeight: fontWeight.semibold },
  loginRow: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  loginText: { fontSize: fontSize.sm, color: colors.textSecondary },

  // Baglanti satiri (adresi elle gir)
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 44 },
  linkText: { flex: 1, fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },

  // Google onerileri
  dropdown: {
    borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: colors.black, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 10 },
      android: { elevation: 4 },
    }),
  },
  predRow: { flexDirection: 'row', alignItems: 'center', padding: spacing[3], gap: spacing[3], minHeight: 52 },
  predBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  predIcon: {
    width: 30, height: 30, borderRadius: radius.md,
    backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center',
  },
  predMain: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  predSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  predSkip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    padding: spacing[3], minHeight: 44,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface,
  },
  predSkipText: { fontSize: fontSize.xs, color: colors.textSecondary },

  // Google ozeti
  googleCard: {
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLight,
    backgroundColor: colors.accentLight, padding: spacing[4], gap: spacing[2],
  },
  googleHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginBottom: spacing[1] },
  googleTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primaryContainer },
  googleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  googleText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  googleHint: { fontSize: fontSize.xs, lineHeight: 16, color: colors.textSecondary, marginTop: spacing[1] },

  // Adres karti
  addrCard: {
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, padding: spacing[4], gap: spacing[3],
  },
  addrHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  addrTitle: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  addrLabel: { width: 48, fontSize: fontSize.xs, color: colors.textTertiary },
  addrInput: {
    flex: 1, fontSize: fontSize.sm, color: colors.textPrimary,
    paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  addrFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  addrCoord: { flex: 1, fontSize: fontSize.xs, color: colors.textSecondary },
  addrLinkHit: { minHeight: 32, justifyContent: 'center' },
  addrLink: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },
  addrMapBtn: { alignSelf: 'flex-start', marginTop: spacing[1] },

  // Kategori izgarasi
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  catCard: {
    borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border,
    backgroundColor: colors.white, overflow: 'hidden',
  },
  catCardActive: { borderColor: colors.primary },
  catCardPressed: { opacity: 0.85 },
  catImageWrap: {
    width: '100%', aspectRatio: 4 / 3,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center', justifyContent: 'center',
  },
  catImage: { ...StyleSheet.absoluteFillObject },
  catCheck: {
    position: 'absolute', top: spacing[2], right: spacing[2],
    width: 26, height: 26, borderRadius: radius.full,
    backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  catLabel: {
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
    fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary,
  },
  catLabelActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  catLoading: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[10] },

  // Dogrulama
  otpBody: { gap: spacing[4], paddingTop: spacing[2] },
  resendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2] },
  resendHit: { minHeight: 44, justifyContent: 'center' },
  resendText: { fontSize: fontSize.sm, color: colors.textSecondary },
  resendLink: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },
  resendLinkOff: { color: colors.textTertiary },
  resendMsg: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },

  // Sabit alt serit
  footerBar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingHorizontal: spacing[4], paddingTop: spacing[3], paddingBottom: spacing[3],
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background,
  },
  footerNext: { flex: 1 },
  footerMuted: { backgroundColor: colors.textTertiary },
});
