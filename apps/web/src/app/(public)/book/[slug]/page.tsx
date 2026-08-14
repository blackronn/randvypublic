'use client';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Check, Calendar, Clock, User as UserIcon } from '@/components/icons';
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
import {
  combineIstanbulDateTime,
  formatIstanbulDate,
  formatIstanbulTime,
  formatLocalDate,
} from '@/lib/local-date';
import type { BusinessService, BusinessStaff } from '@/types';

type Step = 'service' | 'staff' | 'datetime' | 'confirm';

function normalizeGuestPhone(phone: string): string | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (digits.startsWith('00') && digits.length > 11) return `+${digits.slice(2)}`;
  if (digits.startsWith('90') && digits.length === 12) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `+90${digits.slice(1)}`;
  if (digits.length === 10) return `+90${digits}`;
  return `+${digits}`;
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

  // Misafir checkout state
  const [guestMode, setGuestMode] = useState(true);
  const [guestFirstName, setGuestFirstName] = useState('');
  const [guestLastName, setGuestLastName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestOtp, setGuestOtp] = useState('');
  const [guestVerificationId, setGuestVerificationId] = useState<string | null>(null);
  const [guestSubmitting, setGuestSubmitting] = useState(false);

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
      setStep('service');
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
    return { totalDuration, minPrice, maxPrice, originalMinPrice, originalMaxPrice, hasDiscount: originalMinPrice > minPrice };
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

  const eligibleStaff = (business.staff ?? []).filter((s) => {
    if (!booking.service) return true;
    return (s.services ?? []).some((x) => x.id === booking.service!.id);
  });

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

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <Link href={`/salon/${slug}`} className="inline-flex items-center gap-1 text-sm text-ink-dim hover:text-primary mb-4 sm:mb-6">
        <ArrowLeft size={14} /> {business.name}’e dön
      </Link>

      <Stepper current={step} />

      {booking.service && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-semibold text-ink">{booking.service.name}</span>
          <span className="text-ink-dim">·</span>
          <span className="font-semibold text-primary">{formatPriceRange(booking.service.price, booking.service.maxPrice)}</span>
          {booking.staff && (
            <>
              <span className="text-ink-dim">·</span>
              <span className="text-ink-mid">{booking.staff.firstName} {booking.staff.lastName}</span>
            </>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-border-soft p-4 sm:p-6 mt-4 sm:mt-6">
        {step === 'service' && (
          <ServiceStep
            services={business.services ?? []}
            selectedId={booking.service?.id}
            onPick={(s) => {
              booking.set({
                service: s,
                businessId: business.id,
                businessSlug: business.slug,
                businessName: business.name,
              });
              setStep('staff');
            }}
          />
        )}

        {step === 'staff' && (
          <StaffStep
            staff={eligibleStaff}
            selectedId={booking.staff?.id}
            onBack={() => setStep('service')}
            onPick={(s) => {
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
            onBack={() => setStep('staff')}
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
            onBack={() => setStep('datetime')}
            error={error}
            loading={create.isPending || guestSubmitting}
            isLoggedIn={!!user}
            guestMode={guestMode}
            onToggleGuest={() => setGuestMode((v) => !v)}
            guestFirstName={guestFirstName}
            guestLastName={guestLastName}
            guestPhone={guestPhone}
            guestEmail={guestEmail}
            guestOtp={guestOtp}
            guestOtpSent={!!guestVerificationId}
            onGuestChange={(field, value) => {
              if (field === 'firstName') setGuestFirstName(value);
              if (field === 'lastName') setGuestLastName(value);
              if (field === 'phone') {
                setGuestPhone(value);
                setGuestVerificationId(null);
                setGuestOtp('');
              }
              if (field === 'email') setGuestEmail(value);
              if (field === 'otp') setGuestOtp(value.replace(/\D/g, '').slice(0, 6));
            }}
            onConfirm={async () => {
              setError(null);

              // Misafir akışı
              if (!user && guestMode) {
                if (!guestFirstName.trim()) { setError('Ad zorunlu'); return; }
                const phone = normalizeGuestPhone(guestPhone);
                if (!phone) { setError('Gecerli telefon numarasi girin (en az 10 hane)'); return; }
                setGuestSubmitting(true);
                try {
                  const payload = {
                    businessId: business.id,
                    staffId: booking.staff!.id,
                    serviceId: booking.service!.id,
                    serviceIds: selectedServices.map((service) => service.id),
                    startTime: booking.startTime!,
                    firstName: guestFirstName.trim(),
                    lastName: guestLastName.trim() || undefined,
                    phone,
                    email: guestEmail.trim() || undefined,
                    notes: booking.notes || undefined,
                    verificationToken:
                      typeof window !== 'undefined'
                        ? localStorage.getItem(`randvy_guest_verification:${phone}`) ?? undefined
                        : undefined,
                  };

                  if (!guestVerificationId) {
                    const { data } = await api.post('/api/appointments/guest/request-otp', payload);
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
                await create.mutateAsync({
                  businessId: business.id,
                  staffId: booking.staff!.id,
                  serviceId: booking.service!.id,
                  serviceIds: selectedServices.map((service) => service.id),
                  startTime: booking.startTime!,
                  notes: booking.notes || undefined,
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

function Stepper({ current }: { current: Step }) {
  const steps: { id: Step; label: string }[] = [
    { id: 'service', label: 'Hizmet' },
    { id: 'staff', label: 'Personel' },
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

function ServiceStep({ services, selectedId, onPick }: { services: BusinessService[]; selectedId?: string; onPick: (s: BusinessService) => void }) {
  return (
    <div>
      <h2 className="text-lg sm:text-xl font-semibold mb-4">Hizmet seç</h2>
      <div className="space-y-2">
        {services.map((s) => (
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
              {s.originalPrice != null && <div className="text-xs text-ink-dim line-through">{formatPriceRange(s.originalPrice, s.originalMaxPrice)}</div>}
              <span className="font-semibold text-primary">{formatPriceRange(s.price, s.maxPrice)}</span>
              {s.campaign && <div className="text-[11px] font-semibold text-rose-600">{s.campaign.name}</div>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function StaffStep({ staff, selectedId, onBack, onPick }: { staff: BusinessStaff[]; selectedId?: string; onBack: () => void; onPick: (s: BusinessStaff) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg sm:text-xl font-semibold">Personel seç</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>
      {staff.length === 0 ? (
        <div className="text-center py-10 text-ink-dim">Bu hizmeti veren personel yok.</div>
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

  // Backend "HH:mm" döner — date ile birleştir, gruplara ayır
  const grouped = useMemo(() => {
    const list = (slots ?? []).filter((s) => s.isAvailable !== false);
    return {
      morning: list.filter((s) => s.startTime < '12:00'),
      afternoon: list.filter((s) => s.startTime >= '12:00' && s.startTime < '17:00'),
      evening: list.filter((s) => s.startTime >= '17:00'),
    };
  }, [slots]);

  const renderGroup = (label: string, items: typeof grouped.morning) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        <h4 className="text-xs uppercase font-semibold text-ink-dim mb-2 tracking-wide">{label}</h4>
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2">
          {items.map((s) => {
            // İstanbul duvar saatini browser timezone'undan bağımsız doğru UTC instant'ına çevir.
            const isoStart = combineIstanbulDateTime(date, s.startTime);
            const isSelected = selectedTime === isoStart;
            return (
              <button
                key={s.startTime}
                onClick={() => onPick(date, isoStart)}
                className={cn(
                  'h-10 rounded-md border text-sm font-medium transition-colors',
                  isSelected ? 'border-primary bg-primary text-white' : 'border-border-soft hover:border-primary hover:bg-primary-100/20',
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

  const totalAvailable = grouped.morning.length + grouped.afternoon.length + grouped.evening.length;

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
      ) : totalAvailable === 0 ? (
        <div className="text-center py-10 text-ink-dim border border-dashed border-border-soft rounded-lg">
          <Clock size={28} className="mx-auto mb-2 text-ink-dim" />
          <p className="text-sm">Bu gün için uygun saat yok</p>
          <p className="text-xs text-ink-dim mt-1">Farklı bir tarih dene</p>
        </div>
      ) : (
        <>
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
  isLoggedIn, guestMode, onToggleGuest,
  guestFirstName, guestLastName, guestPhone, guestEmail, guestOtp, guestOtpSent, onGuestChange,
}: {
  business: { name: string };
  service: BusinessService;
  selectedServices: BusinessService[];
  addableServices: BusinessService[];
  extraServiceIds: string[];
  totals: { totalDuration: number; minPrice: number; maxPrice: number; originalMinPrice: number; originalMaxPrice: number; hasDiscount: boolean };
  staff: BusinessStaff;
  startTime: string;
  notes: string;
  onNotesChange: (v: string) => void;
  onToggleExtraService: (serviceId: string) => void;
  onBack: () => void;
  onConfirm: () => void;
  loading: boolean;
  error: string | null;
  isLoggedIn: boolean;
  guestMode: boolean;
  onToggleGuest: () => void;
  guestFirstName: string;
  guestLastName: string;
  guestPhone: string;
  guestEmail: string;
  guestOtp: string;
  guestOtpSent: boolean;
  onGuestChange: (field: 'firstName' | 'lastName' | 'phone' | 'email' | 'otp', value: string) => void;
}) {
  const start = new Date(startTime);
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
            {totals.hasDiscount && <div className="text-xs text-ink-dim line-through">{formatPriceRange(totals.originalMinPrice, totals.originalMaxPrice)}</div>}
            <div className="text-lg font-bold text-primary">{formatPriceRange(totals.minPrice, totals.maxPrice)}</div>
          </div>
        </div>
      </div>

      <div className="mb-5">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">Ek Hizmetler</h3>
            <p className="text-xs text-ink-dim">Aynı personelin sunduğu hizmetleri randevunun peşine ekle.</p>
          </div>
          <span className="text-xs text-ink-dim">{selectedServices.length}/5</span>
        </div>
        <div className="rounded-xl border border-border-soft overflow-hidden divide-y divide-border-soft">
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
                  {item.originalPrice != null && <div className="text-[11px] text-ink-dim line-through">{formatPriceRange(item.originalPrice, item.originalMaxPrice)}</div>}
                  <div className="text-xs text-ink-dim">{formatDuration(item.durationMinutes)} · {formatPriceRange(item.price, item.maxPrice)}</div>
                </div>
                <span className={cn('w-5 h-5 rounded-full border grid place-items-center shrink-0', selected ? 'border-primary bg-primary text-white' : 'border-border-soft text-transparent')}>
                  <Check size={12} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Misafir / Giriş toggle */}
      {!isLoggedIn && (
        <div className="mb-5">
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
                Üyelik açmadan randevu al. Sadece ad ve telefon yeterli.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="Ad *"
                  value={guestFirstName}
                  onChange={(e) => onGuestChange('firstName', e.target.value)}
                  className="w-full p-2.5 rounded-md border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <input
                  placeholder="Soyad"
                  value={guestLastName}
                  onChange={(e) => onGuestChange('lastName', e.target.value)}
                  className="w-full p-2.5 rounded-md border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div className="flex items-center bg-white border border-border-soft rounded-md focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                <input
                  placeholder="+90 5XX XXX XX XX"
                  value={guestPhone}
                  onChange={(e) => onGuestChange('phone', e.target.value)}
                  inputMode="tel"
                  className="flex-1 p-2.5 text-sm bg-transparent focus:outline-none"
                />
              </div>
              {guestOtpSent && (
                <div className="space-y-2">
                  <p className="text-xs text-ink-dim">WhatsApp ile gelen 6 haneli kodu gir.</p>
                  <input
                    placeholder="WhatsApp kodu"
                    value={guestOtp}
                    onChange={(e) => onGuestChange('otp', e.target.value)}
                    inputMode="numeric"
                    maxLength={6}
                    className="w-full p-2.5 rounded-md border border-border-soft text-sm tracking-[0.35em] text-center font-semibold placeholder:text-xs placeholder:tracking-normal placeholder:font-normal focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              )}
              <input
                placeholder="E-posta (opsiyonel)"
                value={guestEmail}
                onChange={(e) => onGuestChange('email', e.target.value)}
                type="email"
                className="w-full p-2.5 rounded-md border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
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
        <Button fullWidth size="lg" loading={loading} onClick={onConfirm}>
          {!isLoggedIn && !guestMode
            ? 'Giriş Yap ve Onayla'
            : !isLoggedIn && guestMode && !guestOtpSent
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
