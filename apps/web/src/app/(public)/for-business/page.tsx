'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, Calendar, Users, BarChart3, CreditCard, Smartphone, Sparkles } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { API_URL } from '@/lib/resolve-url';

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

// API gelmezse gösterilecek varsayılan (admin DB ile aynı başlangıç değerleri).
const FALLBACK_PLANS: Plan[] = [
  { key: 'MONTHLY', label: 'Aylık', months: 1, amountKurus: 49900 },
  { key: 'QUARTERLY', label: '3 Aylık', months: 3, amountKurus: 129900 },
  { key: 'BIANNUAL', label: '6 Aylık', months: 6, amountKurus: 239900 },
  { key: 'ANNUAL', label: 'Yıllık', months: 12, amountKurus: 399900 },
];

function periodLabel(months: number): string {
  if (months === 1) return 'ay';
  if (months === 12) return 'yıl';
  return `${months} ay`;
}

function formatPrice(kurus: number): string {
  return (kurus / 100).toLocaleString('tr-TR');
}

export default function ForBusinessPage() {
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/api/subscription-plans`)
      .then((r) => r.json())
      .then((d) => {
        const list: Plan[] | undefined = d?.data?.plans ?? d?.plans;
        if (active && Array.isArray(list) && list.length > 0) setPlans(list);
      })
      .catch(() => {
        /* sessizce fallback'te kal */
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {/* Hero */}
      <section className="bg-gradient-to-br from-primary-700 via-primary to-primary-500 text-white">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <div className="lg:grid lg:grid-cols-[1fr_auto] lg:gap-16 lg:items-center">
            {/* Left */}
            <div className="max-w-2xl">
              <span className="inline-flex items-center px-3 py-1 mb-6 text-xs font-semibold tracking-wide bg-white/15 rounded-full border border-white/20">
                İşletmeler için
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold leading-[1.1] tracking-tight mb-5">
                Randevularını dijitalleştir,<br />
                <span className="text-primary-100">işini büyüt.</span>
              </h1>
              <p className="text-base sm:text-lg text-white/80 mb-8 leading-relaxed max-w-xl">
                Online randevu, müşteri yönetimi, raporlar ve ödemeler. Hepsi tek panelde.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/register-business">
                  <Button size="lg" className="bg-white text-primary hover:bg-primary-100 font-semibold">
                    30 Gün Ücretsiz Dene
                  </Button>
                </Link>
                <Link href="#pricing">
                  <Button
                    size="lg"
                    variant="outline"
                    className="text-white border-white/30 hover:bg-white/10 hover:border-white/50"
                  >
                    Planları İncele
                  </Button>
                </Link>
              </div>
            </div>

            {/* Right — panel mini preview */}
            <div className="hidden lg:block mt-8 lg:mt-0 shrink-0">
              <div className="bg-white/10 border border-white/20 rounded-3xl p-5 w-64 backdrop-blur-sm">
                <p className="text-xs font-semibold text-white/60 uppercase tracking-widest mb-4">
                  Bugünkü randevular
                </p>
                <div className="space-y-3">
                  {PANEL_PREVIEW.map((item) => (
                    <div key={item.name} className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-white/15 grid place-items-center text-xs font-bold text-white shrink-0">
                        {item.name[0]}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{item.name}</p>
                        <p className="text-xs text-white/60">{item.time} · {item.service}</p>
                      </div>
                      <span className={cn(
                        'ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0',
                        item.confirmed
                          ? 'bg-success/20 text-green-200'
                          : 'bg-white/10 text-white/60'
                      )}>
                        {item.confirmed ? 'Onaylı' : 'Bekliyor'}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between">
                  <span className="text-xs text-white/60">Toplam gelir</span>
                  <span className="text-sm font-bold text-white">₺3.240</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-20">
        <h2 className="text-2xl sm:text-3xl font-bold mb-3">Tüm özellikler dahil</h2>
        <p className="text-ink-dim mb-12 text-sm">Ek ücret yok. Kurulum gerektirmez.</p>
        <div className="grid sm:grid-cols-2 gap-0">
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              className={cn(
                'flex gap-4 py-8',
                i % 2 === 0 ? 'sm:pr-12' : 'sm:pl-12',
                i % 2 === 0 && i < FEATURES.length - 1 && 'sm:border-r border-border-soft',
                i < FEATURES.length - 2 && 'border-b border-border-soft',
              )}
            >
              <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary grid place-items-center shrink-0 mt-0.5">
                <f.icon size={20} />
              </div>
              <div>
                <h3 className="font-semibold mb-1.5">{f.title}</h3>
                <p className="text-sm text-ink-dim leading-relaxed">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-surface-low py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold mb-2">Basit fiyatlandırma</h2>
          <p className="text-ink-dim mb-12 text-sm">İhtiyacına göre seç. İstediğin zaman iptal et.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl">
            {plans.map((p) => {
              const featured = p.months === 6;
              return (
                <div
                  key={p.key}
                  className={cn(
                    'rounded-2xl p-6 flex flex-col transition-transform',
                    featured
                      ? 'bg-primary text-white shadow-lift lg:-translate-y-2 ring-1 ring-primary/20'
                      : 'bg-white border border-border-soft'
                  )}
                >
                  {featured && (
                    <span className="inline-flex self-start items-center rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white mb-3">
                      En Popüler
                    </span>
                  )}
                  <h3 className={cn('font-semibold mb-3', !featured && 'mt-[22px]')}>
                    {p.label}
                  </h3>
                  <p className="text-3xl font-bold tracking-tight">₺{formatPrice(p.amountKurus)}</p>
                  <p className={cn('text-xs mb-5 mt-0.5', featured ? 'text-white/70' : 'text-ink-dim')}>
                    / {periodLabel(p.months)}
                  </p>
                  <ul className="space-y-2.5 text-sm mb-6 flex-1">
                    {PLAN_FEATURES.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <Check
                          size={14}
                          className={featured ? 'text-primary-100 shrink-0' : 'text-success shrink-0'}
                        />
                        <span className={featured ? 'text-white/90' : 'text-ink-mid'}>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/register-business">
                    <Button
                      fullWidth
                      variant={featured ? 'secondary' : 'outline'}
                      className={featured ? '' : 'border-border-DEFAULT'}
                    >
                      Başla
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}

const PANEL_PREVIEW = [
  { name: 'Selin Arslan', time: '10:00', service: 'Kesim', confirmed: true },
  { name: 'Emre Yıldız', time: '11:30', service: 'Boyama', confirmed: true },
  { name: 'Aylin Kaya', time: '13:00', service: 'Fön', confirmed: false },
];

const FEATURES = [
  {
    icon: Calendar,
    title: 'Online Randevu Sistemi',
    desc: 'Müşterilerin 7/24 randevu alabilsin. Çakışma yok, kayıp yok.',
  },
  {
    icon: Users,
    title: 'Müşteri Yönetimi',
    desc: 'Müşteri geçmişi, notlar ve istatistikler tek panelde.',
  },
  {
    icon: BarChart3,
    title: 'Detaylı Raporlar',
    desc: 'Gelir, popüler hizmetler ve doluluk oranını anlık gör.',
  },
  {
    icon: CreditCard,
    title: 'Online Ödeme',
    desc: 'Kart, kapora ya da yerinde ödeme. Esnek seçenekler.',
  },
  {
    icon: Smartphone,
    title: 'Mobil Uygulama',
    desc: 'Hem iOS hem Android, her yerden yönet.',
  },
  {
    icon: Sparkles,
    title: 'Otomatik Hatırlatmalar',
    desc: 'SMS ve push bildirim ile no-show oranını düşür.',
  },
];

const PLAN_FEATURES = [
  'Sınırsız randevu',
  'Tüm raporlar',
  'Personel yönetimi',
  'Online ödeme',
];
