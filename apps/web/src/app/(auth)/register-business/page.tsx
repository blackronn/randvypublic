'use client';
/**
 * İşletme Kaydı — 5 adımlı kurulum
 *
 *  1. Hesap bilgileri + KVKK aydınlatma metni ve işletme üyelik sözleşmesi onayı
 *  2. Doğrulama kodu (doğrulama başarılı olunca oturum otomatik açılır)
 *  3. İşletme adı — Google Places araması adresi de doldurur
 *  4. Kategori seçimi (fotoğraflı)
 *  5. İletişim bilgileri ve açıklama → işletme oluşturulur
 *
 * Hesap 1. adımın sonunda açılır; işletme ise ancak doğrulama bitip oturum
 * açıldıktan sonra oluşturulur, çünkü `POST /api/businesses` kimlik doğrulama
 * ister. Bu sıralama sayesinde doğrulanmamış hesapla yarım işletme kaydı oluşmaz.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MapPin, ChevronLeft, Check } from '@/components/icons';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { LegalConsent } from '@/components/auth/LegalConsent';
import { LEGAL } from '@/lib/legal-info';
import { useVerifyEmail } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/auth.store';
import { categoryImage } from '@/lib/category-images';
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
type Step = 1 | 2 | 3 | 4 | 5;

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: { main_text: string; secondary_text: string };
}

interface AddressState {
  street: string; city: string; district: string; postalCode: string;
  latitude: number | null; longitude: number | null;
}

interface CategoryOption {
  id: string;
  name: string;
  slug?: string | null;
  iconUrl?: string | null;
}

const emptyAddress: AddressState = { street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null };
const RESEND_COOLDOWN = 60;
const TOTAL_STEPS = 5;

// ── Password strength ─────────────────────────────────────────────────────────

function PasswordStrength({ pw }: { pw: string }) {
  const checks = [pw.length >= 8, /[A-Z]/.test(pw), /[a-z]/.test(pw), /[0-9]/.test(pw)];
  const score = checks.filter(Boolean).length;
  if (!pw) return null;
  const colors = ['bg-danger', 'bg-warning', 'bg-warning', 'bg-success', 'bg-success'];
  const labels = ['', 'Zayıf', 'Orta', 'İyi', 'Güçlü'];
  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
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

function StepDots({ step }: { step: Step }) {
  return (
    <div className="flex items-center justify-center gap-1.5 mb-8">
      {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((n) => (
        <div
          key={n}
          className={cn(
            'h-2 rounded-full transition-all',
            n === step ? 'w-6 bg-primary' : n < step ? 'w-2 bg-primary' : 'w-2 bg-border-soft',
          )}
        />
      ))}
    </div>
  );
}

/** Girilen numarayi "+90 5XX XXX XX XX" bicimine getirir. */
function formatOwnerPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(-10);
  if (d.length < 10) return raw.trim();
  return `+90 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function RegisterBusinessPage() {
  const router = useRouter();
  const verifyEmail = useVerifyEmail();
  const user = useAuthStore((s) => s.user);

  const [step, setStep] = useState<Step>(1);
  const [accountData, setAccountData] = useState<AccountForm | null>(null);
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Adım 2 — doğrulama
  const [otp, setOtp] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  // Adım 3 — işletme adı + adres (Google Places)
  const [searchInput, setSearchInput] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [placeId, setPlaceId] = useState('');
  const [address, setAddress] = useState<AddressState>(emptyAddress);
  const [manualAddress, setManualAddress] = useState(false);

  // Adım 4 — kategori
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState('');

  // Adım 5 — iletişim
  const [phone, setPhone] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');

  const [consent, setConsent] = useState(false);
  const [bizErrors, setBizErrors] = useState<Record<string, string>>({});
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { register, handleSubmit, watch, formState: { errors } } = useForm<AccountForm>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      firstName: '', lastName: '', email: '', ownerPhone: '', password: '', passwordConfirm: '',
    },
    mode: 'onChange',
  });
  const password = watch('password');

  // Kategoriler — alt kategoriler de düzleştirilerek listelenir.
  useEffect(() => {
    api.get('/api/categories')
      .then((r) => {
        const cats = (r.data?.data ?? []) as (CategoryOption & { children?: CategoryOption[] })[];
        setCategories(cats.flatMap((c) => [
          { id: c.id, name: c.name, slug: c.slug, iconUrl: c.iconUrl },
          ...(c.children ?? []),
        ]));
      })
      .catch(() => {});
  }, []);

  /**
   * Oturum açıkken bu sayfaya gelinirse hesap adımları atlanır.
   *
   * Kullanıcı doğrulama kodunu yazmak yerine e-postadaki linke tıklarsa
   * `/verify-email` sayfasında doğrulanıp giriş yapmış olarak buraya döner;
   * o durumda baştan başlatmak yerine işletme adımından devam ettirilir.
   * Zaten işletmesi olan biri ise panele gönderilir.
   */
  useEffect(() => {
    if (!user) return;
    api.get('/api/auth/me')
      .then((r) => {
        if (r.data?.data?.ownedBusiness) router.replace('/business-panel');
        // Isletmen (2) adimindan girer; 3 artik kategori. Eski numara 5
        // adima gecilirken guncellenmemisti ve isletme adi hic sorulmuyordu.
        else setStep((current) => (current === 1 ? 2 : current));
      })
      .catch(() => setStep((current) => (current === 1 ? 2 : current)));
    // Yalnızca ilk yüklemede; adım değişimleri bu kontrolü tetiklememeli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setInterval(() => setResendCountdown((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendCountdown]);

  // ── Google Places ──────────────────────────────────────────────────────────
  const handleSearch = useCallback((text: string) => {
    setSearchInput(text);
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
        city, district, postalCode: '',
        latitude: d.geometry?.location?.lat || null,
        longitude: d.geometry?.location?.lng || null,
      });
      // Google'dan gelen iletişim bilgileri son adıma ön dolgu olur.
      if (d.formatted_phone_number && !phone) setPhone(d.formatted_phone_number.replace(/\s/g, ''));
      if (d.website && !website) setWebsite(d.website);
    } catch { /* adres elle düzenlenebilir */ }
  };

  // ── Adım 1: hesap ──────────────────────────────────────────────────────────
  // ── Adım 1: hesap bilgileri (kayıt henüz yapılmaz) ─────────────────────────
  const submitAccount = handleSubmit((data) => {
    if (!consent) {
      setBizErrors({ consent: 'Devam etmek için yasal metinleri onaylamanız gerekir.' });
      return;
    }
    setApiError('');
    setBizErrors({});
    setAccountData(data);
    setStep(2);
  });

  /**
   * Son adım: hesabı oluşturur ve doğrulama koduna geçer.
   *
   * Kayıt ve doğrulama bilerek en sona bırakıldı. Baştan yapıldığında kurulum
   * yarıda kalırsa ortada doğrulanmamış bir hesap kalıyordu; ayrıca telefon
   * veya e-posta çakışması, kullanıcı hiçbir işletme bilgisi girmeden hata
   * olarak dönüyordu.
   */
  const startVerification = async () => {
    if (!validateContact()) return;
    // Giris yapmis kullanicinin olusturulacak hesabi ve dogrulanacak kodu yok:
    // iletisim son adimdir, isletme dogrudan olusturulur. Onceden `!accountData`
    // ile SESSIZCE cikiyordu — dugme hicbir sey yapmiyor, hata da gostermiyordu.
    if (user && !accountData) {
      setApiError('');
      setSubmitting(true);
      await createBusiness();
      return;
    }
    if (!accountData) return;
    setApiError('');
    setSubmitting(true);
    try {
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
      setResendCountdown(RESEND_COOLDOWN);
      setStep(5);
    } catch (e: any) {
      if (e.response?.status === 409) {
        try {
          await api.post('/api/auth/login', { email: accountData.email, password: accountData.password });
          setApiError('Bu hesap zaten doğrulanmış. Giriş yaparak devam edebilirsin.');
        } catch (loginError: any) {
          const message = String(loginError?.response?.data?.message ?? '');
          if (loginError?.response?.status === 403 && message.toLocaleLowerCase('tr').includes('doğrulanmamış')) {
            await api.post('/api/auth/resend-verification', { email: accountData.email });
            setResendCountdown(RESEND_COOLDOWN);
            setStep(5);
            return;
          }
          // Hesap var ama sifre tutmuyor: dogrulanmis mi bilemiyoruz. Kodu yine de
          // gonderip dogrulama adimina geciyoruz — kod yalnizca e-postanin/telefonun
          // sahibine ulasir ve dogrulama oturumu kendisi acar, sifreye gerek kalmaz.
          try {
            await api.post('/api/auth/resend-verification', { email: accountData.email });
            setApiError('Bu e-posta zaten kayıtlı. Sahibiysen gönderdiğimiz kodla devam edebilirsin.');
            setResendCountdown(RESEND_COOLDOWN);
            setStep(5);
          } catch {
            setApiError('Bu e-posta veya telefon başka bir hesapta kayıtlı. Mevcut hesabınla giriş yap.');
          }
        }
      } else {
        const detail = e.response?.data?.details?.[0]?.message;
        setApiError(detail ?? e.response?.data?.message ?? e.response?.data?.error ?? 'Kayıt başarısız');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Adım 2: doğrulama ──────────────────────────────────────────────────────
  const submitOtp = async () => {
    if (!accountData || otp.trim().length < 4) return;
    setApiError('');
    setSubmitting(true);
    try {
      // Doğrulama token döndürür ve oturumu açar; sonraki adımlar bu oturumu kullanır.
      // Doğrulama oturumu açar; işletme hemen ardından bu oturumla oluşturulur.
      await verifyEmail.mutateAsync({ token: otp.trim(), email: accountData.email });
      await createBusiness();
    } catch (e: any) {
      setApiError(e?.response?.data?.message ?? 'Doğrulama başarısız. Kodu kontrol et.');
    } finally {
      setSubmitting(false);
    }
  };

  const resendCode = async () => {
    if (!accountData || resendCountdown > 0) return;
    setResendMessage('');
    try {
      const response = await api.post('/api/auth/resend-verification', { email: accountData.email });
      setResendMessage(
        response.data?.data?.message
          ?? 'Yeni doğrulama kodunu WhatsApp ile, ulaştırılamazsa e-posta ile gönderdik.',
      );
      setResendCountdown(RESEND_COOLDOWN);
    } catch (e: any) {
      setResendMessage(e?.response?.data?.message ?? 'Kod yeniden gönderilemedi. Tekrar dene.');
    }
  };

  // ── Adım 3: işletme adı ────────────────────────────────────────────────────
  const submitName = () => {
    const errs: Record<string, string> = {};
    if (!searchInput.trim()) errs.name = 'İşletme adı gerekli';
    else if (!manualAddress && !placeId) errs.name = 'Listeden bir işletme seçin veya adresi elle girin';
    if (manualAddress && !address.city.trim()) errs.city = 'İl gerekli';
    if (manualAddress && !address.street.trim()) errs.street = 'Açık adres gerekli';
    setBizErrors(errs);
    if (Object.keys(errs).length === 0) setStep(3);
  };

  // ── Adım 5: işletmeyi oluştur ──────────────────────────────────────────────
  /** İletişim alanlarının kontrolü — kayıt isteğinden önce çalışır. */
  const validateContact = () => {
    const errs: Record<string, string> = {};
    if (!phone.replace(/\D/g, '') || phone.replace(/\D/g, '').length < 10)
      errs.phone = 'Geçerli telefon numarası girin (10 hane)';
    if (businessEmail.trim() && !/^\S+@\S+\.\S+$/.test(businessEmail.trim()))
      errs.email = 'Geçerli bir e-posta girin';
    setBizErrors(errs);
    return Object.keys(errs).length === 0;
  };

  /** Doğrulama tamamlandıktan sonra işletmeyi oluşturur. */
  const createBusiness = async () => {
    try {
      let resolved = address;
      if ((!address.latitude || !address.longitude) && address.city && address.street) {
        try {
          const text = [address.street, address.district, address.city, address.postalCode, 'Türkiye']
            .filter(Boolean).join(', ');
          const geocode: any = await api.get(`/api/places/geocode?address=${encodeURIComponent(text)}`);
          const coords = geocode.data?.data;
          if (coords?.latitude && coords?.longitude) {
            resolved = { ...address, latitude: coords.latitude, longitude: coords.longitude };
            setAddress(resolved);
          }
        } catch { /* Koordinatsız kayıt backend tarafından desteklenir. */ }
      }

      await api.post('/api/businesses', {
        name: searchInput.trim(),
        categoryId,
        phone: `+90${phone.replace(/\D/g, '').slice(-10)}`,
        email: businessEmail.trim() || undefined,
        website: website.trim() || undefined,
        description: description.trim() || undefined,
        googlePlaceId: placeId || undefined,
        address: {
          street: resolved.street,
          city: resolved.city,
          district: resolved.district || undefined,
          postalCode: resolved.postalCode || undefined,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        },
      });
      router.push('/business-panel');
    } catch (e: any) {
      const detail = e.response?.data?.details?.[0]?.message;
      setApiError(detail ?? e.response?.data?.message ?? 'İşletme oluşturulamadı');
    } finally {
      setSubmitting(false);
    }
  };

  const TITLES: Record<Step, { title: string; subtitle: string }> = {
    1: { title: 'İşletme Hesabı', subtitle: 'Önce hesabını oluşturalım.' },
    2: { title: 'İşletme Adı', subtitle: 'Google’dan seç, adres otomatik dolsun.' },
    3: { title: 'Kategori', subtitle: 'İşletmen hangi alanda hizmet veriyor?' },
    4: { title: 'İletişim', subtitle: 'Müşterilerin sana nasıl ulaşacak?' },
    5: {
      title: 'Doğrulama',
      subtitle: accountData
        ? `${formatOwnerPhone(accountData.ownerPhone)} numarasına gönderdiğimiz kodu gir.`
        : 'Telefonuna gönderdiğimiz kodu gir.',
    },
  };

  return (
    <div>
      <div className="mb-6">
        {step > 2 && (
          <button
            onClick={() => setStep((s) => (s - 1) as Step)}
            className="flex items-center gap-1 text-sm text-ink-dim hover:text-ink mb-4"
          >
            <ChevronLeft size={16} /> Geri
          </button>
        )}
        <h1 className="text-3xl font-bold mb-1">{TITLES[step].title}</h1>
        <p className="text-ink-dim text-sm">{TITLES[step].subtitle}</p>
      </div>

      <StepDots step={step} />

      {apiError && (
        <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger mb-4">
          {apiError}
        </div>
      )}

      {/* ── ADIM 1: Hesap ── */}
      {step === 1 && (
        <form onSubmit={submitAccount} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ad" placeholder="Adınız" {...register('firstName')} error={errors.firstName?.message} />
            <Input label="Soyad" placeholder="Soyadınız" {...register('lastName')} error={errors.lastName?.message} />
          </div>
          <Input label="E-posta" type="email" placeholder="ornek@mail.com" {...register('email')} error={errors.email?.message} />
          <Input label="Cep Telefonu" type="tel" placeholder="5XX XXX XX XX" {...register('ownerPhone')} error={errors.ownerPhone?.message} />
          <div>
            <Input label="Şifre" type="password" placeholder="••••••••" {...register('password')} error={errors.password?.message} />
            <PasswordStrength pw={password} />
          </div>
          <Input label="Şifre Tekrar" type="password" placeholder="••••••••" {...register('passwordConfirm')} error={errors.passwordConfirm?.message} />

          <LegalConsent checked={consent} onChange={setConsent} error={bizErrors.consent} business />

          <Button type="submit" loading={submitting} fullWidth size="lg" className="mt-2">
            Devam Et
          </Button>
          <p className="text-center text-sm text-ink-dim">
            Zaten hesabın var mı?{' '}
            <Link href="/login" className="text-primary font-medium hover:underline">Giriş yap</Link>
          </p>
        </form>
      )}

      {/* ── ADIM 2: İşletme adı + adres ── */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="relative">
            <Input
              label="İşletme Adı"
              placeholder="İşletmeni ara..."
              value={searchInput}
              onChange={(e) => handleSearch(e.target.value)}
              error={bizErrors.name}
            />
            {loadingSearch && <p className="text-xs text-ink-dim mt-1">Aranıyor…</p>}
            {showPredictions && predictions.length > 0 && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-border-soft rounded-lg shadow-lg max-h-64 overflow-auto">
                {predictions.map((p) => (
                  <button
                    key={p.place_id}
                    type="button"
                    onClick={() => void handleSelectPlace(p)}
                    className="w-full text-left px-3 py-2.5 hover:bg-surface-low border-b border-border-soft last:border-0"
                  >
                    <p className="text-sm font-medium">{p.structured_formatting.main_text}</p>
                    <p className="text-xs text-ink-dim">{p.structured_formatting.secondary_text}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {placeId && address.street && (
            <div className="flex items-start gap-2 p-3 bg-surface-low rounded-lg text-sm">
              <MapPin size={16} className="mt-0.5 shrink-0 text-primary" />
              <span>{[address.street, address.district, address.city].filter(Boolean).join(', ')}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setManualAddress((v) => !v)}
            className="text-sm text-primary hover:underline"
          >
            {manualAddress ? 'Google ile ara' : 'İşletmemi bulamadım, adresi elle gireceğim'}
          </button>

          {manualAddress && (
            <div className="space-y-3">
              <Input label="Açık Adres" value={address.street} error={bizErrors.street}
                onChange={(e) => setAddress((a) => ({ ...a, street: e.target.value }))} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="İl" value={address.city} error={bizErrors.city}
                  onChange={(e) => setAddress((a) => ({ ...a, city: e.target.value }))} />
                <Input label="İlçe" value={address.district}
                  onChange={(e) => setAddress((a) => ({ ...a, district: e.target.value }))} />
              </div>
            </div>
          )}

          <Button onClick={submitName} fullWidth size="lg">Devam Et</Button>
        </div>
      )}

      {/* ── ADIM 3: Kategori (fotoğraflı) ── */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {categories.map((cat) => {
              const img = categoryImage(cat.slug, cat.iconUrl);
              const active = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={cn(
                    'relative overflow-hidden rounded-xl border-2 text-left transition-colors',
                    active ? 'border-primary' : 'border-border-soft hover:border-primary/40',
                  )}
                >
                  <div className="aspect-[4/3] bg-surface-low">
                    {img && (
                      // Kategori görselleri same-origin proxy'den gelir.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt={cat.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="text-sm font-medium">{cat.name}</span>
                    {active && <Check size={16} className="text-primary shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
          {categories.length === 0 && (
            <p className="text-sm text-ink-dim text-center py-8">Kategoriler yükleniyor…</p>
          )}
          <Button onClick={() => setStep(4)} disabled={!categoryId} fullWidth size="lg">
            Devam Et
          </Button>
        </div>
      )}

      {/* ── ADIM 4: İletişim + açıklama ── */}
      {step === 4 && (
        <div className="space-y-4">
          <Input
            label="İşletme Telefonu"
            type="tel"
            placeholder="5XX XXX XX XX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={bizErrors.phone}
          />
          <Input
            label="İşletme E-postası"
            type="email"
            placeholder="isletme@mail.com"
            value={businessEmail}
            onChange={(e) => setBusinessEmail(e.target.value)}
            error={bizErrors.email}
          />
          <Input
            label="Web Sitesi (opsiyonel)"
            placeholder="https://..."
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <div>
            <label className="block text-sm font-medium mb-1.5">İşletme Açıklaması</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="Müşterilerine işletmeni kısaca tanıt…"
              className="w-full rounded-lg border border-border-soft bg-white px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <Button onClick={() => void startVerification()} loading={submitting} fullWidth size="lg">
            Kaydı Tamamla
          </Button>
        </div>
      )}

      {/* ── ADIM 5: Doğrulama ── */}
      {step === 5 && (
        <div className="space-y-4">
          <Input
            label="Doğrulama Kodu"
            inputMode="numeric"
            placeholder="000000"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
          <Button onClick={() => void submitOtp()} loading={submitting} disabled={otp.length < 4} fullWidth size="lg">
            Doğrula ve İşletmeyi Oluştur
          </Button>
          {resendMessage && <p className="text-xs text-ink-dim text-center">{resendMessage}</p>}
          <button
            type="button"
            onClick={() => void resendCode()}
            disabled={resendCountdown > 0}
            className="w-full text-sm text-primary hover:underline disabled:text-ink-dim disabled:no-underline"
          >
            {resendCountdown > 0 ? `Tekrar gönder (${resendCountdown}s)` : 'Kodu tekrar gönder'}
          </button>
        </div>
      )}
    </div>
  );
}
