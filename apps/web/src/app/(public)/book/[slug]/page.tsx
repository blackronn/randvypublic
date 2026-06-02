'use client';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Check, Calendar, Clock, User as UserIcon } from '@/components/icons';
import { useBusiness, useAvailability } from '@/hooks/useBusinesses';
import { useCreateAppointment } from '@/hooks/useAppointments';
import { useBookingStore } from '@/stores/booking.store';
import { useAuthStore } from '@/stores/auth.store';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatPrice, formatDuration, cn } from '@/lib/utils';
import type { BusinessService, BusinessStaff } from '@/types';

type Step = 'service' | 'staff' | 'datetime' | 'confirm';

export default function BookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServiceId = searchParams.get('serviceId');

  const { user } = useAuthStore();
  const { data: business, isLoading } = useBusiness(slug);
  const booking = useBookingStore();
  const create = useCreateAppointment();

  const [step, setStep] = useState<Step>('service');
  const [error, setError] = useState<string | null>(null);

  // Initialize from URL serviceId
  useEffect(() => {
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
  }, [initialServiceId, business]);

  if (isLoading || !business) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <Skeleton className="h-8 w-40 mb-6" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const eligibleStaff = (business.staff ?? []).filter((s) => {
    if (!booking.service) return true;
    if (!s.services || s.services.length === 0) return true;
    return s.services.some((x) => x.id === booking.service!.id);
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <Link href={`/salon/${slug}`} className="inline-flex items-center gap-1 text-sm text-ink-dim hover:text-primary mb-6">
        <ArrowLeft size={14} /> {business.name}'e dön
      </Link>

      {/* Stepper */}
      <Stepper current={step} />

      <div className="bg-white rounded-2xl border border-border-soft p-6 mt-6">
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
            staffId={booking.staff.id}
            selectedDate={booking.date}
            selectedTime={booking.startTime}
            onBack={() => setStep('staff')}
            onPick={(date, time) => {
              booking.set({ date, startTime: time });
              setStep('confirm');
            }}
          />
        )}

        {step === 'confirm' && booking.service && booking.staff && booking.startTime && (
          <ConfirmStep
            business={business}
            service={booking.service}
            staff={booking.staff}
            startTime={booking.startTime}
            notes={booking.notes}
            onNotesChange={(v) => booking.set({ notes: v })}
            onBack={() => setStep('datetime')}
            error={error}
            loading={create.isPending}
            onConfirm={async () => {
              setError(null);
              if (!user) {
                router.push(`/login?redirect=/book/${slug}`);
                return;
              }
              try {
                await create.mutateAsync({
                  businessId: business.id,
                  staffId: booking.staff!.id,
                  serviceId: booking.service!.id,
                  startTime: booking.startTime!,
                  notes: booking.notes || undefined,
                });
                booking.reset();
                router.push('/account/appointments?just=1');
              } catch (e: any) {
                setError(e.response?.data?.error ?? 'Randevu oluşturulamadı');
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
    { id: 'datetime', label: 'Tarih & Saat' },
    { id: 'confirm', label: 'Onay' },
  ];
  const idx = steps.findIndex((s) => s.id === current);
  return (
    <div className="flex items-center justify-between">
      {steps.map((s, i) => (
        <div key={s.id} className="flex-1 flex items-center">
          <div className={cn(
            'w-8 h-8 rounded-full grid place-items-center text-sm font-semibold',
            i <= idx ? 'bg-primary text-white' : 'bg-surface-low text-ink-dim',
          )}>
            {i < idx ? <Check size={14} /> : i + 1}
          </div>
          <span className={cn('ml-2 text-xs sm:text-sm hidden sm:inline', i <= idx ? 'text-ink' : 'text-ink-dim')}>
            {s.label}
          </span>
          {i < steps.length - 1 && (
            <div className={cn('flex-1 h-0.5 mx-2', i < idx ? 'bg-primary' : 'bg-surface-low')} />
          )}
        </div>
      ))}
    </div>
  );
}

function ServiceStep({ services, selectedId, onPick }: { services: BusinessService[]; selectedId?: string; onPick: (s: BusinessService) => void }) {
  return (
    <div>
      <h2 className="text-xl font-semibold mb-4">Hizmet seç</h2>
      <div className="space-y-2">
        {services.map((s) => (
          <button
            key={s.id}
            onClick={() => onPick(s)}
            className={cn(
              'w-full flex items-center justify-between p-4 rounded-lg border text-left transition-colors',
              selectedId === s.id ? 'border-primary bg-primary-100/30' : 'border-border-soft hover:border-primary',
            )}
          >
            <div>
              <div className="font-medium">{s.name}</div>
              <div className="text-xs text-ink-dim mt-1">{formatDuration(s.durationMinutes)}</div>
            </div>
            <span className="font-semibold text-primary">{formatPrice(s.price)}</span>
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
        <h2 className="text-xl font-semibold">Personel seç</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>
      {staff.length === 0 ? (
        <div className="text-center py-10 text-ink-dim">Bu hizmeti veren personel yok.</div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {staff.map((s) => (
            <button
              key={s.id}
              onClick={() => onPick(s)}
              className={cn(
                'flex items-center gap-3 p-4 rounded-lg border text-left transition-colors',
                selectedId === s.id ? 'border-primary bg-primary-100/30' : 'border-border-soft hover:border-primary',
              )}
            >
              <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={48} />
              <div>
                <div className="font-medium">{s.firstName} {s.lastName}</div>
                {s.bio && <div className="text-xs text-ink-dim line-clamp-1">{s.bio}</div>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DateTimeStep({ businessId, serviceId, staffId, selectedDate, selectedTime, onBack, onPick }: {
  businessId: string;
  serviceId: string;
  staffId: string;
  selectedDate: string | null;
  selectedTime: string | null;
  onBack: () => void;
  onPick: (date: string, isoTime: string) => void;
}) {
  const today = useMemo(() => new Date(), []);
  const [date, setDate] = useState(selectedDate ?? today.toISOString().slice(0, 10));
  const next14 = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [today]);

  const { data: slots, isLoading } = useAvailability({ businessId, serviceId, staffId, date });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Tarih & Saat seç</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2 mb-4">
        {next14.map((d) => {
          const iso = d.toISOString().slice(0, 10);
          return (
            <button
              key={iso}
              onClick={() => setDate(iso)}
              className={cn(
                'shrink-0 w-16 py-3 rounded-lg text-center border text-sm transition-colors',
                date === iso ? 'border-primary bg-primary text-white' : 'border-border-soft hover:border-primary',
              )}
            >
              <div className="text-[10px] uppercase opacity-80">
                {d.toLocaleDateString('tr-TR', { weekday: 'short' })}
              </div>
              <div className="text-base font-semibold">{d.getDate()}</div>
              <div className="text-[10px] opacity-70">
                {d.toLocaleDateString('tr-TR', { month: 'short' })}
              </div>
            </button>
          );
        })}
      </div>

      <h3 className="font-medium text-sm mb-3 text-ink-mid">Uygun saatler</h3>
      {isLoading ? (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {[...Array(12)].map((_, i) => <Skeleton key={i} className="h-10" />)}
        </div>
      ) : (slots ?? []).length === 0 ? (
        <div className="text-center py-10 text-ink-dim">Bu gün için uygun saat yok.</div>
      ) : (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {slots!
            .filter((s) => s.available)
            .map((s) => {
              const time = new Date(s.startTime).toLocaleTimeString('tr-TR', {
                hour: '2-digit',
                minute: '2-digit',
              });
              const isSelected = selectedTime === s.startTime;
              return (
                <button
                  key={s.startTime}
                  onClick={() => onPick(date, s.startTime)}
                  className={cn(
                    'h-10 rounded-md border text-sm transition-colors',
                    isSelected ? 'border-primary bg-primary text-white' : 'border-border-soft hover:border-primary',
                  )}
                >
                  {time}
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}

function ConfirmStep({ business, service, staff, startTime, notes, onNotesChange, onBack, onConfirm, loading, error }: {
  business: { name: string };
  service: BusinessService;
  staff: BusinessStaff;
  startTime: string;
  notes: string;
  onNotesChange: (v: string) => void;
  onBack: () => void;
  onConfirm: () => void;
  loading: boolean;
  error: string | null;
}) {
  const start = new Date(startTime);
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Randevunu onayla</h2>
        <button onClick={onBack} className="text-sm text-ink-dim hover:text-primary">← Geri</button>
      </div>

      <div className="space-y-3 mb-5">
        <Row icon={<UserIcon size={16} />} label="Personel" value={`${staff.firstName} ${staff.lastName}`} />
        <Row icon={<Calendar size={16} />} label="Tarih" value={start.toLocaleDateString('tr-TR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} />
        <Row icon={<Clock size={16} />} label="Saat" value={start.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} />
      </div>

      <div className="bg-surface-low rounded-lg p-4 mb-5">
        <div className="flex justify-between items-start">
          <div>
            <div className="text-sm text-ink-dim">{business.name}</div>
            <div className="font-semibold">{service.name}</div>
            <div className="text-xs text-ink-dim mt-1">{formatDuration(service.durationMinutes)}</div>
          </div>
          <div className="text-lg font-bold text-primary">{formatPrice(service.price)}</div>
        </div>
      </div>

      <div className="mb-5">
        <label className="text-sm font-medium text-ink-mid mb-1.5 block">Not (opsiyonel)</label>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="İşletmeye iletmek istediğin bir şey?"
          className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-danger">{error}</div>}

      <Button fullWidth size="lg" loading={loading} onClick={onConfirm}>
        Randevuyu Onayla — {formatPrice(service.price)}
      </Button>
    </div>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-8 h-8 grid place-items-center rounded-full bg-primary-100 text-primary">{icon}</span>
      <span className="text-ink-dim">{label}:</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
