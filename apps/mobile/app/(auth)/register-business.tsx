import { useState, useCallback, useRef, useEffect } from 'react';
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
  FlatList,
  Keyboard,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import Toast from 'react-native-toast-message';
import { Button } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';
import { usePendingBusiness } from '@/stores/pending-business.store';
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
interface Category { id: string; name: string; children?: { id: string; name: string }[] }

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

// ─── Category Modal ───────────────────────────────────────────────────────────
function CategoryModal({ visible, categories, selected, onSelect, onClose }: {
  visible: boolean;
  categories: { id: string; name: string }[];
  selected: string;
  onSelect: (id: string, name: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={cm.overlay}>
        <View style={cm.sheet}>
          <View style={cm.header}>
            <Text style={cm.title}>Kategori Seçin</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Feather name="x" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <FlatList
            data={categories}
            keyExtractor={i => i.id}
            contentContainerStyle={{ paddingBottom: 32 }}
            renderItem={({ item }) => (
              <TouchableOpacity style={cm.item} activeOpacity={0.7}
                onPress={() => { onSelect(item.id, item.name); onClose(); }}>
                <Text style={[cm.itemText, item.id === selected && { color: colors.primary }]}>
                  {item.name}
                </Text>
                {item.id === selected
                  ? <Feather name="check" size={16} color={colors.primary} />
                  : <Feather name="chevron-right" size={16} color={colors.textTertiary} />}
              </TouchableOpacity>
            )}
            ItemSeparatorComponent={() => <View style={cm.sep} />}
          />
        </View>
      </View>
    </Modal>
  );
}
const cm = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '72%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border + '33' },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 14 },
  itemText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary, flex: 1 },
  sep: { height: 1, backgroundColor: colors.border + '22', marginLeft: spacing[4] },
});

/** Manuel adres modalındaki "haritadan seç" bağlantısı. */
const mapBtn = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 12, marginTop: 4,
  },
  text: { fontSize: 14, color: colors.primary, fontWeight: '600' },
});

const mm = StyleSheet.create({
  flex: { flex: 1 },
  sheet: {
    width: '100%',
    maxHeight: '92%',
    flexShrink: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  formScroll: { flexShrink: 1 },
  formContent: { padding: spacing[4], gap: spacing[3] },
  addressInput: { minHeight: 88, alignItems: 'flex-start', paddingTop: 12, textAlignVertical: 'top' },
  footer: { paddingHorizontal: spacing[4], paddingBottom: spacing[4] },
});

// ─── Section header ───────────────────────────────────────────────────────────
function SectionHeader({ icon, label, num }: { icon: string; label: string; num: number }) {
  return (
    <View style={s.sectionHeader}>
      <View style={s.sectionIcon}>
        <Text style={s.sectionNum}>{num}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.sectionLabel}>{label}</Text>
      </View>
      <Feather name={icon as any} size={16} color={colors.primary} />
    </View>
  );
}

function FieldLabel({ label, optional, required }: { label: string; optional?: boolean; required?: boolean }) {
  return (
    <Text style={s.label}>
      {label}
      {required && <Text style={{ color: colors.error }}> *</Text>}
      {optional && <Text style={s.optional}> (opsiyonel)</Text>}
    </Text>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function RegisterBusinessScreen() {
  const isLoggedIn = useAuthStore(st => st.isAuthenticated);
  const updateUser = useAuthStore(st => st.updateUser);
  const { setPending } = usePendingBusiness();

  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // ── Categories ──
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  useEffect(() => {
    api.get('/api/categories').then((res: any) => {
      const cats: Category[] = res.data?.data ?? [];
      setCategories(cats.flatMap(c => [{ id: c.id, name: c.name }, ...(c.children ?? [])]));
    }).catch(() => {});
  }, []);

  // ── Owner fields (sadece login değilse) ──
  const [ownerFirst, setOwnerFirst] = useState('');
  const [ownerLast, setOwnerLast] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [ownerPassConfirm, setOwnerPassConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);

  // ── Business fields ──
  const [bizName, setBizName] = useState('');
  const [bizPlaceId, setBizPlaceId] = useState('');
  const [bizCatId, setBizCatId] = useState('');
  const [bizCatName, setBizCatName] = useState('');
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
    if (!termsAccepted) e.terms = 'İşletme Üyelik Sözleşmesi kabul edilmelidir.';

    setErrs(e);
    return Object.keys(e).length === 0;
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
      if (isLoggedIn) {
        await api.post('/api/businesses', bizPayload);
        // Müşteri hesabının üzerine açıldıysa rol backend'de BUSINESS_OWNER'a
        // yükseliyor. Store'daki eski rolle panele girilirse yetki kontrolleri
        // kullanıcıyı geri atar; önce kullanıcıyı tazeliyoruz.
        try {
          const me = await authService.getMe();
          await updateUser(me);
        } catch {
          /* tazeleme başarısızsa panel kendi sorgusuyla toparlar */
        }
        Toast.show({
          type: 'success',
          text1: 'İşletmen oluşturuldu! 🎉',
          text2: 'İşletme panelin kullanıma hazır',
        });
        router.replace('/business-panel');
      } else {
        setPending(bizPayload);
        const normalizedOwnerPhone = `+90${ownerPhone.replace(/\D/g, '').slice(-10)}`;
        await authService.register({
          firstName: ownerFirst.trim(),
          lastName: ownerLast.trim(),
          email: ownerEmail.trim(),
          password: ownerPass,
          phone: normalizedOwnerPhone,
          role: 'BUSINESS_OWNER',
          termsAccepted: true,
          termsVersion: '2026-07-10',
        });
        router.push({
          pathname: '/(auth)/verify-email',
          params: { email: ownerEmail.trim(), phone: normalizedOwnerPhone },
        });
      }
    } catch (err) {
      const { status, message } = getApiError(err);
      if (status === 409 && !isLoggedIn) {
        try {
          await authService.login({ email: ownerEmail.trim(), password: ownerPass });
          setApiError('Bu hesap zaten doğrulanmış. Giriş yaparak devam et.');
        } catch (loginError) {
          const loginFailure = getApiError(loginError);
          if (
            loginFailure.status === 403
            && loginFailure.message.toLocaleLowerCase('tr').includes('doğrulanmamış')
          ) {
            await authService.resendVerification(ownerEmail.trim());
            router.push({
              pathname: '/(auth)/verify-email',
              params: {
                email: ownerEmail.trim(),
                phone: `+90${ownerPhone.replace(/\D/g, '').slice(-10)}`,
              },
            });
            return;
          }
          setApiError('Bu e-posta veya telefon başka bir hesapta kayıtlı. Mevcut hesabınla giriş yap.');
        }
      } else {
        setApiError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          {/* ── Header ── */}
          <View style={s.header}>
            <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={12}>
              <Feather name="arrow-left" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>İşletme Kaydı</Text>
              <Text style={s.subtitle}>Apple üzerinden 1 ay ücretsiz dene</Text>
            </View>
            <View style={s.freeBadge}>
              <Text style={s.freeBadgeText}>1 AY</Text>
              <Text style={s.freeBadgeSub}>Ücretsiz</Text>
            </View>
          </View>

          {apiError ? (
            <View style={s.errorBox}>
              <Feather name="alert-circle" size={14} color={colors.error} />
              <Text style={s.apiError}>{apiError}</Text>
            </View>
          ) : null}

          {/* ══════════════════════════════════════════════════════════════
              1. İŞLETME SAHİBİ (sadece giriş yapmamışsa)
          ══════════════════════════════════════════════════════════════ */}
          {!isLoggedIn && (
            <View style={s.section}>
              <SectionHeader icon="user" label="İşletme Sahibi" num={1} />

              <View style={s.row2}>
                <View style={s.col}>
                  <View style={{ gap: 6 }}>
                    <FieldLabel label="Ad" required />
                    <View style={[s.inputRow, errs.ownerFirst ? s.fieldErr : null]}>
                      <TextInput style={s.inputText} placeholder="Adınız" placeholderTextColor={colors.textTertiary} value={ownerFirst} onChangeText={setOwnerFirst} autoCapitalize="words" />
                    </View>
                    {errs.ownerFirst && <Text style={s.errText}>{errs.ownerFirst}</Text>}
                  </View>
                </View>
                <View style={s.col}>
                  <View style={{ gap: 6 }}>
                    <FieldLabel label="Soyad" required />
                    <View style={[s.inputRow, errs.ownerLast ? s.fieldErr : null]}>
                      <TextInput style={s.inputText} placeholder="Soyadınız" placeholderTextColor={colors.textTertiary} value={ownerLast} onChangeText={setOwnerLast} autoCapitalize="words" />
                    </View>
                    {errs.ownerLast && <Text style={s.errText}>{errs.ownerLast}</Text>}
                  </View>
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <FieldLabel label="E-posta" required />
                <View style={[s.inputRow, errs.ownerEmail ? s.fieldErr : null]}>
                  <Feather name="mail" size={15} color={colors.textTertiary} />
                  <TextInput style={s.inputText} placeholder="ornek@email.com" placeholderTextColor={colors.textTertiary} value={ownerEmail} onChangeText={setOwnerEmail} keyboardType="email-address" autoCapitalize="none" />
                </View>
                {errs.ownerEmail && <Text style={s.errText}>{errs.ownerEmail}</Text>}
              </View>

              <View style={{ gap: 6 }}>
                <FieldLabel label="Cep Telefonu" required />
                <View style={[s.inputRow, errs.ownerPhone ? s.fieldErr : null]}>
                  <Text style={s.prefix}>+90</Text>
                  <View style={s.divider} />
                  <TextInput style={s.inputText} placeholder="5XX XXX XX XX" placeholderTextColor={colors.textTertiary} value={ownerPhone} onChangeText={setOwnerPhone} keyboardType="phone-pad" />
                </View>
                <Text style={s.helperText}>Doğrulama kodunu önce bu numaraya WhatsApp ile göndereceğiz.</Text>
                {errs.ownerPhone && <Text style={s.errText}>{errs.ownerPhone}</Text>}
              </View>

              <View style={s.row2}>
                <View style={s.col}>
                  <View style={{ gap: 6 }}>
                    <FieldLabel label="Şifre" required />
                    <View style={[s.inputRow, errs.ownerPass ? s.fieldErr : null]}>
                      <Feather name="lock" size={15} color={colors.textTertiary} />
                      <TextInput style={s.inputText} placeholder="••••••••" placeholderTextColor={colors.textTertiary} value={ownerPass} onChangeText={setOwnerPass} secureTextEntry={!showPass} />
                      <TouchableOpacity onPress={() => setShowPass(v => !v)} hitSlop={8}>
                        <Feather name={showPass ? 'eye-off' : 'eye'} size={16} color={colors.textTertiary} />
                      </TouchableOpacity>
                    </View>
                    {errs.ownerPass && <Text style={s.errText}>{errs.ownerPass}</Text>}
                  </View>
                </View>
                <View style={s.col}>
                  <View style={{ gap: 6 }}>
                    <FieldLabel label="Şifre Tekrar" required />
                    <View style={[s.inputRow, errs.ownerPassConfirm ? s.fieldErr : null]}>
                      <Feather name="lock" size={15} color={colors.textTertiary} />
                      <TextInput style={s.inputText} placeholder="••••••••" placeholderTextColor={colors.textTertiary} value={ownerPassConfirm} onChangeText={setOwnerPassConfirm} secureTextEntry={!showPass} />
                    </View>
                    {errs.ownerPassConfirm && <Text style={s.errText}>{errs.ownerPassConfirm}</Text>}
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════════════════════════
              2. İŞLETME BİLGİLERİ
          ══════════════════════════════════════════════════════════════ */}
          <View style={s.section}>
            <SectionHeader icon="briefcase" label="İşletme Bilgileri" num={isLoggedIn ? 1 : 2} />

            {/* İşletme Adı + Google */}
            <View style={{ gap: 6 }}>
              <FieldLabel label="İşletme Adı" required />
              <View style={[s.inputRow, errs.name ? s.fieldErr : null]}>
                <Feather name="search" size={16} color={colors.textTertiary} />
                <TextInput
                  style={s.inputText}
                  placeholder="İşletmenizi yazın → Google'dan seçin"
                  placeholderTextColor={colors.textTertiary}
                  value={bizName}
                  onChangeText={handleNameChange}
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {(loadingSearch || loadingDetails) && (
                  <ActivityIndicator size="small" color={colors.primary} />
                )}
                {bizName.length > 0 && !loadingSearch && !loadingDetails && (
                  <TouchableOpacity onPress={() => { setBizName(''); setBizPlaceId(''); setShowPredictions(false); setGoogleFilled(false); setBizAddr({ street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null }); }} hitSlop={8}>
                    <Feather name="x" size={15} color={colors.textTertiary} />
                  </TouchableOpacity>
                )}
              </View>
              {errs.name && <Text style={s.errText}>{errs.name}</Text>}

              <TouchableOpacity
                style={s.manualAction}
                onPress={() => { Keyboard.dismiss(); setShowPredictions(false); setShowManualAddress(true); }}
              >
                <Feather name="edit-2" size={13} color={colors.primary} />
                <Text style={s.manualActionText}>
                  {googleFilled && (!bizAddr.latitude || !bizAddr.longitude)
                    ? 'Konum tam çekilemedi — adresi veya pini düzelt'
                    : 'İşletmeni bulamadın mı? Adresi elle gir'}
                </Text>
              </TouchableOpacity>

              {/* Helper text */}
              {!googleFilled && !showPredictions && bizName.length === 0 && (
                <Text style={s.helperText}>
                  💡 İşletme adınızı yazın, Google'dan otomatik adres ve telefon çekelim
                </Text>
              )}

              {/* Dropdown */}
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
                        <Feather name="map-pin" size={13} color={colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.predMain} numberOfLines={1}>{p.structured_formatting.main_text}</Text>
                        <Text style={s.predSub} numberOfLines={1}>{p.structured_formatting.secondary_text}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity style={s.predSkip} onPress={() => { setShowPredictions(false); Keyboard.dismiss(); }}>
                    <Feather name="edit-2" size={12} color={colors.textTertiary} />
                    <Text style={s.predSkipText}>Listede yok, elle devam et</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Google özet kart */}
              {googleFilled && (
                <View style={s.googleSummary}>
                  <View style={s.googleSummaryHeader}>
                    <View style={s.googleSummaryIcon}>
                      <Feather name="check-circle" size={14} color={colors.white} />
                    </View>
                    <Text style={s.googleSummaryTitle}>Google'dan bilgiler alındı</Text>
                  </View>
                  <View style={{ gap: 8, marginTop: 10 }}>
                    {bizPhone ? (
                      <View style={s.googleSummaryRow}>
                        <Feather name="phone" size={13} color={colors.success} />
                        <Text style={s.googleSummaryText}>+90 {bizPhone.replace(/^\+?90/, '').trim()}</Text>
                      </View>
                    ) : null}
                    {bizWebsite ? (
                      <View style={s.googleSummaryRow}>
                        <Feather name="globe" size={13} color={colors.success} />
                        <Text style={s.googleSummaryText} numberOfLines={1}>{bizWebsite}</Text>
                      </View>
                    ) : null}
                    {(bizAddr.street || bizAddr.city) ? (
                      <View style={s.googleSummaryRow}>
                        <Feather name="map-pin" size={13} color={colors.success} />
                        <Text style={s.googleSummaryText} numberOfLines={2}>
                          {[bizAddr.street, bizAddr.district, bizAddr.city].filter(Boolean).join(', ')}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.googleSummaryHint}>
                    ↓ Aşağıdaki bölümlerden bilgileri düzenleyebilirsin
                  </Text>
                </View>
              )}
            </View>

            {/* Kategori */}
            <View style={{ gap: 6 }}>
              <FieldLabel label="İşletme Kategorisi" required />
              <TouchableOpacity
                style={[s.inputRow, errs.cat ? s.fieldErr : null]}
                onPress={() => { Keyboard.dismiss(); setShowCategoryModal(true); }}
                activeOpacity={0.7}
              >
                <Feather name="tag" size={16} color={colors.textTertiary} />
                <Text style={[s.inputText, { color: bizCatId ? colors.textPrimary : colors.textTertiary }]}>
                  {bizCatName || 'Kuaför, Güzellik, Masaj…'}
                </Text>
                <Feather name="chevron-down" size={16} color={colors.textTertiary} />
              </TouchableOpacity>
              {errs.cat && <Text style={s.errText}>{errs.cat}</Text>}
            </View>

            {/* Telefon */}
            <View style={{ gap: 6 }}>
              <FieldLabel label="İşletme Telefonu" required />
              <View style={[s.inputRow, errs.phone ? s.fieldErr : null]}>
                <Text style={s.prefix}>+90</Text>
                <View style={s.divider} />
                <TextInput
                  style={s.inputText}
                  placeholder="5XX XXX XX XX"
                  placeholderTextColor={colors.textTertiary}
                  value={bizPhone}
                  onChangeText={setBizPhone}
                  keyboardType="phone-pad"
                />
              </View>
              {errs.phone && <Text style={s.errText}>{errs.phone}</Text>}
            </View>

            {/* Email + Website */}
            <View style={s.row2}>
              <View style={s.col}>
                <View style={{ gap: 6 }}>
                  <FieldLabel label="E-posta" optional />
                  <View style={s.inputRow}>
                    <Feather name="mail" size={15} color={colors.textTertiary} />
                    <TextInput
                      style={s.inputText}
                      placeholder="info@..."
                      placeholderTextColor={colors.textTertiary}
                      value={bizEmail}
                      onChangeText={setBizEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>
                </View>
              </View>
              <View style={s.col}>
                <View style={{ gap: 6 }}>
                  <FieldLabel label="Website" optional />
                  <View style={s.inputRow}>
                    <Feather name="globe" size={15} color={colors.textTertiary} />
                    <TextInput
                      style={s.inputText}
                      placeholder="https://..."
                      placeholderTextColor={colors.textTertiary}
                      value={bizWebsite}
                      onChangeText={setBizWebsite}
                      keyboardType="url"
                      autoCapitalize="none"
                    />
                  </View>
                </View>
              </View>
            </View>

            {/* Açıklama */}
            <View style={{ gap: 6 }}>
              <FieldLabel label="İşletme Açıklaması" optional />
              <TextInput
                style={[s.inputRow, { height: 80, alignItems: 'flex-start', paddingTop: 12, textAlignVertical: 'top' }]}
                placeholder="İşletmenizi müşterilere kısaca tanıtın…"
                placeholderTextColor={colors.textTertiary}
                value={bizDesc}
                onChangeText={setBizDesc}
                multiline
              />
            </View>
          </View>

          {/* ══════════════════════════════════════════════════════════════
              3. ADRES (Google'dan otomatik dolar veya elle)
          ══════════════════════════════════════════════════════════════ */}
          {(bizAddr.street || bizAddr.city) ? (
            <View style={s.section}>
              <SectionHeader icon="map-pin" label="Adres" num={isLoggedIn ? 2 : 3} />
              <View style={s.addrCard}>
                <View style={{ gap: 8 }}>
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
                </View>
                {bizAddr.latitude != null && bizAddr.longitude != null ? (
                  <View style={s.addrCoordRow}>
                    <Text style={s.addrCoord}>📍 {bizAddr.latitude.toFixed(5)}, {bizAddr.longitude.toFixed(5)}</Text>
                    <TouchableOpacity onPress={() => setShowLocationPicker(true)} hitSlop={8}>
                      <Text style={s.addrCoordAction}>Haritada düzenle</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity style={s.pickLocationBtn} onPress={() => setShowLocationPicker(true)}>
                    <Feather name="map-pin" size={16} color={colors.primary} />
                    <Text style={s.pickLocationText}>Konumu haritadan seç</Text>
                  </TouchableOpacity>
                )}
                {errs.address ? <Text style={s.errText}>{errs.address}</Text> : null}
              </View>
            </View>
          ) : null}

          {/* ── Submit ── */}
          <View style={{ paddingHorizontal: spacing[1], paddingTop: spacing[2] }}>
            <View style={s.legalBlock}>
              <Text style={s.legalText}>
                Kişisel veri işlemleri için{' '}
                <Text
                  style={s.legalLink}
                  onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/privacy')}
                >
                  KVKK Aydınlatma Metni
                </Text>
                &apos;ni inceleyebilirsiniz.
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
                  size={20}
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
            <Button
              title={submitting ? 'Kaydediliyor…' : isLoggedIn ? 'İşletmemi Oluştur' : 'Hesap Aç & İşletmeyi Kaydet'}
              onPress={handleSubmit}
              loading={submitting}
              disabled={submitting || !termsAccepted}
              fullWidth
              size="lg"
            />

            {!isLoggedIn && (
              <Pressable onPress={() => router.push('/(auth)/login' as any)} style={s.footer}>
                <Text style={s.footerText}>
                  Zaten hesabın var mı?{' '}
                  <Text style={s.footerLink}>Giriş Yap</Text>
                </Text>
              </Pressable>
            )}
          </View>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <CategoryModal
        visible={showCategoryModal}
        categories={categories}
        selected={bizCatId}
        onSelect={(id, name) => { setBizCatId(id); setBizCatName(name); }}
        onClose={() => setShowCategoryModal(false)}
      />
      <Modal visible={showManualAddress} animationType="slide" transparent onRequestClose={closeManualAddress}>
        <KeyboardAvoidingView
          style={mm.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <Pressable style={cm.overlay} onPress={Keyboard.dismiss}>
            <Pressable style={mm.sheet} onPress={(event) => event.stopPropagation()}>
              <View style={cm.header}>
                <Text style={cm.title}>Adresi elle gir</Text>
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
                <FieldLabel label="İl" required />
                <TextInput style={s.inputRow} placeholder="Örn. İstanbul" placeholderTextColor={colors.textTertiary} value={bizAddr.city} onChangeText={city => setBizAddr(a => ({ ...a, city }))} onBlur={Keyboard.dismiss} />
                <FieldLabel label="İlçe" />
                <TextInput style={s.inputRow} placeholder="Örn. Kadıköy" placeholderTextColor={colors.textTertiary} value={bizAddr.district} onChangeText={district => setBizAddr(a => ({ ...a, district }))} onBlur={Keyboard.dismiss} />
                <FieldLabel label="Mahalle / Sokak / Açık adres" required />
                <TextInput style={[s.inputRow, mm.addressInput]} multiline placeholder="Mahalle, cadde, sokak, bina no" placeholderTextColor={colors.textTertiary} value={bizAddr.street} onChangeText={street => setBizAddr(a => ({ ...a, street }))} onBlur={Keyboard.dismiss} />
                <FieldLabel label="Posta kodu" optional />
                <TextInput style={s.inputRow} keyboardType="number-pad" placeholder="34000" placeholderTextColor={colors.textTertiary} value={bizAddr.postalCode} onChangeText={postalCode => setBizAddr(a => ({ ...a, postalCode }))} onBlur={Keyboard.dismiss} />
                <Text style={s.helperText}>
                  Adresi kaydettikten sonra işletmenizin tam konumunu haritadan
                  işaretleyeceksiniz. Harita yalnızca konum içindir, adresi değiştirmez.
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
                  style={mapBtn.row}
                  onPress={() => {
                    closeManualAddress();
                    setTimeout(() => setShowLocationPicker(true), 400);
                  }}
                >
                  <Feather name="map-pin" size={16} color={colors.primary} />
                  <Text style={mapBtn.text}>Konumu haritadan seç</Text>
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
  scroll: { flexGrow: 1, paddingHorizontal: spacing[4], paddingBottom: spacing[6] },

  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingTop: spacing[2], paddingBottom: spacing[4] },
  backBtn: { padding: 2 },
  title: { fontSize: 24, fontWeight: fontWeight.bold, color: colors.textPrimary },
  subtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  freeBadge: {
    alignItems: 'center',
    backgroundColor: '#10b98115',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#10b98140',
  },
  freeBadgeText: { fontSize: 10, fontWeight: fontWeight.bold, color: '#10b981', letterSpacing: 0.5 },
  freeBadgeSub: { fontSize: 9, color: '#10b981', marginTop: 1 },

  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEE2E2', padding: spacing[3], borderRadius: radius.md, marginBottom: spacing[3] },
  apiError: { color: colors.error, fontSize: fontSize.sm, flex: 1 },
  legalBlock: { gap: spacing[2], marginBottom: spacing[3] },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
  legalText: { flex: 1, fontSize: fontSize.xs, lineHeight: 18, color: colors.textSecondary },
  legalLink: { color: colors.primary, fontWeight: fontWeight.semibold },

  // Section card
  section: {
    gap: spacing[4],
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing[4],
    marginBottom: spacing[3],
    borderWidth: 1,
    borderColor: colors.border + '40',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  sectionIcon: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  sectionNum: { color: colors.white, fontSize: 12, fontWeight: fontWeight.bold },
  sectionLabel: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },

  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary },
  optional: { color: colors.textTertiary, fontWeight: fontWeight.regular },
  errText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.medium },
  helperText: { fontSize: fontSize.xs, color: colors.textTertiary, fontStyle: 'italic', lineHeight: 16 },
  manualAction: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 5 },
  manualActionText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold },
  fieldErr: { borderColor: colors.error },

  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    minHeight: 48, paddingHorizontal: spacing[3],
    borderWidth: 1.5, borderColor: colors.border + '70',
    borderRadius: radius.md, backgroundColor: colors.white,
  },
  inputText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  prefix: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: fontWeight.medium },
  divider: { width: 1, height: 18, backgroundColor: colors.border + '60' },

  row2: { flexDirection: 'row', gap: spacing[3] },
  col: { flex: 1 },

  // Dropdown
  dropdown: {
    borderWidth: 1, borderColor: colors.border + '55',
    borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8 },
      android: { elevation: 5 },
    }),
  },
  predRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  predBorder: { borderBottomWidth: 1, borderBottomColor: colors.border + '25' },
  predIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.primary + '12', alignItems: 'center', justifyContent: 'center' },
  predMain: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  predSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  predSkip: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border + '25', backgroundColor: colors.surface },
  predSkipText: { fontSize: fontSize.xs, color: colors.textTertiary },

  // Google summary card
  googleSummary: {
    marginTop: 4,
    backgroundColor: colors.success + '0E',
    borderWidth: 1.5,
    borderColor: colors.success + '40',
    borderRadius: radius.lg,
    padding: spacing[3],
  },
  googleSummaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  googleSummaryIcon: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: colors.success,
    alignItems: 'center', justifyContent: 'center',
  },
  googleSummaryTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.success },
  googleSummaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  googleSummaryText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  googleSummaryHint: {
    fontSize: 11, color: colors.textTertiary,
    marginTop: 10, fontStyle: 'italic',
  },

  // Address card
  addrCard: { backgroundColor: colors.primary + '06', borderRadius: radius.md, padding: spacing[3], gap: spacing[2], borderWidth: 1, borderColor: colors.primary + '20' },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  addrLabel: { fontSize: fontSize.xs, color: colors.textTertiary, width: 44 },
  addrInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, borderBottomWidth: 1, borderBottomColor: colors.border + '40', paddingVertical: 4 },
  addrCoord: { fontSize: 11, color: colors.textTertiary, marginTop: 4 },
  addrCoordRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: spacing[2],
  },
  addrCoordAction: {
    fontSize: 11, marginTop: 4,
    color: colors.primary, fontWeight: fontWeight.semibold as any,
  },
  pickLocationBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    marginTop: spacing[2], paddingVertical: spacing[2], paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary,
    alignSelf: 'flex-start',
  },
  pickLocationText: {
    fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any,
  },

  footer: { alignItems: 'center', paddingVertical: spacing[5] },
  footerText: { fontSize: fontSize.sm, color: colors.textSecondary },
  footerLink: { color: colors.primary, fontWeight: fontWeight.semibold },
});
