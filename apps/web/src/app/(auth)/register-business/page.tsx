'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Search, MapPin, ChevronDown, ChevronLeft } from '@/components/icons';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { LegalConsent } from '@/components/auth/LegalConsent';
import { LEGAL } from '@/lib/legal-info';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

// ── Schemas ──────────────────────────────────────────────────────────────────

const accountSchema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName:  z.string().min(2, 'En az 2 karakter'),
    email:     z.string().email('Geçerli e-posta girin'),
    ownerPhone: z
      .string()
      .min(1, 'Cep telefonu zorunludur')
      .refine(
        (value) => value.replace(/\D/g, '').length >= 10,
        'Geçerli bir cep telefonu girin',
      ),
    password:  z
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

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: { main_text: string; secondary_text: string };
}

interface AddressState {
  street: string; city: string; district: string; postalCode: string;
  latitude: number | null; longitude: number | null;
}

const emptyAddress: AddressState = { street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null };

// ── Password strength ─────────────────────────────────────────────────────────

function PasswordStrength({ pw }: { pw: string }) {
  const checks = [
    pw.length >= 8,
    /[A-Z]/.test(pw),
    /[a-z]/.test(pw),
    /[0-9]/.test(pw),
  ];
  const score = checks.filter(Boolean).length;
  if (!pw) return null;
  const colors = ['bg-danger', 'bg-warning', 'bg-warning', 'bg-success', 'bg-success'];
  const labels = ['', 'Zayıf', 'Orta', 'İyi', 'Güçlü'];
  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1">
        {[1,2,3,4].map((i) => (
          <div
            key={i}
            className={cn('h-1 flex-1 rounded-full transition-colors', i <= score ? colors[score] : 'bg-surface-dim')}
          />
        ))}
      </div>
      <p className={cn('text-xs', score <= 1 ? 'text-danger' : score <= 2 ? 'text-warning' : 'text-success')}>
        {labels[score]}
      </p>
    </div>
  );
}

// ── Step dots ─────────────────────────────────────────────────────────────────

function StepDots({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      <div className={cn('h-2 rounded-full transition-all', step === 1 ? 'w-6 bg-primary' : 'w-2 bg-primary')} />
      <div className="w-8 h-px bg-border-soft" />
      <div className={cn('h-2 rounded-full transition-all', step === 2 ? 'w-6 bg-primary' : 'w-2 bg-border-soft')} />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function RegisterBusinessPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [accountData, setAccountData] = useState<AccountForm | null>(null);
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Step 2 — business fields
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [showCatDropdown, setShowCatDropdown] = useState(false);
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');

  // Google Places
  const [searchInput, setSearchInput] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [placeId, setPlaceId] = useState('');
  const [address, setAddress] = useState<AddressState>(emptyAddress);
  const [placeConfirmed, setPlaceConfirmed] = useState(false);
  const [bizErrors, setBizErrors] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [manualAddress, setManualAddress] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Step 1 form
  const { register, handleSubmit, watch, formState: { errors } } = useForm<AccountForm>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      ownerPhone: '',
      password: '',
      passwordConfirm: '',
    },
    mode: 'onChange',
  });
  const password = watch('password');

  // Load categories
  useEffect(() => {
    api.get('/api/categories')
      .then((r) => {
        const cats = (r.data?.data ?? []) as { id: string; name: string; children?: { id: string; name: string }[] }[];
        setCategories(cats.flatMap((c) => [{ id: c.id, name: c.name }, ...(c.children ?? [])]));
      })
      .catch(() => {});
  }, []);

  // Google Places autocomplete
  const handleSearch = useCallback((text: string) => {
    setSearchInput(text);
    setPlaceConfirmed(false);
    setPlaceId('');
    setAddress(emptyAddress);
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
    }, 350);
  }, []);

  const handleSelectPlace = async (p: PlacePrediction) => {
    setShowPredictions(false);
    setSearchInput(p.structured_formatting.main_text);
    setPlaceId(p.place_id);
    try {
      const res: any = await api.get(`/api/places/details?placeId=${p.place_id}`);
      const d = res.data?.data;
      if (!d) return;
      const comps: any[] = d.address_components ?? [];
      let street = '', streetNum = '', city = '', district = '';
      for (const c of comps) {
        if (c.types.includes('route')) street = c.long_name;
        if (c.types.includes('street_number')) streetNum = c.long_name;
        if (c.types.includes('locality')) city = c.long_name;
        if (c.types.includes('administrative_area_level_1') && !city) city = c.long_name;
        if (c.types.includes('sublocality_level_1')) district = c.long_name;
        if (c.types.includes('administrative_area_level_2') && !district) district = c.long_name;
      }
      setAddress({
        street: streetNum ? `${street} No:${streetNum}` : (street || d.formatted_address),
        city,
        district,
        postalCode: '',
        latitude: d.geometry?.location?.lat || null,
        longitude: d.geometry?.location?.lng || null,
      });
      if (d.formatted_phone_number && !phone)
        setPhone(d.formatted_phone_number.replace(/\s/g, ''));
      if (d.website && !website) setWebsite(d.website);
    } catch { /* still mark selected */ }
    setPlaceConfirmed(true);
  };

  // Validate step 2
  const validateBiz = () => {
    const errs: Record<string, string> = {};
    if (!searchInput.trim()) errs.name = 'İşletme adı gerekli';
    else if (!manualAddress && !placeId) errs.name = 'Listeden bir işletme seçin veya adresi elle girin';
    if (manualAddress && !address.city.trim()) errs.city = 'İl gerekli';
    if (manualAddress && !address.street.trim()) errs.street = 'Açık adres gerekli';
    if (!categoryId) errs.category = 'Kategori seçin';
    if (!phone.replace(/\D/g, '') || phone.replace(/\D/g, '').length < 10)
      errs.phone = 'Geçerli telefon numarası girin (10 hane)';
    if (!consent) errs.consent = 'Devam etmek için yasal metinleri onaylamanız gerekir.';
    setBizErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleStep1 = handleSubmit((data) => {
    setAccountData(data);
    setStep(2);
    setApiError('');
  });

  const handleStep2 = async () => {
    if (!validateBiz() || !accountData) return;
    setApiError('');
    setSubmitting(true);
    try {
      let resolvedAddress = address;
      if ((!address.latitude || !address.longitude) && address.city && address.street) {
        try {
          const text = [address.street, address.district, address.city, address.postalCode, 'Türkiye'].filter(Boolean).join(', ');
          const geocode: any = await api.get(`/api/places/geocode?address=${encodeURIComponent(text)}`);
          const coords = geocode.data?.data;
          if (coords?.latitude && coords?.longitude) {
            resolvedAddress = { ...address, latitude: coords.latitude, longitude: coords.longitude };
            setAddress(resolvedAddress);
          }
        } catch { /* Koordinatsız kayıt backend tarafından desteklenir. */ }
      }
      // İşletme verisini doğrulama tamamlanana kadar sakla. Bunu hesap isteğinden
      // önce yapıyoruz; yarım kalmış doğrulanmamış hesap kurtarılırken de veri
      // kaybolmadan doğrulama ekranına dönebilsin.
      localStorage.setItem(
        'pendingBusiness',
        JSON.stringify({
          name:        searchInput.trim(),
          categoryId,
          phone:       `+90${phone.replace(/\D/g, '').slice(-10)}`,
          website:     website.trim() || undefined,
          googlePlaceId: placeId || undefined,
          address: {
            street:    resolvedAddress.street,
            city:      resolvedAddress.city,
            district:  resolvedAddress.district || undefined,
            postalCode: resolvedAddress.postalCode || undefined,
            latitude:  resolvedAddress.latitude,
            longitude: resolvedAddress.longitude,
          },
        }),
      );

      // Hesabı oluştur (BUSINESS_OWNER). Doğrulama öncelikle kullanıcının
      // kendi WhatsApp numarasına, teslim edilemezse e-posta adresine gider.
      await api.post('/api/auth/register', {
        firstName: accountData.firstName,
        lastName:  accountData.lastName,
        email:     accountData.email,
        password:  accountData.password,
        phone:     `+90${accountData.ownerPhone.replace(/\D/g, '').slice(-10)}`,
        role:      'BUSINESS_OWNER',
        termsAccepted: true,
        termsVersion: LEGAL.versions.businessMembership,
      });

      // 3. Doğrulama sayfasına yönlendir (kod gir → otomatik giriş → işletme oluşturulur)
      router.push(`/verify-email?email=${encodeURIComponent(accountData.email)}&next=business`);
    } catch (e: any) {
      const detailMsg = e.response?.data?.details?.[0]?.message;
      const msg = detailMsg ?? e.response?.data?.message ?? e.response?.data?.error ?? 'Kayıt başarısız';
      if (e.response?.status === 409 && accountData) {
        // Aynı kişi doğrulama ekranını kapattıysa şifresi mevcut hesapla
        // eşleşir. Login'in 403/UNVERIFIED cevabı kimliği güvenle doğrular;
        // farklı e-posta/şifreyle kayıtlı bir numara bu yoldan kurtarılamaz.
        try {
          await api.post('/api/auth/login', {
            email: accountData.email,
            password: accountData.password,
          });
          setApiError('Bu hesap zaten doğrulanmış. Giriş yaparak devam et.');
        } catch (loginError: any) {
          const loginStatus = loginError?.response?.status;
          const loginMessage = String(loginError?.response?.data?.message ?? '');
          if (loginStatus === 403 && loginMessage.toLocaleLowerCase('tr').includes('doğrulanmamış')) {
            await api.post('/api/auth/resend-verification', { email: accountData.email });
            router.push(`/verify-email?email=${encodeURIComponent(accountData.email)}&next=business`);
            return;
          }
          setApiError('Bu e-posta veya telefon başka bir hesapta kayıtlı. Mevcut hesabınla giriş yap.');
        }
      } else {
        setApiError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {step === 1 ? (
        <>
          <h1 className="text-3xl font-bold mb-1">İşletme Hesabı</h1>
          <p className="text-ink-dim mb-6 text-sm">Hesap + işletmeni birlikte oluştur.</p>
        </>
      ) : (
        <div className="mb-6">
          <button
            onClick={() => setStep(1)}
            className="flex items-center gap-1 text-sm text-ink-dim hover:text-ink mb-4"
          >
            <ChevronLeft size={16} /> Geri
          </button>
          <h1 className="text-3xl font-bold mb-1">İşletme Bilgileri</h1>
          <p className="text-ink-dim text-sm">Google’dan otomatik doldur, düzenle.</p>
        </div>
      )}

      <StepDots step={step} />

      {apiError && (
        <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger mb-4">
          {apiError}
        </div>
      )}

      {/* ── STEP 1 ── */}
      {step === 1 && (
        <form onSubmit={handleStep1} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ad" placeholder="Adınız" {...register('firstName')} error={errors.firstName?.message} />
            <Input label="Soyad" placeholder="Soyadınız" {...register('lastName')} error={errors.lastName?.message} />
          </div>
          <Input label="E-posta" type="email" placeholder="ornek@email.com" autoComplete="email" {...register('email')} error={errors.email?.message} />
          <div>
            <Input
              label="Cep Telefonu *"
              type="tel"
              placeholder="5XX XXX XX XX"
              autoComplete="tel"
              required
              {...register('ownerPhone')}
              error={errors.ownerPhone?.message}
            />
            <p className="mt-1 text-xs text-ink-dim">
              Doğrulama kodunu önce bu numaraya WhatsApp ile göndereceğiz.
            </p>
          </div>
          <div>
            <Input label="Şifre" type="password" placeholder="••••••••" autoComplete="new-password" {...register('password')} error={errors.password?.message} />
            <PasswordStrength pw={password} />
          </div>
          <Input label="Şifre tekrar" type="password" placeholder="••••••••" autoComplete="new-password" {...register('passwordConfirm')} error={errors.passwordConfirm?.message} />
          <Button type="submit" fullWidth size="lg" className="mt-2">
            İleri
          </Button>
        </form>
      )}

      {/* ── STEP 2 ── */}
      {step === 2 && (
        <div className="space-y-4">
          {/* İşletme adı + autocomplete */}
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">İşletme Adı</label>
            <div className={cn(
              'flex items-center gap-2 h-11 px-3 rounded-lg border bg-white',
              bizErrors.name ? 'border-danger' : 'border-border-soft focus-within:border-primary',
            )}>
              <Search size={15} className="text-ink-dim shrink-0" />
              <input
                type="text"
                className="flex-1 bg-transparent outline-none text-sm"
                placeholder="İşletme adını yazın, listeden seçin"
                value={searchInput}
                onChange={(e) => (manualAddress ? setSearchInput(e.target.value) : handleSearch(e.target.value))}
                autoComplete="off"
              />
              {loadingSearch && (
                <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
              )}
            </div>
            {bizErrors.name && <p className="text-xs text-danger mt-1">{bizErrors.name}</p>}

            {/* Autocomplete dropdown */}
            {!manualAddress && showPredictions && predictions.length > 0 && (
              <div className="mt-1 border border-border-soft rounded-lg overflow-hidden shadow-card bg-white z-10 relative">
                {predictions.map((p, i) => (
                  <button
                    key={p.place_id}
                    type="button"
                    onClick={() => void handleSelectPlace(p)}
                    className={cn(
                      'w-full text-left px-3 py-3 hover:bg-surface-low transition-colors flex items-start gap-2',
                      i > 0 && 'border-t border-border-soft',
                    )}
                  >
                    <MapPin size={13} className="text-primary shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{p.structured_formatting.main_text}</p>
                      <p className="text-xs text-ink-dim truncate">{p.structured_formatting.secondary_text}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Confirmed badge */}
            {placeConfirmed && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-success bg-emerald-50 px-2.5 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-success block shrink-0" />
                Google’dan otomatik dolduruldu
              </div>
            )}

            {/* Konum bulunamazsa: manuel adres */}
            {!manualAddress && (
              <button
                type="button"
                onClick={() => { setManualAddress(true); setShowPredictions(false); setPlaceId(''); }}
                className="mt-2 text-xs font-medium text-primary hover:text-primary-700"
              >
                {placeConfirmed && (!address.latitude || !address.longitude)
                  ? 'Konum tam çekilemedi — adresi veya pini düzelt'
                  : 'İşletmeni bulamadın mı? Adresi elle gir'}
              </button>
            )}

            {manualAddress && (
              <div className="mt-3 space-y-2.5 p-3 rounded-lg border border-border-soft bg-surface-low/40">
                <p className="text-xs text-ink-dim">
                  Adresi elle gir. Haritadaki kesin konumu daha sonra panelden ayarlayabilirsin.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="İl (örn. İstanbul)"
                    value={address.city}
                    onChange={(e) => setAddress((a) => ({ ...a, city: e.target.value }))}
                    className="h-10 px-3 rounded-lg border border-border-soft text-sm bg-white focus:outline-none focus:border-primary"
                  />
                  <input
                    placeholder="İlçe (örn. Kadıköy)"
                    value={address.district}
                    onChange={(e) => setAddress((a) => ({ ...a, district: e.target.value }))}
                    className="h-10 px-3 rounded-lg border border-border-soft text-sm bg-white focus:outline-none focus:border-primary"
                  />
                </div>
                <input
                  placeholder="Açık adres (cadde, sokak, no)"
                  value={address.street}
                  onChange={(e) => setAddress((a) => ({ ...a, street: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm bg-white focus:outline-none focus:border-primary"
                />
                <input
                  placeholder="Posta kodu"
                  value={address.postalCode}
                  onChange={(e) => setAddress((a) => ({ ...a, postalCode: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm bg-white focus:outline-none focus:border-primary"
                />
                {bizErrors.city && <p className="text-xs text-danger">{bizErrors.city}</p>}
                {bizErrors.street && <p className="text-xs text-danger">{bizErrors.street}</p>}
                <button
                  type="button"
                  onClick={() => { setManualAddress(false); setAddress(emptyAddress); }}
                  className="text-xs text-ink-dim hover:text-primary"
                >
                  Vazgeç, Google’dan ara
                </button>
              </div>
            )}
          </div>

          {/* Kategori */}
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Kategori</label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCatDropdown((v) => !v)}
                className={cn(
                  'w-full h-11 px-3 rounded-lg border text-sm text-left flex items-center justify-between bg-white',
                  bizErrors.category ? 'border-danger' : 'border-border-soft hover:border-primary/40',
                  categoryId ? 'text-ink' : 'text-ink-dim',
                )}
              >
                {categoryName || 'Kategori seçin...'}
                <ChevronDown size={15} className="text-ink-dim shrink-0" />
              </button>
              {showCatDropdown && categories.length > 0 && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowCatDropdown(false)} />
                  <div className="absolute top-12 left-0 right-0 z-20 bg-white border border-border-soft rounded-lg shadow-lift max-h-52 overflow-y-auto">
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => { setCategoryId(c.id); setCategoryName(c.name); setShowCatDropdown(false); }}
                        className={cn(
                          'w-full text-left px-3 py-2.5 text-sm hover:bg-surface-low transition-colors',
                          categoryId === c.id && 'text-primary font-medium',
                        )}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            {bizErrors.category && <p className="text-xs text-danger mt-1">{bizErrors.category}</p>}
          </div>

          {/* Telefon */}
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">İşletme Telefonu</label>
            <div className={cn(
              'flex items-center gap-2 h-11 px-3 rounded-lg border bg-white',
              bizErrors.phone ? 'border-danger' : 'border-border-soft focus-within:border-primary',
            )}>
              <span className="text-sm text-ink-dim font-medium shrink-0">+90</span>
              <div className="w-px h-4 bg-border-soft shrink-0" />
              <input
                type="tel"
                className="flex-1 bg-transparent outline-none text-sm"
                placeholder="5XX XXX XX XX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            {bizErrors.phone && <p className="text-xs text-danger mt-1">{bizErrors.phone}</p>}
          </div>

          {/* Website */}
          <Input
            label="Website (isteğe bağlı)"
            type="url"
            placeholder="https://..."
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />

          {/* Adres kartı */}
          {(address.street || address.city) && (
            <div className="bg-primary-50 border border-primary/20 rounded-xl p-3 space-y-1">
              <p className="text-[10px] font-semibold text-primary uppercase tracking-widest">Konum</p>
              {address.street && <p className="text-sm text-ink">{address.street}</p>}
              {(address.district || address.city) && (
                <p className="text-sm text-ink-mid">
                  {[address.district, address.city].filter(Boolean).join(', ')}
                </p>
              )}
              {address.latitude != null && address.longitude != null ? (
                <p className="text-xs text-ink-dim">{address.latitude.toFixed(5)}, {address.longitude.toFixed(5)}</p>
              ) : (
                <p className="text-xs text-warning">Koordinat henüz bulunamadı; sahte konum atanmayacak.</p>
              )}
            </div>
          )}

          <LegalConsent
            business
            checked={consent}
            onChange={(v) => {
              setConsent(v);
              if (v) setBizErrors((prev) => { const rest = { ...prev }; delete rest.consent; return rest; });
            }}
            error={bizErrors.consent}
          />

          <Button onClick={() => void handleStep2()} loading={submitting} fullWidth size="lg" className="mt-2">
            Kaydol
          </Button>
        </div>
      )}

      <p className="mt-6 text-center text-sm text-ink-dim">
        Zaten hesabın var mı?{' '}
        <Link href="/login" className="text-primary font-medium hover:underline">
          Giriş yap
        </Link>
      </p>
    </div>
  );
}
