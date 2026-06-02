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
  TextInput as RNTextInput,
  TouchableOpacity,
  View,
  FlatList,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Feather } from '@expo/vector-icons';
import { AuthScreenHeader } from '@/components/auth/AuthScreenHeader';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { usePendingBusiness } from '@/stores/pending-business.store';
import { getApiError } from '@/utils/api-error';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

// ── Types ─────────────────────────────────────────────────────────────────────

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
  children?: { id: string; name: string }[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseAddressComponents(comps: PlaceDetails['address_components']) {
  let street = '', streetNumber = '', city = '', district = '', postalCode = '';
  for (const c of comps) {
    if (c.types.includes('route')) street = c.long_name;
    if (c.types.includes('street_number')) streetNumber = c.long_name;
    if (c.types.includes('locality')) city = c.long_name;
    if (c.types.includes('administrative_area_level_1') && !city) city = c.long_name;
    if (c.types.includes('sublocality_level_1')) district = c.long_name;
    if (c.types.includes('administrative_area_level_2') && !district) district = c.long_name;
    if (c.types.includes('postal_code')) postalCode = c.long_name;
  }
  return {
    street: streetNumber ? `${street} No:${streetNumber}` : street,
    city, district, postalCode,
  };
}

// ── Account schema ─────────────────────────────────────────────────────────────

const accountSchema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName: z.string().min(2, 'En az 2 karakter'),
    email: z.string().email('Geçerli e-posta girin'),
    password: z
      .string()
      .min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
  })
  .refine((d) => d.password === d.passwordConfirm, {
    message: 'Şifreler eşleşmiyor',
    path: ['passwordConfirm'],
  });

type AccountForm = z.infer<typeof accountSchema>;

// ── Step dots ─────────────────────────────────────────────────────────────────

function StepDots({ current }: { current: 1 | 2 }) {
  return (
    <View style={sd.wrap}>
      <View style={[sd.dot, current === 1 ? sd.active : sd.done]} />
      <View style={sd.line} />
      <View style={[sd.dot, current === 2 ? sd.active : sd.inactive]} />
    </View>
  );
}
const sd = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: spacing[5], gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  line: { width: 32, height: 2, backgroundColor: colors.border + '66', borderRadius: 1 },
  active: { backgroundColor: colors.primary, width: 24, borderRadius: 5 },
  done: { backgroundColor: colors.primary },
  inactive: { backgroundColor: colors.border },
});

// ── Category Modal ─────────────────────────────────────────────────────────────

function CategoryModal({
  visible, categories, onSelect, onClose,
}: {
  visible: boolean;
  categories: { id: string; name: string }[];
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
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 24 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={cm.item}
                activeOpacity={0.7}
                onPress={() => { onSelect(item.id, item.name); onClose(); }}
              >
                <Text style={cm.itemText}>{item.name}</Text>
                <Feather name="chevron-right" size={16} color={colors.textTertiary} />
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
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '70%', paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border + '33' },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 14 },
  itemText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },
  sep: { height: 1, backgroundColor: colors.border + '22', marginLeft: spacing[4] },
});

// ── Main Screen ────────────────────────────────────────────────────────────────

export default function RegisterBusinessScreen() {
  const [step, setStep] = useState<1 | 2>(1);
  const [accountData, setAccountData] = useState<AccountForm | null>(null);
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Google autocomplete state
  const [searchInput, setSearchInput] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [noResults, setNoResults] = useState(false);
  const [googleSelected, setGoogleSelected] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Business fields state
  const [bizCategoryId, setBizCategoryId] = useState('');
  const [bizCategoryName, setBizCategoryName] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizWebsite, setBizWebsite] = useState('');
  const [bizPlaceId, setBizPlaceId] = useState('');
  const [bizAddress, setBizAddress] = useState({
    street: '', city: '', district: '', postalCode: '', latitude: 0, longitude: 0,
  });
  const [bizErrors, setBizErrors] = useState<Record<string, string>>({});

  // Categories
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [showCategoryModal, setShowCategoryModal] = useState(false);

  const { setPending } = usePendingBusiness();

  useEffect(() => {
    api.get('/api/categories')
      .then((res: any) => {
        const cats: Category[] = res.data?.data ?? [];
        const flat = cats.flatMap((c) => [
          { id: c.id, name: c.name },
          ...(c.children ?? []).map((ch) => ({ id: ch.id, name: ch.name })),
        ]);
        setCategories(flat);
      })
      .catch(() => {});
  }, []);

  // ── Step 1 form ──────────────────────────────────────────────────────────────

  const {
    control, handleSubmit, watch,
    formState: { errors },
  } = useForm<AccountForm>({
    resolver: zodResolver(accountSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', passwordConfirm: '' },
    mode: 'onChange',
  });
  const password = watch('password');

  // ── Google autocomplete ──────────────────────────────────────────────────────

  const handleSearch = useCallback((text: string) => {
    setSearchInput(text);
    setGoogleSelected(false);
    setSearchError(null);
    setNoResults(false);
    setBizPlaceId('');
    setBizAddress({ street: '', city: '', district: '', postalCode: '', latitude: 0, longitude: 0 });

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.length < 2) { setPredictions([]); setShowPredictions(false); return; }

    debounceRef.current = setTimeout(async () => {
      setLoadingSearch(true);
      setSearchError(null);
      setNoResults(false);
      try {
        const res: any = await api.get(`/api/places/autocomplete?input=${encodeURIComponent(text)}`);
        const data: PlacePrediction[] = res.data?.data ?? [];
        setPredictions(data);
        setShowPredictions(data.length > 0);
        if (data.length === 0) setNoResults(true);
      } catch (err: any) {
        console.error('[Places] autocomplete error:', err?.message ?? err);
        setPredictions([]);
        setShowPredictions(false);
        setSearchError(err?.message ?? 'Arama başarısız, tekrar deneyin');
      } finally { setLoadingSearch(false); }
    }, 350);
  }, []);

  const handleSelectPlace = async (p: PlacePrediction) => {
    setShowPredictions(false);
    setSearchInput(p.structured_formatting.main_text);
    setBizPlaceId(p.place_id);
    try {
      const res: any = await api.get(`/api/places/details?placeId=${p.place_id}`);
      const d: PlaceDetails = res.data?.data;
      if (!d) return;
      const addr = parseAddressComponents(d.address_components ?? []);
      setBizAddress({
        street: addr.street || d.formatted_address,
        city: addr.city,
        district: addr.district,
        postalCode: addr.postalCode,
        latitude: d.geometry?.location?.lat ?? 0,
        longitude: d.geometry?.location?.lng ?? 0,
      });
      if (d.formatted_phone_number && !bizPhone) setBizPhone(d.formatted_phone_number.replace(/\s/g, ''));
      if (d.website && !bizWebsite) setBizWebsite(d.website);
    } catch { /* ok — still mark selected */ }
    setGoogleSelected(true);
  };

  // ── Step 2 validation ────────────────────────────────────────────────────────

  const validateBiz = () => {
    const errs: Record<string, string> = {};
    if (!searchInput.trim()) errs.name = 'İşletme adı gerekli';
    else if (!bizPlaceId) errs.name = 'Listeden bir işletme seçin';
    if (!bizCategoryId) errs.category = 'Kategori seçin';
    if (!bizPhone.replace(/\D/g, '') || bizPhone.replace(/\D/g, '').length < 10)
      errs.phone = 'Geçerli telefon girin';
    setBizErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Submit handlers ──────────────────────────────────────────────────────────

  const handleStep1 = handleSubmit((data) => {
    setAccountData(data);
    setStep(2);
  });

  const handleStep2 = async () => {
    if (!validateBiz() || !accountData) return;
    setApiError('');
    setSubmitting(true);
    try {
      setPending({
        name: searchInput.trim(),
        categoryId: bizCategoryId,
        phone: bizPhone.replace(/\s/g, ''),
        website: bizWebsite.trim() || undefined,
        googlePlaceId: bizPlaceId || undefined,
        address: bizAddress,
      });
      await authService.register({
        firstName: accountData.firstName,
        lastName: accountData.lastName,
        email: accountData.email,
        password: accountData.password,
        role: 'BUSINESS_OWNER',
      });
      router.push({ pathname: '/(auth)/verify-email', params: { email: accountData.email } });
    } catch (err) {
      const { status, message } = getApiError(err);
      setApiError(status === 409 ? 'Bu e-posta adresi zaten kayıtlı.' : message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          {/* Header */}
          {step === 1 ? (
            <AuthScreenHeader
              title="İşletme Hesabı"
              subtitle="Hesap + işletmeni birlikte oluştur"
            />
          ) : (
            <View style={s.step2Header}>
              <Pressable onPress={() => setStep(1)} style={s.backBtn} hitSlop={12}>
                <Feather name="arrow-left" size={24} color={colors.textPrimary} />
              </Pressable>
              <Text style={s.step2Title}>İşletme Bilgileri</Text>
              <Text style={s.step2Sub}>Google'dan otomatik doldur, düzenle</Text>
            </View>
          )}

          <StepDots current={step} />

          {apiError ? (
            <View style={s.errorBox}>
              <Text style={s.apiError}>{apiError}</Text>
            </View>
          ) : null}

          {/* ── STEP 1 ── */}
          {step === 1 && (
            <View style={s.form}>
              <Controller control={control} name="firstName" render={({ field: { onChange, onBlur, value } }) => (
                <Input label="Ad" placeholder="Adınız" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.firstName?.message} autoCapitalize="words" />
              )} />
              <Controller control={control} name="lastName" render={({ field: { onChange, onBlur, value } }) => (
                <Input label="Soyad" placeholder="Soyadınız" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.lastName?.message} autoCapitalize="words" />
              )} />
              <Controller control={control} name="email" render={({ field: { onChange, onBlur, value } }) => (
                <Input label="E-posta" placeholder="ornek@email.com" keyboardType="email-address" autoCapitalize="none" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.email?.message} />
              )} />
              <View>
                <Controller control={control} name="password" render={({ field: { onChange, onBlur, value } }) => (
                  <Input label="Şifre" placeholder="••••••••" secureTextEntry value={value} onChangeText={onChange} onBlur={onBlur} error={errors.password?.message} />
                )} />
                <PasswordStrength password={password} />
              </View>
              <Controller control={control} name="passwordConfirm" render={({ field: { onChange, onBlur, value } }) => (
                <Input label="Şifre Tekrar" placeholder="••••••••" secureTextEntry value={value} onChangeText={onChange} onBlur={onBlur} error={errors.passwordConfirm?.message} />
              )} />

              <Button title="İleri →" onPress={handleStep1} fullWidth size="lg" style={{ marginTop: spacing[2] }} />
            </View>
          )}

          {/* ── STEP 2 ── */}
          {step === 2 && (
            <View style={s.form}>

              {/* İşletme Adı + Google Autocomplete */}
              <View>
                <Text style={s.label}>İşletme Adı</Text>
                <View style={[s.searchRow, bizErrors.name ? s.fieldErr : null]}>
                  <Feather name="search" size={16} color={colors.textTertiary} />
                  <RNTextInput
                    style={s.searchInput}
                    placeholder="Adı yazın, listeden seçin"
                    placeholderTextColor={colors.textTertiary}
                    value={searchInput}
                    onChangeText={handleSearch}
                    autoCorrect={false}
                  />
                  {loadingSearch && <ActivityIndicator size="small" color={colors.primary} />}
                </View>
                {bizErrors.name ? <Text style={s.errText}>{bizErrors.name}</Text> : null}
                {searchError ? (
                  <Text style={s.searchErrText}>{searchError}</Text>
                ) : null}

                {/* Autocomplete Dropdown */}
                {showPredictions && (
                  <View style={s.dropdown}>
                    {predictions.map((pred, idx) => (
                      <TouchableOpacity
                        key={pred.place_id}
                        style={[s.predRow, idx < predictions.length - 1 && s.predBorder]}
                        onPress={() => void handleSelectPlace(pred)}
                        activeOpacity={0.7}
                      >
                        <Feather name="map-pin" size={14} color={colors.primary} style={s.predIcon} />
                        <View style={{ flex: 1 }}>
                          <Text style={s.predMain} numberOfLines={1}>{pred.structured_formatting.main_text}</Text>
                          <Text style={s.predSub} numberOfLines={1}>{pred.structured_formatting.secondary_text}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* No results hint */}
                {noResults && !loadingSearch && !searchError && (
                  <Text style={s.noResultsText}>Sonuç bulunamadı. Farklı bir terim deneyin.</Text>
                )}

                {/* Google success badge */}
                {googleSelected && (
                  <View style={s.googleBadge}>
                    <Feather name="check-circle" size={13} color={colors.success} />
                    <Text style={s.googleBadgeText}>Google'dan otomatik dolduruldu</Text>
                  </View>
                )}
              </View>

              {/* Kategori */}
              <View>
                <Text style={s.label}>Kategori</Text>
                <TouchableOpacity
                  style={[s.pickerRow, bizErrors.category ? s.fieldErr : null]}
                  onPress={() => setShowCategoryModal(true)}
                  activeOpacity={0.7}
                >
                  <Text style={bizCategoryId ? s.pickerVal : s.pickerPh}>
                    {bizCategoryName || 'Kategori seçin...'}
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
                {bizErrors.category ? <Text style={s.errText}>{bizErrors.category}</Text> : null}
              </View>

              {/* Telefon */}
              <View>
                <Text style={s.label}>İşletme Telefonu</Text>
                <View style={[s.inputRow, bizErrors.phone ? s.fieldErr : null]}>
                  <Text style={s.prefix}>+90</Text>
                  <RNTextInput
                    style={s.inputText}
                    placeholder="5XX XXX XX XX"
                    placeholderTextColor={colors.textTertiary}
                    value={bizPhone}
                    onChangeText={setBizPhone}
                    keyboardType="phone-pad"
                  />
                </View>
                {bizErrors.phone ? <Text style={s.errText}>{bizErrors.phone}</Text> : null}
              </View>

              {/* Website */}
              <View>
                <Text style={s.label}>
                  Website <Text style={s.optional}>(opsiyonel)</Text>
                </Text>
                <View style={s.inputRow}>
                  <RNTextInput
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

              {/* Adres — Google'dan dolduruldu */}
              {(bizAddress.street || bizAddress.city) ? (
                <View style={s.addrCard}>
                  <View style={s.addrHeader}>
                    <Feather name="map-pin" size={13} color={colors.primary} />
                    <Text style={s.addrTitle}>Konum (Google)</Text>
                  </View>
                  {bizAddress.street ? (
                    <Text style={s.addrLine}>{bizAddress.street}</Text>
                  ) : null}
                  {bizAddress.district ? (
                    <Text style={s.addrLine}>{bizAddress.district}, {bizAddress.city}</Text>
                  ) : bizAddress.city ? (
                    <Text style={s.addrLine}>{bizAddress.city}</Text>
                  ) : null}
                  <Text style={s.addrCoord}>
                    📍 {bizAddress.latitude.toFixed(5)}, {bizAddress.longitude.toFixed(5)}
                  </Text>
                </View>
              ) : googleSelected ? (
                <View style={s.addrWarn}>
                  <Feather name="alert-circle" size={14} color={colors.warning} />
                  <Text style={s.addrWarnText}>Adres yüklenemedi. Farklı bir işletme seçin.</Text>
                </View>
              ) : null}

              <Button
                title="Kaydol"
                onPress={() => void handleStep2()}
                loading={submitting}
                disabled={submitting}
                fullWidth
                size="lg"
                style={{ marginTop: spacing[2] }}
              />
            </View>
          )}

          {/* Footer link */}
          <Pressable onPress={() => router.back()} style={s.footer}>
            <Text style={s.footerText}>
              Zaten hesabın var mı?{' '}
              <Text style={s.footerLink}>Giriş Yap</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <CategoryModal
        visible={showCategoryModal}
        categories={categories}
        onSelect={(id, name) => { setBizCategoryId(id); setBizCategoryName(name); }}
        onClose={() => setShowCategoryModal(false)}
      />
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: spacing[4], paddingBottom: spacing[8] },

  // Step 2 header
  step2Header: { paddingHorizontal: spacing[4], paddingTop: spacing[2], paddingBottom: spacing[4] },
  backBtn: { marginBottom: spacing[3], alignSelf: 'flex-start' },
  step2Title: { fontSize: 28, fontWeight: fontWeight.bold, color: colors.textPrimary },
  step2Sub: { fontSize: 16, color: colors.textSecondary, marginTop: 4, lineHeight: 22 },

  form: { gap: spacing[4], paddingTop: spacing[2] },

  errorBox: { backgroundColor: '#FEE2E2', padding: spacing[3], borderRadius: radius.md, marginBottom: spacing[3] },
  apiError: { color: colors.error, fontSize: fontSize.sm },

  // Generic field
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary, marginBottom: spacing[2] },
  optional: { color: colors.textTertiary, fontWeight: fontWeight.regular },
  errText: { fontSize: fontSize.xs, color: colors.error, marginTop: 4, fontWeight: fontWeight.medium },
  fieldErr: { borderColor: colors.error, borderWidth: 2 },

  // Search input
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    height: 48, paddingHorizontal: spacing[4],
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  searchInput: { flex: 1, fontSize: fontSize.md, color: colors.textPrimary },

  // Autocomplete dropdown
  dropdown: {
    marginTop: 4, borderWidth: 1, borderColor: colors.border + '66',
    borderRadius: radius.md, backgroundColor: colors.white,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  predRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: spacing[4], paddingVertical: 12, gap: 10 },
  predBorder: { borderBottomWidth: 1, borderBottomColor: colors.border + '33' },
  predIcon: { marginTop: 2 },
  predMain: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },
  predSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },

  // Google badge
  googleBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 6, backgroundColor: colors.success + '12',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full,
    alignSelf: 'flex-start',
  },
  googleBadgeText: { fontSize: fontSize.xs, color: colors.success, fontWeight: fontWeight.medium },

  // Category picker
  pickerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    height: 48, paddingHorizontal: spacing[4],
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  pickerVal: { fontSize: fontSize.md, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerPh: { fontSize: fontSize.md, color: colors.textTertiary },

  // Generic input row
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 48, paddingHorizontal: spacing[4],
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  inputText: { flex: 1, fontSize: fontSize.md, color: colors.textPrimary },
  prefix: { fontSize: fontSize.md, color: colors.textSecondary, fontWeight: fontWeight.medium },

  searchErrText: { fontSize: fontSize.xs, color: colors.error, marginTop: 4 },
  noResultsText: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4, fontStyle: 'italic' },

  // Address card
  addrCard: {
    backgroundColor: colors.primary + '08',
    borderRadius: radius.md,
    padding: spacing[3],
    gap: 4,
    borderWidth: 1,
    borderColor: colors.primary + '20',
  },
  addrHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  addrTitle: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  addrLine: { fontSize: fontSize.sm, color: colors.textPrimary },
  addrCoord: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  addrWarn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.warning + '12', borderRadius: radius.sm, padding: spacing[3] },
  addrWarnText: { fontSize: fontSize.xs, color: colors.warning, flex: 1 },

  // Footer
  footer: { alignItems: 'center', paddingVertical: spacing[6], marginTop: spacing[2] },
  footerText: { fontSize: fontSize.sm, color: colors.textSecondary },
  footerLink: { color: colors.primary, fontWeight: fontWeight.semibold },
});
