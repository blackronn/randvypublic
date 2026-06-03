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
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Feather } from '@expo/vector-icons';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { Button, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';
import { usePendingBusiness } from '@/stores/pending-business.store';
import { getApiError } from '@/utils/api-error';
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

// ─── Helpers ──────────────────────────────────────────────────────────────────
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

// ─── Schema ───────────────────────────────────────────────────────────────────
const accountSchema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName: z.string().min(2, 'En az 2 karakter'),
    email: z.string().email('Geçerli e-posta girin'),
    password: z
      .string().min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
  })
  .refine(d => d.password === d.passwordConfirm, { message: 'Şifreler eşleşmiyor', path: ['passwordConfirm'] });
type AccountForm = z.infer<typeof accountSchema>;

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
            contentContainerStyle={{ paddingBottom: 24 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={cm.item}
                activeOpacity={0.7}
                onPress={() => { onSelect(item.id, item.name); onClose(); }}
              >
                <Text style={[cm.itemText, item.id === selected && { color: colors.primary }]}>
                  {item.name}
                </Text>
                {item.id === selected
                  ? <Feather name="check" size={16} color={colors.primary} />
                  : <Feather name="chevron-right" size={16} color={colors.textTertiary} />
                }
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
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '72%', paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border + '33' },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: 14 },
  itemText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary, flex: 1 },
  sep: { height: 1, backgroundColor: colors.border + '22', marginLeft: spacing[4] },
});

// ─── Step indicator ───────────────────────────────────────────────────────────
function Steps({ current, total }: { current: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing[5] }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[
          { height: 4, borderRadius: 2, flex: i === current - 1 ? 2 : 1 },
          { backgroundColor: i < current ? colors.primary : colors.border + '60' },
        ]} />
      ))}
      <Text style={{ fontSize: fontSize.xs, color: colors.textTertiary, marginLeft: 4, width: 32 }}>
        {current}/{total}
      </Text>
    </View>
  );
}

// ─── Field wrapper ────────────────────────────────────────────────────────────
function Field({ label, error, optional, children }: {
  label: string; error?: string; optional?: boolean; children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>
        {label}{optional && <Text style={s.optional}> (opsiyonel)</Text>}
      </Text>
      {children}
      {error && <Text style={s.errText}>{error}</Text>}
    </View>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function RegisterBusinessScreen() {
  const isLoggedIn = useAuthStore(st => st.isAuthenticated);
  const { setPending } = usePendingBusiness();

  // Zaten giriş yapmışsa direkt Step 2'den başla
  const [step, setStep] = useState<1 | 2>(isLoggedIn ? 2 : 1);
  const [accountData, setAccountData] = useState<AccountForm | null>(null);
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // ── Step 1 form ──
  const { control, handleSubmit, watch, formState: { errors } } = useForm<AccountForm>({
    resolver: zodResolver(accountSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', passwordConfirm: '' },
    mode: 'onChange',
  });
  const password = watch('password');

  // ── Categories ──
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  useEffect(() => {
    api.get('/api/categories').then((res: any) => {
      const cats: Category[] = res.data?.data ?? [];
      setCategories(cats.flatMap(c => [{ id: c.id, name: c.name }, ...(c.children ?? [])]));
    }).catch(() => {});
  }, []);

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
    street: '', city: '', district: '', postalCode: '', latitude: 0, longitude: 0,
  });
  const [googleFilled, setGoogleFilled] = useState(false);
  const [bizErrors, setBizErrors] = useState<Record<string, string>>({});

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
    setBizAddr({ street: '', city: '', district: '', postalCode: '', latitude: 0, longitude: 0 });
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
        latitude: d.geometry?.location?.lat ?? 0,
        longitude: d.geometry?.location?.lng ?? 0,
      });
      if (!bizPhone && d.formatted_phone_number) setBizPhone(d.formatted_phone_number.replace(/\s/g, ''));
      if (!bizWebsite && d.website) setBizWebsite(d.website);
      setGoogleFilled(true);
    } catch { setGoogleFilled(true); }
    finally { setLoadingDetails(false); }
  };

  // ── Validation ──
  const validateBiz = () => {
    const errs: Record<string, string> = {};
    if (!bizName.trim()) errs.name = 'İşletme adı gerekli';
    if (!bizCatId) errs.cat = 'Kategori seçin';
    const phone = bizPhone.replace(/\D/g, '');
    if (!phone || phone.length < 10) errs.phone = 'Geçerli telefon girin (10 hane)';
    setBizErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Submit Step 1 ──
  const handleStep1 = handleSubmit(data => {
    setAccountData(data);
    setStep(2);
    setApiError('');
  });

  // ── Submit Step 2 (final) ──
  const handleSubmitBiz = async () => {
    if (!validateBiz()) return;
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
        // Zaten giriş yapmış → direkt işletme oluştur
        await api.post('/api/businesses', bizPayload);
        // Rolü güncelle (CUSTOMER → BUSINESS_OWNER)
        router.replace('/business-panel');
      } else {
        // Yeni kullanıcı → önce kayıt ol, sonra işletme
        if (!accountData) return;
        setPending(bizPayload);
        await authService.register({
          firstName: accountData.firstName,
          lastName: accountData.lastName,
          email: accountData.email,
          password: accountData.password,
          role: 'BUSINESS_OWNER',
        });
        router.push({ pathname: '/(auth)/verify-email', params: { email: accountData.email } });
      }
    } catch (err) {
      const { status, message } = getApiError(err);
      setApiError(status === 409 ? 'Bu e-posta zaten kayıtlı.' : message);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Render ─────────────────────────────────────────────────────────────────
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
          <View style={s.header}>
            <TouchableOpacity
              onPress={() => step === 2 && !isLoggedIn ? setStep(1) : router.back()}
              style={s.backBtn}
              hitSlop={12}
            >
              <Feather name="arrow-left" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>
                {step === 1 ? 'Hesap Oluştur' : 'İşletme Bilgileri'}
              </Text>
              <Text style={s.subtitle}>
                {step === 1
                  ? 'İlk önce hesabını oluşturalım'
                  : 'Google\'dan ara, otomatik doldur'}
              </Text>
            </View>
          </View>

          {!isLoggedIn && <Steps current={step} total={2} />}

          {apiError ? (
            <View style={s.errorBox}>
              <Feather name="alert-circle" size={14} color={colors.error} />
              <Text style={s.apiError}>{apiError}</Text>
            </View>
          ) : null}

          {/* ═══ STEP 1: Hesap ══════════════════════════════════════════════ */}
          {step === 1 && (
            <View style={s.form}>
              <View style={s.row2}>
                <View style={s.col}>
                  <Controller control={control} name="firstName" render={({ field: { onChange, onBlur, value } }) => (
                    <Input label="Ad" placeholder="Adınız" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.firstName?.message} autoCapitalize="words" />
                  )} />
                </View>
                <View style={s.col}>
                  <Controller control={control} name="lastName" render={({ field: { onChange, onBlur, value } }) => (
                    <Input label="Soyad" placeholder="Soyadınız" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.lastName?.message} autoCapitalize="words" />
                  )} />
                </View>
              </View>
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
              <Button title="Devam Et →" onPress={handleStep1} fullWidth size="lg" style={{ marginTop: spacing[2] }} />
            </View>
          )}

          {/* ═══ STEP 2: İşletme ════════════════════════════════════════════ */}
          {step === 2 && (
            <View style={s.form}>

              {/* ── İşletme Adı + Google Autocomplete ── */}
              <Field label="İşletme Adı" error={bizErrors.name}>
                <View style={[s.inputRow, bizErrors.name ? s.fieldErr : null]}>
                  <Feather name="search" size={16} color={colors.textTertiary} />
                  <TextInput
                    style={s.inputText}
                    placeholder="Adını yazın, listeden seçin…"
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
                    <TouchableOpacity onPress={() => { setBizName(''); setShowPredictions(false); setGoogleFilled(false); }} hitSlop={8}>
                      <Feather name="x" size={15} color={colors.textTertiary} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Dropdown */}
                {showPredictions && predictions.length > 0 && (
                  <View style={s.dropdown}>
                    {predictions.slice(0, 5).map((p, i) => (
                      <TouchableOpacity
                        key={p.place_id}
                        style={[s.predRow, i < predictions.length - 1 && s.predBorder]}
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
                    {/* Manuel devam hint */}
                    <TouchableOpacity
                      style={s.predManual}
                      onPress={() => { setShowPredictions(false); Keyboard.dismiss(); }}
                    >
                      <Feather name="edit-2" size={13} color={colors.textTertiary} />
                      <Text style={s.predManualText}>Listede yok, elle devam et</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Google filled badge */}
                {googleFilled && (
                  <View style={s.googleBadge}>
                    <Feather name="check-circle" size={13} color={colors.success} />
                    <Text style={s.googleBadgeText}>Google'dan otomatik dolduruldu</Text>
                  </View>
                )}
              </Field>

              {/* ── Kategori ── */}
              <Field label="Kategori" error={bizErrors.cat}>
                <TouchableOpacity
                  style={[s.inputRow, bizErrors.cat ? s.fieldErr : null]}
                  onPress={() => { Keyboard.dismiss(); setShowCategoryModal(true); }}
                  activeOpacity={0.7}
                >
                  <Feather name="tag" size={16} color={colors.textTertiary} />
                  <Text style={[s.inputText, { color: bizCatId ? colors.textPrimary : colors.textTertiary }]}>
                    {bizCatName || 'Kategori seçin…'}
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              </Field>

              {/* ── Açıklama ── */}
              <Field label="İşletme Açıklaması" optional>
                <TextInput
                  style={[s.inputRow, { height: 80, alignItems: 'flex-start', paddingTop: 12, textAlignVertical: 'top' }]}
                  placeholder="Müşterilere işletmenizi tanıtın…"
                  placeholderTextColor={colors.textTertiary}
                  value={bizDesc}
                  onChangeText={setBizDesc}
                  multiline
                  numberOfLines={3}
                />
              </Field>

              {/* ── Telefon + Email ── */}
              <View style={s.row2}>
                <View style={s.col}>
                  <Field label="İşletme Telefonu" error={bizErrors.phone}>
                    <View style={[s.inputRow, bizErrors.phone ? s.fieldErr : null]}>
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
                  </Field>
                </View>
                <View style={s.col}>
                  <Field label="E-posta" optional>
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
                  </Field>
                </View>
              </View>

              {/* ── Website ── */}
              <Field label="Website" optional>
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
              </Field>

              {/* ── Adres kartı (Google'dan gelirse) ── */}
              {(bizAddr.street || bizAddr.city) ? (
                <View style={s.addrCard}>
                  <View style={s.addrCardHeader}>
                    <Feather name="map-pin" size={14} color={colors.primary} />
                    <Text style={s.addrCardTitle}>Konum</Text>
                    <TouchableOpacity onPress={() => setBizAddr({ street: '', city: '', district: '', postalCode: '', latitude: 0, longitude: 0 })} hitSlop={8} style={{ marginLeft: 'auto' }}>
                      <Feather name="edit-2" size={13} color={colors.textTertiary} />
                    </TouchableOpacity>
                  </View>

                  <View style={{ gap: 4 }}>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>Sokak</Text>
                      <TextInput
                        style={s.addrInput}
                        value={bizAddr.street}
                        onChangeText={v => setBizAddr(a => ({ ...a, street: v }))}
                        placeholder="Sokak / Cadde"
                        placeholderTextColor={colors.textTertiary}
                      />
                    </View>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>İlçe</Text>
                      <TextInput
                        style={s.addrInput}
                        value={bizAddr.district}
                        onChangeText={v => setBizAddr(a => ({ ...a, district: v }))}
                        placeholder="İlçe"
                        placeholderTextColor={colors.textTertiary}
                      />
                    </View>
                    <View style={s.addrRow}>
                      <Text style={s.addrLabel}>Şehir</Text>
                      <TextInput
                        style={s.addrInput}
                        value={bizAddr.city}
                        onChangeText={v => setBizAddr(a => ({ ...a, city: v }))}
                        placeholder="Şehir"
                        placeholderTextColor={colors.textTertiary}
                      />
                    </View>
                    {bizAddr.latitude !== 0 && (
                      <Text style={s.addrCoord}>
                        📍 {bizAddr.latitude.toFixed(5)}, {bizAddr.longitude.toFixed(5)}
                      </Text>
                    )}
                  </View>
                </View>
              ) : null}

              <Button
                title={submitting ? 'Kaydediliyor…' : isLoggedIn ? 'İşletme Aç' : 'Kaydol'}
                onPress={() => { Keyboard.dismiss(); void handleSubmitBiz(); }}
                loading={submitting}
                disabled={submitting}
                fullWidth
                size="lg"
                style={{ marginTop: spacing[2] }}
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
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <CategoryModal
        visible={showCategoryModal}
        categories={categories}
        selected={bizCatId}
        onSelect={(id, name) => { setBizCatId(id); setBizCatName(name); }}
        onClose={() => setShowCategoryModal(false)}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: spacing[4], paddingBottom: spacing[10] },

  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3], paddingTop: spacing[2], paddingBottom: spacing[4] },
  backBtn: { marginTop: 2, padding: 4 },
  title: { fontSize: 24, fontWeight: fontWeight.bold, color: colors.textPrimary },
  subtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 3 },

  form: { gap: spacing[4] },
  row2: { flexDirection: 'row', gap: spacing[3] },
  col: { flex: 1 },

  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEE2E2', padding: spacing[3], borderRadius: radius.md, marginBottom: spacing[2] },
  apiError: { color: colors.error, fontSize: fontSize.sm, flex: 1 },

  label: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary },
  optional: { color: colors.textTertiary, fontWeight: fontWeight.regular },
  errText: { fontSize: fontSize.xs, color: colors.error, fontWeight: fontWeight.medium },
  fieldErr: { borderColor: colors.error },

  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    minHeight: 48, paddingHorizontal: spacing[3],
    borderWidth: 1.5, borderColor: colors.border + '80',
    borderRadius: radius.md, backgroundColor: colors.white,
  },
  inputText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  prefix: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: fontWeight.medium },
  divider: { width: 1, height: 18, backgroundColor: colors.border + '60' },

  // Google autocomplete
  dropdown: {
    marginTop: 4, borderWidth: 1, borderColor: colors.border + '60',
    borderRadius: radius.md, backgroundColor: colors.white,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  predRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  predBorder: { borderBottomWidth: 1, borderBottomColor: colors.border + '25' },
  predIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.primary + '12', alignItems: 'center', justifyContent: 'center' },
  predMain: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  predSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  predManual: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border + '25', backgroundColor: colors.surface },
  predManualText: { fontSize: fontSize.xs, color: colors.textTertiary },

  googleBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6,
    backgroundColor: colors.success + '12', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: radius.full, alignSelf: 'flex-start',
  },
  googleBadgeText: { fontSize: fontSize.xs, color: colors.success, fontWeight: fontWeight.medium },

  // Address card
  addrCard: {
    backgroundColor: colors.primary + '06', borderRadius: radius.lg,
    padding: spacing[3], gap: spacing[2],
    borderWidth: 1, borderColor: colors.primary + '20',
  },
  addrCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  addrCardTitle: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  addrLabel: { fontSize: fontSize.xs, color: colors.textTertiary, width: 42 },
  addrInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, borderBottomWidth: 1, borderBottomColor: colors.border + '40', paddingVertical: 4 },
  addrCoord: { fontSize: 11, color: colors.textTertiary, marginTop: 4 },

  footer: { alignItems: 'center', paddingVertical: spacing[5], marginTop: spacing[2] },
  footerText: { fontSize: fontSize.sm, color: colors.textSecondary },
  footerLink: { color: colors.primary, fontWeight: fontWeight.semibold },
});
