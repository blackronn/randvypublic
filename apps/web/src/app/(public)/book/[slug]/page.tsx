'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Check, Calendar, ChevronDown, Clock, User as UserIcon } from '@/components/icons';
import { useBusiness, useAvailability } from '@/hooks/useBusinesses';
import { useCreateAppointment } from '@/hooks/useAppointments';
import { useBookingStore } from '@/stores/booking.store';
import { useAuthStore } from '@/stores/auth.store';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPriceRange, formatDuration, cn } from '@/lib/utils';
import { getBookingEntryMode } from '@/lib/booking-entry';
import { SectionTabs } from '@/components/business/SectionTabs';
import {
  ALL_SECTIONS_KEY,
  buildSectionTabs,
  filterBySection,
  groupByCategory,
  groupBySection,
  NO_SECTION_KEY,
  resolveActiveKey,
  type CategoryGroup,
} from '@/lib/service-sections';
import {
  combineIstanbulDateTime,
  formatIstanbulDate,
  formatIstanbulTime,
  formatLocalDate,
} from '@/lib/local-date';
import type { BusinessSection, BusinessService, BusinessStaff } from '@/types';

type Step = 'service' | 'staff' | 'datetime' | 'confirm';

/**
 * Kupon onizleme yaniti. Sunucu gecersiz kupon icin de 200 doner:
 * yanlis yazilmis kod bir hata degil, sebebi satir ici gosterilir.
 */
type CouponPreview =
  | { valid: true; code: string; discount: number; eligibleTotal: number }
  | { valid: false; reason: string };

/**
 * Kupon kodunu sunucuyla ayni sekilde normallestirir: kirp, BUYUK HARFe cevir,
 * bosluklari at.
 *
 * DIKKAT: Turkce yerel ayar KULLANILMAZ. toLocaleUpperCase('tr') "i" harfini
 * "İ" yapar ve kod sunucudaki kayitla tutmaz.
 */
function normalizeCouponCode(raw: string): string {
  return raw
    .trim()
    // Telefon klavyesi otomatik buyuk harfte 'i' yerine 'İ' uretebilir ve ASCII
    // toUpperCase bunu GERI KATLAYAMAZ ('İ'.toUpperCase() === 'İ'). Katlamazsak
    // musteri gecerli kodu yazip "gecersiz" cevabi alir. Sunucudaki
    // normalizeCouponCode ile birebir ayni kural.
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .toUpperCase()
    .replace(/\s+/g, '');
}

/** Kurus -> ekranda TL. Tam sayida ondalik gosterilmez. */
function formatKurusAsTl(kurus: number): string {
  const tl = kurus / 100;
  return Number.isInteger(tl) ? String(tl) : tl.toFixed(2);
}

/** Girilen yerel telefon numarasını (+90 için) 5XX XXX XX XX biçimine getirir. */
function formatLocalPhone(raw: string, countryCode: string = '+90'): string {
  const ccDigits = countryCode.replace(/\D/g, '');
  if (ccDigits !== '90') {
    return raw;
  }
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length > 10) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length <= 8) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8)}`;
}

function normalizeGuestPhone(phone: string, countryCode: string = '+90'): string | null {
  const trimmed = phone.trim();
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 10 ? `+${digits}` : null;
  }

  const ccDigits = countryCode.replace(/\D/g, '') || '90';
  let localDigits = trimmed.replace(/\D/g, '');

  if (ccDigits === '90') {
    if (localDigits.startsWith('0')) {
      localDigits = localDigits.slice(1);
    }
    if (localDigits.startsWith('90') && localDigits.length === 12) {
      localDigits = localDigits.slice(2);
    }
    if (localDigits.length !== 10) return null;
    return `+90${localDigits}`;
  }

  if (localDigits.startsWith('0')) {
    localDigits = localDigits.slice(1);
  }
  const fullDigits = `${ccDigits}${localDigits}`;
  if (fullDigits.length < 8 || fullDigits.length > 15) return null;
  return `+${fullDigits}`;
}

export default function BookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServiceId = searchParams.get('serviceId');
  const entryMode = getBookingEntryMode(initialServiceId);

  const { user } = useAuthStore();
  const { data: business, isLoading } = useBusiness(slug);
  const booking = useBookingStore();
  const create = useCreateAppointment();

  const [step, setStep] = useState<Step>('service');
  const [error, setError] = useState<string | null>(null);
  const [timeNotice, setTimeNotice] = useState<string | null>(null);
  const [extraServiceIds, setExtraServiceIds] = useState<string[]>([]);

  // Kupon — randevu aninda para tahsil edilmedigi icin burada indirim UYGULANMAZ,
  // hak da dusmez. Girilen kod yalnizca kasaya tasinan bir niyettir.
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Misafir checkout state
  const [guestMode, setGuestMode] = useState(true);
  const [guestFullName, setGuestFullName] = useState('');
  const [guestCountryCode, setGuestCountryCode] = useState('+90');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestOtp, setGuestOtp] = useState('');
  const [guestVerificationId, setGuestVerificationId] = useState<string | null>(null);
  // Dogrulama istegiyle birlikte GERCEKTEN giden kod. Kilit metni buna
  // bakar: gecersiz kodda veya ag hatasinda govdeye kod hic girmemis
  // olabilir, o durumda "gonderildi" demek yanlis beklenti yaratirdi.
  const [sentCouponCode, setSentCouponCode] = useState<string | null>(null);
  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleSendEmailOtp = async (email: string) => {
    if (!guestVerificationId) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Geçerli bir e-posta adresi girin');
      return;
    }
    setEmailLoading(true);
    setEmailError(null);
    try {
      const { data } = await api.post('/api/appointments/guest/resend-email-otp', {
        verificationId: guestVerificationId,
        email: trimmed,
      });
      const sentEmail = data?.data?.email ?? trimmed;
      setEmailSentTo(sentEmail);
      setGuestEmail(sentEmail);
    } catch (err: any) {
      setEmailError(err.response?.data?.message ?? err.response?.data?.error ?? 'E-posta kodu gönderilemedi');
    } finally {
      setEmailLoading(false);
    }
  };

  // Misafir randevu başarı ekranı (giriş yapmadan alındığında onay göster)
  const [done, setDone] = useState<null | {
    serviceName: string;
    staffName: string;
    startTime: string;
    businessName: string;
    phone: string;
    hasEmail: boolean;
  }>(null);

  useEffect(() => {
    if (entryMode === 'fresh' && business) {
      booking.startBooking({
        businessId: business.id,
        businessSlug: business.slug,
        businessName: business.name,
      });
      setStep(business.staffFirstBooking ? 'staff' : 'service');
      return;
    }
    if (initialServiceId && business?.services && !booking.service) {
      const s = business.services.find((x) => x.id === initialServiceId);
      if (s) {
        booking.set({
          service: s,
          businessId: business.id,
          businessSlug: business.slug,
          businessName: business.name,
        });
        setStep('staff');
      }
    } else if (booking.service && step === 'service') {
      setStep('staff');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialServiceId, entryMode, business, router]);

  useEffect(() => {
    setExtraServiceIds([]);
  }, [booking.service?.id, booking.staff?.id]);

  const selectedServices = useMemo(() => {
    if (!business || !booking.service) return [];
    const ids = [booking.service.id, ...extraServiceIds];
    return ids
      .map((id) => (business.services ?? []).find((service) => service.id === id))
      .filter(Boolean) as BusinessService[];
  }, [business, booking.service, extraServiceIds]);

  const selectedServiceKey = selectedServices.map((service) => service.id).join(',');

  // Kupon kisitlari secili hizmetlere gore degerlendiriliyor: liste degisince
  // eldeki onizleme gecersiz kalir, kod yeniden sorulmali.
  useEffect(() => {
    setCouponPreview(null);
    setCouponError(null);
  }, [selectedServiceKey]);

  const addableServices = useMemo(() => {
    if (!business || !booking.service || !booking.staff) return [];
    const staffServiceIds = new Set((booking.staff.services ?? []).map((service) => service.id));
    return (business.services ?? []).filter((service) => staffServiceIds.has(service.id));
  }, [business, booking.service, booking.staff]);

  const totals = useMemo(() => {
    const totalDuration = selectedServices.reduce((sum, service) => sum + service.durationMinutes, 0);
    const minPrice = selectedServices.reduce((sum, service) => sum + service.price, 0);
    const maxPrice = selectedServices.reduce((sum, service) => sum + (service.maxPrice ?? service.price), 0);
    const originalMinPrice = selectedServices.reduce((sum, service) => sum + (service.originalPrice ?? service.price), 0);
    const originalMaxPrice = selectedServices.reduce((sum, service) => sum + (service.originalMaxPrice ?? service.originalPrice ?? service.maxPrice ?? service.price), 0);
    // Fiyati gizli hizmet secildiyse toplam gosterilmez ("Fiyat işletmede
    // belirlenecek"); gizli hizmetler toplama zaten 0 katar.
    const hasHiddenPrice = selectedServices.some((service) => service.isPriceHidden);
    return { totalDuration, minPrice, maxPrice, originalMinPrice, originalMaxPrice, hasDiscount: originalMinPrice > minPrice, hasHiddenPrice };
  }, [selectedServices]);

  if (isLoading || !business) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <Skeleton className="h-8 w-40 mb-6" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  // ── Başarı ekranı (misafir randevu alındıktan sonra) ──────────────────────
  if (done) {
    const dt = new Date(done.startTime);
    const rows: [string, string][] = [
      ['İşletme', done.businessName],
      ['Hizmet', done.serviceName],
      ['Personel', done.staffName],
      ['Tarih', formatIstanbulDate(dt, { weekday: 'long', day: '2-digit', month: 'long' })],
      ['Saat', formatIstanbulTime(dt)],
    ];
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-primary/10 grid place-items-center motion-safe:animate-fade-in">
          <Check size={42} className="text-primary" strokeWidth={3} />
        </div>
        <h1 className="text-2xl font-bold mb-2">Randevunuz alındı!</h1>
        <p className="text-ink-mid leading-relaxed mb-1">
          Randevu bilgileriniz <strong className="text-ink">{done.phone}</strong> numarasina WhatsApp ile
          gonderilecek.
        </p>
        {done.hasEmail && (
          <p className="text-ink-dim text-sm mb-1">E-posta adresine de bilgilendirme gönderilecek.</p>
        )}
        <p className="text-ink-dim text-sm mb-7">İşletme randevunu onayladığında ayrıca haber alırsın.</p>

        <div className="bg-white rounded-2xl border border-border-soft p-5 text-left mb-8 divide-y divide-border-soft">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm">
              <span className="text-ink-dim shrink-0">{k}</span>
              <span className="font-medium text-ink text-right">{v}</span>
            </div>
          ))}
        </div>

        <Link href={`/salon/${slug}`}>
          <Button fullWidth size="lg">Salon sayfasına dön</Button>
        </Link>
        <Link href="/" className="block mt-4 text-sm text-ink-dim hover:text-primary">
          Ana sayfaya dön
        </Link>
      </div>
    );
  }

  /**
   * Personel-once akis: isletme acmissa ve link belirli bir hizmetle
   * (?serviceId=) gelmediyse once personel, sonra o personelin hizmetleri.
   * Hizmetli linkte musteri hizmeti zaten secmistir; akis eskisi gibi kalir.
   */
  const staffFirst = !!business.staffFirstBooking && entryMode === 'fresh';

  const eligibleStaff = (business.staff ?? []).filter((s) => {
    // Hic hizmeti olmayan personelden randevu alinamaz; listede durmasin.
    if (staffFirst) return (s.services ?? []).length > 0;
    if (!booking.service) return true;
    return (s.services ?? []).some((x) => x.id === booking.service!.id);
  });

  /**
   * Personel-once akista hizmet listesi: secili personelin verdigi hizmetler.
   * Kampanya fiyati ve bolum bilgisi business.services'te oldugu icin oradan
   * suzulur (personelin kendi listesi yalnizca kimlik icin kullanilir).
   */
  const staffServices = staffFirst && booking.staff
    ? (business.services ?? []).filter((service) =>
        (booking.staff!.services ?? []).some((x) => x.id === service.id))
    : (business.services ?? []);

  const toggleExtraService = (serviceId: string) => {
    if (booking.service?.id === serviceId) return;
    setExtraServiceIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : prev.length >= 4
          ? prev
          : [...prev, serviceId],
    );
    if (step === 'confirm') {
      setTimeNotice('Ek hizmet değişti. Aynı başlangıç saati uygunsa seçili kalır; değilse yeni saat seçmelisin.');
      setStep('datetime');
    }
  };

  /**
   * Kuponu sunucuya sorar. Yazma yok, kilit yok, hak dusmez.
   * Ag hatasinda null doner — bu "gecersiz" demek DEGILDIR.
   */
  const requestCouponPreview = async (code: string): Promise<CouponPreview | null> => {
    try {
      const { data } = await api.post(`/api/businesses/${business.id}/coupons/preview`, {
        code,
        // Sunucu en fazla 5 hizmet kabul ediyor; ana hizmet + 4 ek hizmet.
        serviceIds: selectedServices.slice(0, 5).map((service) => service.id),
      });
      return (data?.data ?? null) as CouponPreview | null;
    } catch {
      return null;
    }
  };

  const applyCoupon = async () => {
    const code = normalizeCouponCode(couponCode);
    if (!code || couponChecking || selectedServices.length === 0) return;
    setCouponCode(code);
    setCouponChecking(true);
    setCouponError(null);
    const preview = await requestCouponPreview(code);
    if (preview) {
      setCouponPreview(preview);
    } else {
      setCouponError('Kupon kontrol edilemedi. Bağlantını kontrol edip tekrar dene.');
    }
    setCouponChecking(false);
  };

  /**
   * Randevu govdesine eklenecek kupon kodunu belirler.
   * - Gecerli dogrulandi     -> gonderilir
   * - GECERSIZ dogrulandi    -> GONDERILMEZ (sebep ekranda kalir)
   * - Yazildi ama sorulmadi  -> sessizce dusurmemek icin burada bir kez sorulur
   * - Sorulamadi (ag hatasi) -> gonderilmez; yalnizca dogrulanan kod tasinir
   *
   * Hicbir durumda randevu alinmasini engellemez.
   */
  const resolveCouponCodeForSubmit = async (): Promise<string | undefined> => {
    const typed = normalizeCouponCode(couponCode);
    if (!typed) return undefined;
    if (couponPreview) return couponPreview.valid ? couponPreview.code : undefined;

    setCouponChecking(true);
    const preview = await requestCouponPreview(typed);
    setCouponChecking(false);
    if (!preview) {
      // AG HATASI GECERSIZLIK DEGILDIR. Kod sunucuda yalnizca METIN olarak
      // saklaniyor ve son soz adisyonun; musterinin niyetini sessizce
      // dusurmektense tasiyip kasada dogrulatmak dogru. Mobil de boyle yapiyor.
      setCouponError('Kupon şu an kontrol edilemedi; kod randevuna eklendi, geçerliliği kasada görülecek.');
      return typed;
    }
    setCouponPreview(preview);
    return preview.valid ? preview.code : undefined;
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <Link href={`/salon/${slug}`} className="inline-flex items-center gap-1 text-sm text-ink-dim hover:text-primary mb-4 sm:mb-6">
        <ArrowLeft size={14} /> {business.name}’e dön
      </Link>

      <Stepper current={step} staffFirst={staffFirst} />

      {booking.service && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-semibold text-ink">{booking.service.name}</span>
          {!booking.service.isPriceHidden && (
            <>
              <span className="text-ink-dim">·</span>
              <span className="font-semibold text-primary">{formatPriceRange(booking.service.price, booking.service.maxPrice)}</span>
            </>
          )}
          {booking.staff && (
            <>
              <span className="text-ink-dim">·</span>
              <span className="text-ink-mid">{booking.staff.firstName} {booking.staff.lastName}</span>
            </>
          )}
        </div>
      )}
      {staffFirst && !booking.service && booking.staff && step === 'service' && (
        <div className="mt-3 text-sm">
          <span className="font-semibold text-ink">{booking.staff.firstName} {booking.staff.lastName}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-border-soft p-4 sm:p-6 mt-4 sm:mt-6">
        {step === 'service' && (
          <ServiceStep
            services={staffServices}
            sections={business.sections ?? NO_SECTIONS}
            selectedId={booking.service?.id}
            onBack={staffFirst ? () => setStep('staff') : undefined}
            onPick={(s) => {
              booking.set({
                service: s,
                businessId: business.id,
                businessSlug: business.slug,
                businessName: business.name,
              });
              setStep(staffFirst ? 'datetime' : 'staff');
            }}
          />
        )}

        {step === 'staff' && (
          <StaffStep
            staff={eligibleStaff}
            selectedId={booking.staff?.id}
            emptyText={staffFirst ? 'Şu an randevu alınabilecek personel yok.' : undefined}
            onBack={staffFirst ? undefined : () => setStep('service')}
            onPick={(s) => {
              if (staffFirst) {
                // Personel degisti: onceki secim bu kiside yoksa dusur.
                const keep = booking.service && (s.services ?? []).some((x) => x.id === booking.service!.id);
                booking.set({ staff: s, ...(keep ? {} : { service: null }), date: null, startTime: null });
                setStep('service');
                return;
              }
              booking.set({ staff: s });
              setStep('datetime');
            }}
          />
        )}

        {step === 'datetime' && booking.service && booking.staff && (
          <DateTimeStep
            businessId={business.id}
            serviceId={booking.service.id}
            serviceIds={selectedServices.map((service) => service.id)}
            staffId={booking.staff.id}
            selectedDate={booking.date}
            selectedTime={booking.startTime}
            notice={timeNotice}
            onBack={() => setStep(staffFirst ? 'service' : 'staff')}
            onPick={(date, isoStart) => {
              setTimeNotice(null);
              booking.set({ date, startTime: isoStart });
              setStep('confirm');
            }}
          />
        )}

        {step === 'confirm' && booking.service && booking.staff && booking.startTime && (
          <ConfirmStep
            business={business}
            service={booking.service}
            selectedServices={selectedServices}
            addableServices={addableServices}
            extraServiceIds={extraServiceIds}
            totals={totals}
            staff={booking.staff}
            startTime={booking.startTime}
            notes={booking.notes}
            onNotesChange={(v) => booking.set({ notes: v })}
            onToggleExtraService={toggleExtraService}
            couponCode={couponCode}
            couponPreview={couponPreview}
            couponChecking={couponChecking}
            couponError={couponError}
            onCouponChange={(value) => {
              setCouponCode(normalizeCouponCode(value));
              // Kod degisti: eldeki onizleme artik bu koda ait degil.
              setCouponPreview(null);
              setCouponError(null);
            }}
            onApplyCoupon={applyCoupon}
            onBack={() => setStep('datetime')}
            error={error}
            loading={create.isPending || guestSubmitting}
            isLoggedIn={!!user}
            guestMode={guestMode}
            onToggleGuest={() => setGuestMode((v) => !v)}
            guestFullName={guestFullName}
            guestCountryCode={guestCountryCode}
            guestPhone={guestPhone}
            guestOtp={guestOtp}
            guestOtpSent={!!guestVerificationId}
            sentCouponCode={sentCouponCode}
            emailSentTo={emailSentTo}
            emailLoading={emailLoading}
            emailError={emailError}
            onSendEmailOtp={handleSendEmailOtp}
            onResetEmailSent={() => setEmailSentTo(null)}
            onClearEmailError={() => setEmailError(null)}
            onGuestChange={(field, value) => {
              if (field === 'fullName') setGuestFullName(value);
              if (field === 'countryCode') {
                let cleaned = value.replace(/[^\d+]/g, '');
                if (cleaned.length > 0 && !cleaned.startsWith('+')) {
                  cleaned = `+${cleaned.replace(/\+/g, '')}`;
                } else if (cleaned.startsWith('+')) {
                  cleaned = `+${cleaned.slice(1).replace(/\+/g, '')}`;
                }
                setGuestCountryCode(cleaned);
                setGuestVerificationId(null);
                setGuestOtp('');
                setEmailSentTo(null);
                setEmailError(null);
              }
              if (field === 'phone') {
                setGuestPhone(formatLocalPhone(value, guestCountryCode));
                setGuestVerificationId(null);
                setGuestOtp('');
                setEmailSentTo(null);
                setEmailError(null);
              }
              if (field === 'email') setGuestEmail(value);
              if (field === 'otp') setGuestOtp(value.replace(/\D/g, '').slice(0, 6));
            }}
            onConfirm={async () => {
              setError(null);

              // Misafir akışı
              if (!user && guestMode) {
                const nameParts = guestFullName.trim().split(/\s+/).filter(Boolean);
                if (nameParts.length < 2) { setError('Ad ve soyad zorunlu'); return; }
                const [firstName, ...lastNameParts] = nameParts;
                const phone = normalizeGuestPhone(guestPhone, guestCountryCode);
                if (!phone) { setError('Geçerli telefon numarası girin (en az 10 hane)'); return; }
                setGuestSubmitting(true);
                try {
                  // Kod randevuda METIN olarak saklanir, adisyon kesilirken
                  // devralinir. Kupon dogrulama istegiyle birlikte gittigi icin
                  // OTP asamasinda yeniden sorulmaz.
                  const couponCodeToSend = guestVerificationId
                    ? undefined
                    : await resolveCouponCodeForSubmit();
                  const payload = {
                    businessId: business.id,
                    staffId: booking.staff!.id,
                    serviceId: booking.service!.id,
                    serviceIds: selectedServices.map((service) => service.id),
                    startTime: booking.startTime!,
                    firstName,
                    lastName: lastNameParts.join(' '),
                    phone,
                    email: guestEmail.trim() || undefined,
                    notes: booking.notes || undefined,
                    couponCode: couponCodeToSend,
                    verificationToken:
                      typeof window !== 'undefined'
                        ? localStorage.getItem(`randvy_guest_verification:${phone}`) ?? undefined
                        : undefined,
                  };

                  if (!guestVerificationId) {
                    const { data } = await api.post('/api/appointments/guest/request-otp', payload);
                    // Kilit metni tahmine degil, govdeye gercekten giren koda baksin.
                    setSentCouponCode(couponCodeToSend ?? null);
                    const result = data.data;
                    if (result.appointment && result.otpRequired === false) {
                      setDone({
                        serviceName: selectedServices.map((service) => service.name).join(', '),
                        staffName: `${booking.staff!.firstName} ${booking.staff!.lastName}`.trim(),
                        startTime: booking.startTime!,
                        businessName: business.name,
                        phone,
                        hasEmail: !!guestEmail.trim(),
                      });
                      booking.reset();
                      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
                      return;
                    }
                    setGuestVerificationId(result.verification.id);
                    return;
                  }

                  if (guestOtp.length !== 6) {
                    setError('WhatsApp ile gelen 6 haneli kodu girin');
                    return;
                  }

                  const confirmResponse = await api.post('/api/appointments/guest/confirm', {
                    verificationId: guestVerificationId,
                    token: guestOtp,
                  });
                  const verificationToken = confirmResponse.data?.data?.verificationToken;
                  if (typeof window !== 'undefined' && typeof verificationToken === 'string') {
                    localStorage.setItem(`randvy_guest_verification:${phone}`, verificationToken);
                  }
                  setDone({
                    serviceName: selectedServices.map((service) => service.name).join(', '),
                    staffName: `${booking.staff!.firstName} ${booking.staff!.lastName}`.trim(),
                    startTime: booking.startTime!,
                    businessName: business.name,
                    phone,
                    hasEmail: !!guestEmail.trim(),
                  });
                  booking.reset();
                  if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
                } catch (e: any) {
                  setError(e.response?.data?.message ?? e.response?.data?.error ?? 'Randevu oluşturulamadı');
                } finally {
                  setGuestSubmitting(false);
                }
                return;
              }

              // Üye akışı
              if (!user) {
                router.push(`/login?redirect=/book/${slug}`);
                return;
              }
              try {
                // Gecersiz dogrulanan kod gonderilmez; randevu yine olusur.
                const couponCodeToSend = await resolveCouponCodeForSubmit();
                await create.mutateAsync({
                  businessId: business.id,
                  staffId: booking.staff!.id,
                  serviceId: booking.service!.id,
                  serviceIds: selectedServices.map((service) => service.id),
                  startTime: booking.startTime!,
                  notes: booking.notes || undefined,
                  couponCode: couponCodeToSend,
                });
                booking.reset();
                router.push('/account/appointments?just=1');
              } catch (e: any) {
                setError(e.response?.data?.message ?? e.response?.data?.error ?? 'Randevu oluşturulamadı');
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

function Stepper({ current, staffFirst = false }: { current: Step; staffFirst?: boolean }) {
  const service = { id: 'service' as Step, label: 'Hizmet' };
  const staff = { id: 'staff' as Step, label: 'Personel' };
  const steps: { id: Step; label: string }[] = [
    ...(staffFirst ? [staff, service] : [service, staff]),
    { id: 'datetime', label: 'Tarih ve Saat' },
    { id: 'confirm', label: 'Onay' },
  ];
  const idx = steps.findIndex((s) => s.id === current);
  return (
    <div className="flex items-center">
      {steps.map((s, i) => (
        <div key={s.id} className="flex-1 flex items-center">
          <div className={cn(
            'w-7 h-7 sm:w-8 sm:h-8 rounded-full grid place-items-center text-xs sm:text-sm font-semibold shrink-0',
            i <= idx ? 'bg-primary text-white' : 'bg-surface-low text-ink-dim',
          )}>
            {i < idx ? <Check size={14} /> : i + 1}
          </div>
          <span className={cn('ml-1.5 text-[10px] sm:text-sm hidden xs:inline truncate', i <= idx ? 'text-ink' : 'text-ink-dim')}>
            {s.label}
          </span>
          {i < steps.length - 1 && (
            <div className={cn('flex-1 h-0.5 mx-1.5 sm:mx-2 min-w-[8px]', i < idx ? 'bg-primary' : 'bg-surface-low')} />
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Modul seviyesinde sabit bos dizi. Cagri yerinde `business.sections ?? []`
 * yazmak her render'da YENI bir dizi uretir ve asagidaki useMemo'lari bosa
 * dusurur; sabit referans bunu engeller.
 */
const NO_SECTIONS: BusinessSection[] = [];

/**
 * Hizmet secimi adimi.
 *
 * Isletmenin panelde kurdugu Bolum -> Kategori -> Hizmet hiyerarsisi burada da
 * gorunur; kurallar isletme sayfasiyla ORTAK dosyadan gelir (lib/service-sections)
 * ki iki ekran zamanla ayrismasin. Bolum tanimlamamis isletmede serit de
 * akordeon da cizilmez, liste eskisi gibi duz kalir.
 */
function ServiceStep({
  services,
  sections,
  selectedId,
  onBack,
  onPick,
}: {
  services: BusinessService[];
  sections: BusinessSection[];
  selectedId?: string;
  /** Personel-once akista hizmet ikinci adimdir; geri personele doner. */
  onBack?: () => void;
  onPick: (s: BusinessService) => void;
}) {
  /** Secili bolum sekmesi. Varsayilan "Tümü": filtre kapali baslar. */
  const [sectionKey, setSectionKey] = useState<string>(ALL_SECTIONS_KEY);
  /**
   * ACIK bolumler. Varsayilan bos: bolumler kapali gelir, tiklayinca acilir —
   * mobil ikizle (app/business/[id]/book.tsx) ayni davranis.
   *
   * TEK ISTISNA SECILI HIZMET: bu adim `step === 'service'` kosuluyla cizildigi
   * icin personel adimindan "Geri" ile donuldugunde bilesen YENIDEN MOUNT olur
   * ve state sifirlanir. Secili hizmet kapali bir bolumun icinde kalirsa musteri
   * `border-primary` ile isaretlenmis karti hic goremez; degistirmek icin once
   * hangi bolumde oldugunu hatirlayip o bolumu acmak zorunda kalir. Bu yuzden
   * SECILI hizmetin bolumu acik dogar. Yeni gelen musteride (QR) secim olmadigi
   * icin davranis degismez: bolumler yine kapali baslar.
   */
  const [openSections, setOpenSections] = useState<string[]>(() => {
    const picked = selectedId ? services.find((s) => s.id === selectedId) : undefined;
    if (!picked) return [];
    // Gizlenmis bolume bagli hizmet "Genel" akordeonunda cizilir; anahtari da o.
    const known = new Set(sections.map((s) => s.id));
    const id = picked.sectionId ?? null;
    return [id && known.has(id) ? id : NO_SECTION_KEY];
  });

  const sectionTabs = useMemo(() => buildSectionTabs(sections, services), [sections, services]);
  // Secili bolum kaybolduysa (pasife alindi/silindi) sessizce "Tümü"ye doner.
  const activeSection = resolveActiveKey(sectionTabs, sectionKey);

  /**
   * "Tümü" gorunumu: bolumler kapali akordeon olarak listelenir. Belirli bir
   * bolum seciliyken zaten onun icindeyiz, bolum basligi tekrarlanmaz.
   */
  const sectionView = useMemo(() => {
    if (activeSection !== ALL_SECTIONS_KEY) return [];
    return groupBySection(sections, services).map((sec) => ({
      ...sec,
      groups: groupByCategory(sec.items),
    }));
  }, [sections, services, activeSection]);

  /**
   * sectionView bossa devreye girer ve uc durumu birden kapsar: bolum secili /
   * bolum ayrimi yok / isletmenin hic bolumu yok.
   */
  const categoryView = useMemo(() => {
    if (sectionView.length > 0) return [];
    return groupByCategory(filterBySection(services, sections, activeSection));
  }, [sectionView, services, sections, activeSection]);

  const toggleSection = (key: string) =>
    setOpenSections((cur) => (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]));

  /** Hizmet karti. Secim davranisi degismedi: tiklama dogrudan `onPick`. */
  const renderService = (s: BusinessService) => (
    <button
      key={s.id}
      onClick={() => onPick(s)}
      className={cn(
        'w-full flex items-center justify-between p-3 sm:p-4 rounded-lg border text-left transition-colors',
        selectedId === s.id ? 'border-primary bg-primary-100/30' : 'border-border-soft hover:border-primary',
      )}
    >
      <div className="min-w-0 flex-1 mr-3">
        <div className="font-medium truncate">{s.name}</div>
        <div className="text-xs text-ink-dim mt-1">{formatDuration(s.durationMinutes)}</div>
      </div>
      <div className="text-right shrink-0">
        {!s.isPriceHidden && s.originalPrice != null && <div className="text-xs text-ink-dim line-through">{formatPriceRange(s.originalPrice, s.originalMaxPrice)}</div>}
        {!s.isPriceHidden && <span className="font-semibold text-primary">{formatPriceRange(s.price, s.maxPrice)}</span>}
        {s.campaign && <div className="text-[11px] font-semibold text-rose-600">{s.campaign.name}</div>}
      </div>
    </button>
  );

  /**
   * Kategori gruplari. Akordeonun ICINDE ve DISINDA ayni kart cizilsin diye
   * tek yerde duruyor; iki ayri kopya zamanla ayrisirdi.
   */
  const renderCategoryGroups = (groups: CategoryGroup<BusinessService>[]) =>
    groups.map((group) => (
      <div key={group.key}>
        {/* Kategori basligi yalnizca AYRIM varsa: tek grupta gurultudur. */}
        {groups.length > 1 && (
          <div className="text-xs uppercase font-semibold text-ink-dim mb-2 tracking-wide">{group.name}</div>
        )}
        <div className="space-y-2">{group.items.map(renderService)}</div>
      </div>
    ));

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-semibold">Hizmet seç</h2>
        {onBack && (
          <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
        )}
      </div>

      {/* Bolum seridi: "Erkek Bölümü" / "Kadın Bölümü". Ayrim yoksa cizilmez. */}
      <SectionTabs tabs={sectionTabs} activeKey={activeSection} onSelect={setSectionKey} />

      <div className="space-y-4">
        {/* "Tümü": bolumler kapali akordeon */}
        {sectionView.map((sec) => {
          const open = openSections.includes(sec.key);
          return (
            <div key={sec.key} className="rounded-xl border border-border-soft overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection(sec.key)}
                aria-expanded={open}
                className="w-full flex items-center gap-3 p-3 sm:p-4 text-left transition-colors hover:bg-surface-low"
              >
                <span
                  className={cn('h-2.5 w-2.5 shrink-0 rounded-full', !sec.color && 'bg-border-soft')}
                  style={sec.color ? { backgroundColor: sec.color } : undefined}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold truncate">{sec.name}</span>
                  <span className="block text-xs text-ink-dim mt-0.5">{sec.items.length} hizmet</span>
                </span>
                <ChevronDown
                  size={18}
                  className={cn('shrink-0 text-ink-dim transition-transform', open && 'rotate-180')}
                />
              </button>
              {open && (
                <div className="border-t border-border-soft p-3 sm:p-4 space-y-4">
                  {renderCategoryGroups(sec.groups)}
                </div>
              )}
            </div>
          );
        })}

        {/* Bolum secili ya da bolum ayrimi yok: dogrudan kategoriler */}
        {renderCategoryGroups(categoryView)}
      </div>

      {sectionView.length === 0 && categoryView.length === 0 && (
        <div className="text-center py-10 text-ink-dim">
          {/* Hic hizmeti olmayan isletmede ekranda BOLUM SERIDI DE YOKTUR:
              "bu bolumde" demek olmayan bir filtreye atif olur ve isletme
              sayfasindaki metinle celisir. */}
          {services.length === 0 ? 'Henüz hizmet eklenmemiş.' : 'Bu bölümde hizmet bulunmuyor.'}
        </div>
      )}
    </div>
  );
}

function StaffStep({ staff, selectedId, emptyText, onBack, onPick }: {
  staff: BusinessStaff[];
  selectedId?: string;
  emptyText?: string;
  /** Personel-once akista ilk adimdir; geri dugmesi cizilmez. */
  onBack?: () => void;
  onPick: (s: BusinessStaff) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-semibold">Personel seç</h2>
        {onBack && (
          <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
        )}
      </div>
      {staff.length === 0 ? (
        <div className="text-center py-10 text-ink-dim">{emptyText ?? 'Bu hizmeti veren personel yok.'}</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {staff.map((s) => (
            <button
              key={s.id}
              onClick={() => onPick(s)}
              className={cn(
                'flex items-center gap-3 p-3 sm:p-4 rounded-lg border text-left transition-colors',
                selectedId === s.id ? 'border-primary bg-primary-100/30' : 'border-border-soft hover:border-primary',
              )}
            >
              <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={48} />
              <div className="min-w-0">
                <div className="font-medium truncate">{s.firstName} {s.lastName}</div>
                {s.bio && <div className="text-xs text-ink-dim line-clamp-1">{s.bio}</div>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DateTimeStep({ businessId, serviceId, serviceIds, staffId, selectedDate, selectedTime, notice, onBack, onPick }: {
  businessId: string;
  serviceId: string;
  serviceIds?: string[];
  staffId: string;
  selectedDate: string | null;
  selectedTime: string | null;
  notice?: string | null;
  onBack: () => void;
  onPick: (date: string, isoStart: string) => void;
}) {
  const today = useMemo(() => new Date(), []);
  const todayDate = useMemo(() => formatLocalDate(today), [today]);
  const [date, setDate] = useState(selectedDate ?? todayDate);
  const next31 = useMemo(() => {
    return Array.from({ length: 31 }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [today]);

  const { data: slots, isLoading } = useAvailability({ businessId, serviceId, serviceIds, staffId, date });

  // Backend "HH:mm" döner — date ile birleştir, gruplara ayır.
  // Dolu slotlar ve geçmiş saatler (isAvailable:false) de listede kalır: gridde üstü çizili gösterilir.
  const visibleSlots = useMemo(
    () => slots ?? [],
    [slots],
  );
  const grouped = useMemo(() => {
    const list = visibleSlots;
    return {
      morning: list.filter((s) => s.startTime < '12:00'),
      afternoon: list.filter((s) => s.startTime >= '12:00' && s.startTime < '17:00'),
      evening: list.filter((s) => s.startTime >= '17:00'),
    };
  }, [visibleSlots]);

  const renderGroup = (label: string, items: typeof grouped.morning) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        <h4 className="text-xs uppercase font-semibold text-ink-dim mb-2 tracking-wide">{label}</h4>
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2">
          {items.map((s) => {
            // İstanbul duvar saatini browser timezone'undan bağımsız doğru UTC instant'ına çevir.
            const isoStart = combineIstanbulDateTime(date, s.startTime);
            const isFull = s.isAvailable === false;
            // Dolu slot seçili olamaz (ör. seçimden sonra başkası aldıysa vurgu kalkmalı)
            const isSelected = !isFull && selectedTime === isoStart;
            if (isFull) {
              return (
                <button
                  key={s.startTime}
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="Dolu"
                  className="h-10 rounded-md border border-dashed border-red-200/70 dark:border-red-900/40 bg-red-50/40 dark:bg-red-950/20 text-ink-dim cursor-not-allowed flex flex-col items-center justify-center leading-none transition-colors"
                >
                  <span className="text-sm font-medium line-through text-ink-dim/80">{s.startTime}</span>
                  <span className="text-[9px] uppercase tracking-wide mt-0.5 text-red-600/75 dark:text-red-400/80 font-semibold">Dolu</span>
                </button>
              );
            }
            return (
              <button
                key={s.startTime}
                type="button"
                onClick={() => onPick(date, isoStart)}
                className={cn(
                  'h-10 rounded-md border text-sm font-medium transition-colors',
                  isSelected
                    ? 'border-primary bg-primary text-white shadow-sm'
                    : 'border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/20 text-ink hover:border-primary hover:bg-emerald-100/40 dark:hover:bg-emerald-900/30',
                )}
              >
                {s.startTime}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // Sayaç yalnızca boş saatleri sayar; boş-durum ise hiç slot üretilmediğinde (gün kapalı vb.) görünür
  const totalSlots = grouped.morning.length + grouped.afternoon.length + grouped.evening.length;
  const totalAvailable = visibleSlots.filter((s) => s.isAvailable !== false).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-semibold">Tarih ve Saat seç</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>
      {notice && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {notice}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2 mb-4 -mx-1 px-1">
        {next31.map((d) => {
          const iso = formatLocalDate(d);
          return (
            <button
              key={iso}
              onClick={() => setDate(iso)}
              className={cn(
                'shrink-0 w-14 sm:w-16 py-2.5 sm:py-3 rounded-lg text-center border text-sm transition-colors',
                date === iso ? 'border-primary bg-primary text-white' : 'border-border-soft hover:border-primary',
              )}
            >
              <div className="text-[9px] sm:text-[10px] uppercase opacity-80">
                {iso === todayDate
                  ? 'Bugün'
                  : formatIstanbulDate(d, { weekday: 'short' })}
              </div>
              <div className="text-sm sm:text-base font-semibold">{d.getDate()}</div>
              <div className="text-[9px] sm:text-[10px] opacity-70">
                {formatIstanbulDate(d, { month: 'short' })}
              </div>
            </button>
          );
        })}
      </div>

      <h3 className="font-medium text-sm mb-3 text-ink-mid">
        Uygun saatler {totalAvailable > 0 && <span className="text-ink-dim font-normal">({totalAvailable})</span>}
      </h3>
      {isLoading ? (
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2">
          {[...Array(12)].map((_, i) => <Skeleton key={i} className="h-10" />)}
        </div>
      ) : totalSlots === 0 ? (
        <div className="text-center py-10 text-ink-dim border border-dashed border-border-soft rounded-lg">
          <Clock size={28} className="mx-auto mb-2 text-ink-dim" />
          <p className="text-sm">Bu gün için uygun saat yok</p>
          <p className="text-xs text-ink-dim mt-1">Farklı bir tarih dene</p>
        </div>
      ) : (
        <>
          {totalAvailable === 0 && (
            <p className="mb-3 text-xs text-ink-dim">Bu gün için tüm saatler dolu — farklı bir tarih dene</p>
          )}
          {renderGroup('Sabah', grouped.morning)}
          {renderGroup('Öğleden Sonra', grouped.afternoon)}
          {renderGroup('Akşam', grouped.evening)}
        </>
      )}
    </div>
  );
}

function ConfirmStep({
  business, service, selectedServices, addableServices, extraServiceIds, totals, staff, startTime, notes, onNotesChange,
  onToggleExtraService, onBack, onConfirm, loading, error,
  couponCode, couponPreview, couponChecking, couponError, onCouponChange, onApplyCoupon,
  isLoggedIn, guestMode, onToggleGuest,
  guestFullName, guestCountryCode, guestPhone, guestOtp, guestOtpSent, sentCouponCode, onGuestChange,
  emailSentTo, emailLoading, emailError, onSendEmailOtp, onResetEmailSent, onClearEmailError,
}: {
  business: { name: string };
  service: BusinessService;
  selectedServices: BusinessService[];
  addableServices: BusinessService[];
  extraServiceIds: string[];
  totals: { totalDuration: number; minPrice: number; maxPrice: number; originalMinPrice: number; originalMaxPrice: number; hasDiscount: boolean; hasHiddenPrice: boolean };
  staff: BusinessStaff;
  startTime: string;
  notes: string;
  onNotesChange: (v: string) => void;
  onToggleExtraService: (serviceId: string) => void;
  onBack: () => void;
  onConfirm: () => void;
  loading: boolean;
  error: string | null;
  couponCode: string;
  couponPreview: CouponPreview | null;
  couponChecking: boolean;
  couponError: string | null;
  onCouponChange: (value: string) => void;
  onApplyCoupon: () => void;
  isLoggedIn: boolean;
  guestMode: boolean;
  onToggleGuest: () => void;
  guestFullName: string;
  guestCountryCode: string;
  guestPhone: string;
  guestOtp: string;
  guestOtpSent: boolean;
  /** Dogrulama istegiyle GERCEKTEN giden kod; gitmediyse null. */
  sentCouponCode: string | null;
  emailSentTo: string | null;
  emailLoading: boolean;
  emailError: string | null;
  onSendEmailOtp: (email: string) => void;
  onResetEmailSent: () => void;
  onClearEmailError: () => void;
  onGuestChange: (field: 'fullName' | 'countryCode' | 'phone' | 'email' | 'otp', value: string) => void;
}) {
  const start = new Date(startTime);
  const [fallbackEmail, setFallbackEmail] = useState('');
  const [emailCardOpen, setEmailCardOpen] = useState(false);

  /**
   * ONAY BUTONU FORMU GORMEDEN BASILIYOR.
   *
   * "Randevuyu Onayla" sayfanin dibinde YAPISIK duruyor, yani 4. adima gelir
   * gelmez ekranda. Misafir formu (ad soyad, telefon) ise ozetin ve ek hizmet
   * listesinin ARDINDAN, cok daha ASAGIDA. 375px genisliginde 14 hizmetli bir
   * salonda olculdu: sayfa dort ekran boyunda ve ad alani ilk ekranin ~900px
   * altinda. Kullanici doldurmasi gereken alani hic gormeden butona basiyor,
   * "Ad ve soyad zorunlu" hatasini aliyor; hata da butonun yaninda ciziliyor,
   * yani formun yanina degil.
   *
   * Cozum: eksik alan varsa istek gonderilmez, once o alana kaydirilir.
   * Kaydirma 'center' ile: sayfanin ustunde yapisik bir baslik var, 'start'
   * alani onun altinda birakirdi.
   */
  const guestBlockRef = useRef<HTMLDivElement>(null);
  const guestNameRef = useRef<HTMLInputElement>(null);
  const guestPhoneRef = useRef<HTMLInputElement>(null);
  const guestOtpRef = useRef<HTMLInputElement>(null);

  /** Ek hizmet listesi varsayilan KAPALI; kullanici isterse acar. */
  const [extrasOpen, setExtrasOpen] = useState(false);

  /**
   * Ilk eksik misafir alani. Kurallar ust bilesendeki dogrulamanin AYNISI
   * olmali; ayrisirsa gecerli bir form gonderilmeyip kullanici kaydirmaya
   * takilir.
   */
  const firstMissingGuestField = (): React.RefObject<HTMLInputElement | null> | null => {
    if (isLoggedIn || !guestMode) return null;
    if (guestFullName.trim().split(/\s+/).filter(Boolean).length < 2) return guestNameRef;
    if (!normalizeGuestPhone(guestPhone, guestCountryCode)) return guestPhoneRef;
    if (guestOtpSent && guestOtp.length !== 6) return guestOtpRef;
    return null;
  };

  const handleConfirmClick = () => {
    const missing = firstMissingGuestField();
    if (!missing?.current) {
      onConfirm();
      return;
    }
    // ODAKLAMA DOKUNMA OLAYININ ICINDE, setTimeout'ta DEGIL.
    //
    // iOS Safari klavyeyi yalnizca kullanici hareketiyle ayni is parcaciginda
    // cagrilan focus() icin aciyor. Gecikmeye alinsaydi alan secili gorunur
    // ama klavye cikmaz, kullanici telefonda alana ikinci kez dokunmak
    // zorunda kalirdi — yani kaydirma isini yapar, giris yine kesintiye
    // ugrardi.
    //
    // preventScroll: tarayicinin ani ziplamasi yerine asagidaki yumusak
    // kaydirma calissin. (Safari 15.4 oncesi bu secenegi yok sayar; o zaman
    // once ani, ardindan yumusak kaydirma olur — hedef yine dogru.)
    missing.current.focus({ preventScroll: true });

    // KAYDIRMA HEDEFI TEK ALAN DEGIL, BLOGUN TAMAMI.
    //
    // Once eksik alan 'center' ile ortalaniyordu: alan ekrana geliyor ama
    // ustunde hizmet listesinin kuyrugu kaliyor, altinda kalan alanlar da
    // telefonda klavye acilinca kapanan bolgeye dusuyordu. Kullanici kendinden
    // TAM OLARAK ne istendigini goremiyordu.
    //
    // Blogun basindan hizalaninca "Misafir Olarak" sekmesi, "Sadece ad soyad
    // ve telefon yeterli" aciklamasi ve alanlar birlikte ekranin ustune
    // oturuyor; klavye acildiginda da hepsi klavyenin uzerinde kaliyor.
    (guestBlockRef.current ?? missing.current).scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-semibold">Randevunu onayla</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>

      <div className="space-y-3 mb-5">
        <Row icon={<UserIcon size={16} />} label="Personel" value={`${staff.firstName} ${staff.lastName}`} />
        <Row icon={<Calendar size={16} />} label="Tarih" value={formatIstanbulDate(start, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} />
        <Row icon={<Clock size={16} />} label="Saat" value={formatIstanbulTime(start)} />
      </div>

      <div className="bg-surface-low rounded-lg p-4 mb-5">
        <div className="flex justify-between items-start gap-3">
          <div className="min-w-0">
            <div className="text-sm text-ink-dim truncate">{business.name}</div>
            <div className="font-semibold">{selectedServices.map((item) => item.name).join(', ')}</div>
            <div className="text-xs text-ink-dim mt-1">{formatDuration(totals.totalDuration)}</div>
          </div>
          <div className="text-right shrink-0">
            {totals.hasHiddenPrice ? (
              <div className="text-sm font-medium text-ink-dim">Fiyat işletmede belirlenecek</div>
            ) : (
              <>
                {totals.hasDiscount && <div className="text-xs text-ink-dim line-through">{formatPriceRange(totals.originalMinPrice, totals.originalMaxPrice)}</div>}
                <div className="text-lg font-bold text-primary">{formatPriceRange(totals.minPrice, totals.maxPrice)}</div>
              </>
            )}
          </div>
        </div>
      </div>

      {/*
        Kupon alani. BU BIR REZERVASYON DEGIL: randevu aninda para tahsil
        edilmiyor, girilen kod hicbir indirim UYGULAMAZ ve kupon hakkini
        DUSURMEZ. Ozetteki tutar degismez, kupon ayri bir satir olarak durur;
        son soz adisyonundur.
      */}
      <div className="mb-5">
        <label htmlFor="booking-coupon" className="text-sm font-medium text-ink-mid mb-1.5 block">
          Kupon kodu (isteğe bağlı)
        </label>
        <div className="flex gap-2">
          <input
            id="booking-coupon"
            value={couponCode}
            onChange={(e) => onCouponChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onApplyCoupon();
              }
            }}
            placeholder="Örn. YENI20"
            maxLength={40}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            disabled={guestOtpSent}
            className="flex-1 min-w-0 p-2.5 rounded-md border border-border-soft text-sm tracking-wide focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-surface-low disabled:cursor-not-allowed"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={onApplyCoupon}
            loading={couponChecking}
            disabled={guestOtpSent || couponCode.length === 0}
            className="shrink-0"
          >
            Uygula
          </Button>
        </div>

        {couponPreview?.valid && (
          <p className="mt-2 text-sm font-medium text-success">
            {couponPreview.code} geçerli — kasada {formatKurusAsTl(couponPreview.discount)} TL indirim uygulanacak
          </p>
        )}
        {couponPreview && !couponPreview.valid && (
          <p className="mt-2 text-sm text-danger">{couponPreview.reason}</p>
        )}
        {/* Ag hatasi "gecersiz" demek degil: ayri, notr bir satirda gosterilir. */}
        {couponError && <p className="mt-2 text-xs text-ink-mid">{couponError}</p>}

        {/*
          Misafir akisinda kod, WhatsApp dogrulama istegiyle birlikte sunucuya
          gonderiliyor. Bu asamadan sonraki degisiklik randevuya yansimayacagi
          icin alan kilitlenir; sessizce yok saymak yanlis beklenti yaratir.
        */}
        <p className="mt-2 text-xs text-ink-dim leading-relaxed">
          {guestOtpSent
            ? sentCouponCode
              ? `"${sentCouponCode}" doğrulama isteğiyle birlikte gönderildi, artık değiştirilemez.`
              : 'Bu randevuya kupon kodu eklenmedi. İndirimi kasada işletmeye gösterebilirsin.'
            : 'Kupon şimdi düşülmez, indirim kasada uygulanır. Kodun olmasa da randevunu alabilirsin.'}
        </p>
      </div>

      {/* Ek hizmetler VARSAYILAN KAPALI: liste her zaman aciksa onay ekraninin
          yarisini kaplayip asil eylemi (randevuyu tamamla) asagi itiyordu.
          Isteyen acar; secim yapildiysa kapaliyken de sayisi gorunur. */}
      <div className="mb-5">
        <button
          type="button"
          onClick={() => setExtrasOpen((open) => !open)}
          aria-expanded={extrasOpen}
          className="w-full flex items-center justify-between gap-3 rounded-xl border border-border-soft bg-white p-3 text-left hover:bg-surface-low transition-colors"
        >
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Ek hizmet ekle</span>
            {extraServiceIds.length > 0 && (
              <span className="block text-xs text-primary mt-0.5">
                {extraServiceIds.length} ek hizmet seçildi
              </span>
            )}
          </span>
          <ChevronDown
            size={18}
            className={cn('shrink-0 text-ink-dim transition-transform', extrasOpen && 'rotate-180')}
          />
        </button>

        {extrasOpen && (
          <div className="mt-2 rounded-xl border border-border-soft overflow-hidden divide-y divide-border-soft">
            {addableServices.map((item) => {
              const isPrimary = item.id === service.id;
              const selected = isPrimary || extraServiceIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isPrimary}
                  onClick={() => onToggleExtraService(item.id)}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 p-3 text-left transition-colors',
                    selected ? 'bg-primary-100/30' : 'bg-white hover:bg-surface-low',
                    isPrimary && 'cursor-default',
                  )}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink truncate">
                      {item.name}{isPrimary ? ' (seçili)' : ''}
                    </div>
                    {!item.isPriceHidden && item.originalPrice != null && <div className="text-[11px] text-ink-dim line-through">{formatPriceRange(item.originalPrice, item.originalMaxPrice)}</div>}
                    <div className="text-xs text-ink-dim">
                      {formatDuration(item.durationMinutes)}
                      {!item.isPriceHidden && <> · {formatPriceRange(item.price, item.maxPrice)}</>}
                    </div>
                  </div>
                  <span className={cn('w-5 h-5 rounded-full border grid place-items-center shrink-0', selected ? 'border-primary bg-primary text-white' : 'border-border-soft text-transparent')}>
                    <Check size={12} />
                  </span>
                </button>
              );
            })}
            <p className="px-3 py-2 text-xs text-ink-dim bg-surface-low">
              En fazla 5 hizmet · şu an {selectedServices.length}
            </p>
          </div>
        )}
      </div>

      {/* Misafir / Giriş toggle */}
      {!isLoggedIn && (
        // scroll-mt-20: sayfanin ustundeki yapisik baslik 65px; kaydirma payi
        // olmasa blogun basligi ("Misafir Olarak") onun altinda kalirdi.
        <div ref={guestBlockRef} className="mb-5 scroll-mt-20">
          <div className="flex gap-2 p-1 bg-surface-low rounded-lg">
            <button
              type="button"
              onClick={() => guestMode && onToggleGuest()}
              className={cn(
                'flex-1 py-2 rounded-md text-sm font-medium transition-colors',
                !guestMode ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
              )}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => !guestMode && onToggleGuest()}
              className={cn(
                'flex-1 py-2 rounded-md text-sm font-medium transition-colors',
                guestMode ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
              )}
            >
              Misafir Olarak
            </button>
          </div>

          {guestMode && (
            <div className="mt-4 space-y-3 p-4 border border-border-soft rounded-lg">
              <p className="text-xs text-ink-dim">
                Üyelik açmadan randevu al. Sadece ad soyad ve telefon yeterli.
              </p>
              <input
                ref={guestNameRef}
                placeholder="Ad Soyad *"
                value={guestFullName}
                onChange={(e) => onGuestChange('fullName', e.target.value)}
                autoComplete="name"
                className="w-full p-2.5 rounded-md border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <div className="flex gap-2">
                <div className="w-20 sm:w-24 flex items-center bg-white border border-border-soft rounded-md focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                  <input
                    type="text"
                    inputMode="tel"
                    placeholder="+90"
                    value={guestCountryCode}
                    onChange={(e) => onGuestChange('countryCode', e.target.value)}
                    maxLength={5}
                    aria-label="Ülke kodu"
                    className="w-full p-2.5 text-sm bg-transparent text-center font-medium focus:outline-none"
                  />
                </div>
                <div className="flex-1 flex items-center bg-white border border-border-soft rounded-md focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                  <input
                    ref={guestPhoneRef}
                    placeholder="5XX XXX XX XX"
                    value={guestPhone}
                    onChange={(e) => onGuestChange('phone', e.target.value)}
                    inputMode="tel"
                    aria-label="Telefon numarası"
                    className="w-full p-2.5 text-sm bg-transparent focus:outline-none"
                  />
                </div>
              </div>
              {guestOtpSent && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <p className="text-xs text-ink-dim">
                      {emailSentTo ? (
                        <>Doğrulama kodunu <strong className="text-ink font-medium">{emailSentTo}</strong> e-posta adresine gönderdik.</>
                      ) : (
                        <>WhatsApp ile gelen 6 haneli kodu gir.</>
                      )}
                    </p>
                    <input
                      ref={guestOtpRef}
                      placeholder="6 Haneli Kod"
                      value={guestOtp}
                      onChange={(e) => onGuestChange('otp', e.target.value)}
                      inputMode="numeric"
                      maxLength={6}
                      className="w-full p-2.5 rounded-md border border-border-soft text-sm tracking-[0.35em] text-center font-semibold placeholder:text-xs placeholder:tracking-normal placeholder:font-normal focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  {/* WhatsApp ulaşmadı mı? Tıklanabilir Açılır Buton ve Kart */}
                  <div className="rounded-xl border border-border-soft bg-surface-subtle/80 overflow-hidden text-left transition-all">
                    <button
                      type="button"
                      onClick={() => setEmailCardOpen((prev) => !prev)}
                      className="w-full p-3 flex items-center justify-between gap-2.5 text-left hover:bg-surface-subtle transition-colors focus:outline-none cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base leading-none">✉️</span>
                        <span className="text-xs font-semibold text-ink">
                          {emailSentTo ? 'Kodu E-postana Gönderdik' : 'WhatsApp kodu ulaşmadı mı?'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] font-medium text-primary shrink-0">
                        <span>{(emailCardOpen || !!emailSentTo) ? 'Gizle' : 'E-posta ile Kod Al'}</span>
                        <ChevronDown
                          size={14}
                          className={cn('transition-transform duration-200', (emailCardOpen || !!emailSentTo) && 'rotate-180')}
                        />
                      </div>
                    </button>

                    {(emailCardOpen || !!emailSentTo) && (
                      <div className="px-3.5 pb-3.5 pt-1 border-t border-border-soft/60 space-y-2.5">
                        <p className="text-[11px] text-ink-dim leading-snug">
                          {emailSentTo ? (
                            <>Gelen kutunu (ve spam klasörünü) kontrol et. Kodu yukarıdaki alana girerek randevunu tamamla.</>
                          ) : (
                            <>WhatsApp bildirimi gelmediyse e-posta adresini girerek kodu e-postana alabilirsin.</>
                          )}
                        </p>

                        {!emailSentTo ? (
                          <div className="space-y-1.5 pt-0.5">
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="email"
                                placeholder="E-posta adresin"
                                value={fallbackEmail}
                                onChange={(e) => {
                                  setFallbackEmail(e.target.value);
                                  if (emailError) onClearEmailError();
                                }}
                                className="flex-1 p-2 text-xs bg-white rounded-lg border border-border-soft focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
                              />
                              <button
                                type="button"
                                onClick={() => onSendEmailOtp(fallbackEmail)}
                                disabled={emailLoading || !fallbackEmail.trim()}
                                className="px-3.5 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                              >
                                {emailLoading ? 'Gönderiliyor...' : 'E-posta ile Kod Al'}
                              </button>
                            </div>
                            {emailError && <p className="text-[11px] text-danger">{emailError}</p>}
                          </div>
                        ) : (
                          <div className="pt-1 flex items-center justify-between text-[11px]">
                            <span className="text-emerald-700 font-medium">✓ Kod e-postaya iletildi</span>
                            <button
                              type="button"
                              onClick={onResetEmailSent}
                              className="text-primary hover:underline font-medium cursor-pointer"
                            >
                              Farklı e-posta dene
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {/*
                KVKK m.10: veri elde edilirken aydınlatma zorunlu. Misafir randevuda
                üyelik sözleşmesi kabulü alınmadığı için metin yalnızca bilgilendirme
                olarak sunulur; onay kutusuna bağlanmaz (2026/347 ilke kararı).
              */}
              <p className="text-xs text-ink-dim leading-relaxed">
                Bilgileriniz randevunun oluşturulması ve işletmeyle iletişim için işlenir.
                Ayrıntılar için{' '}
                <Link
                  href="/legal/privacy"
                  target="_blank"
                  className="text-primary font-medium underline underline-offset-2"
                >
                  KVKK Aydınlatma Metni
                </Link>
                &apos;ni inceleyebilirsiniz.
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mb-5">
        <label className="text-sm font-medium text-ink-mid mb-1.5 block">Not (opsiyonel)</label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="İşletmeye iletmek istediğin bir şey?"
          className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">{error}</div>}

      <div className="sticky bottom-0 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 sm:py-0 bg-white/95 sm:bg-transparent backdrop-blur sm:backdrop-blur-none border-t border-border-soft sm:border-0">
        <Button fullWidth size="lg" loading={loading} onClick={handleConfirmClick}>
          {!isLoggedIn && !guestMode
            ? 'Giriş Yap ve Onayla'
            : !isLoggedIn && guestMode && !guestOtpSent
              ? 'Randevuyu Onayla'
            : totals.hasHiddenPrice
              ? 'Randevuyu Onayla'
              : `Randevuyu Onayla · ${formatPriceRange(totals.minPrice, totals.maxPrice)}`}
        </Button>
      </div>
    </div>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-8 h-8 grid place-items-center rounded-full bg-primary-100 text-primary shrink-0">{icon}</span>
      <span className="text-ink-dim shrink-0">{label}:</span>
      <span className="font-medium truncate">{value}</span>
    </div>
  );
}
