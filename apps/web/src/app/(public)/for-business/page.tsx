'use client';

import Link from 'next/link';
import { Check, Calendar, Users, BarChart3, CreditCard, Smartphone, Sparkles } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

const PLANS: Plan[] = [
  { key: 'MONTHLY', label: 'Aylık', months: 1, amountKurus: 99900 },
  { key: 'QUARTERLY', label: '3 Aylık', months: 3, amountKurus: 285000 },
  { key: 'BIANNUAL', label: '6 Aylık', months: 6, amountKurus: 540000 },
  { key: 'ANNUAL', label: 'Yıllık', months: 12, amountKurus: 999000 },
];

function periodLabel(months: number): string {
  if (months === 1) return '1 aylık';
  return `${months} aylık`;
}

function formatPrice(kurus: number): string {
  return (kurus / 100).toLocaleString('tr-TR');
}

function planLabel(plan: Plan): string {
  return PLANS.find((p) => p.key === plan.key)?.label ?? plan.label;
}

export default function ForBusinessPage() {
  const monthlyPlan = PLANS[0];

  return (
    <>
      <section className="bg-gradient-to-br from-primary-700 via-primary to-primary-500 text-white">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <div className="lg:grid lg:grid-cols-[1fr_auto] lg:gap-16 lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center px-3 py-1 mb-6 text-xs font-semibold tracking-wide bg-white/15 rounded-full border border-white/20">
                İşletmeler için
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold leading-[1.1] tracking-tight mb-5">
                Randevularını dijitalleştir,
                <br />
                <span className="text-primary-100">işini büyüt.</span>
              </h1>
              <p className="text-base sm:text-lg text-white/80 mb-8 leading-relaxed max-w-xl">
                Online randevu, müşteri yönetimi, raporlar ve ödemeler. Hepsi tek panelde.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/register-business">
                  <Button size="lg" className="bg-white text-primary hover:bg-primary-100 font-semibold">
                    İlk 45 Gün Sadece 1 TL
                  </Button>
                </Link>
                <Link href="#pricing">
                  <Button
                    size="lg"
                    variant="outline"
                    className="text-white border-white/30 hover:bg-white/10 hover:border-white/50"
                  >
                    Paketleri İncele
                  </Button>
                </Link>
              </div>
            </div>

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
                        <p className="text-xs text-white/60">
                          {item.time} · {item.service}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0',
                          item.confirmed ? 'bg-success/20 text-green-200' : 'bg-white/10 text-white/60',
                        )}
                      >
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

      <section id="pricing" className="bg-surface-low py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold mb-2">Tek paket, tüm işletme araçları dahil</h2>
          <p className="text-ink-dim mb-12 text-sm">
            Tüm özellikler aynı pakette açık gelir. Sadece abonelik süresini seçersin; fiyat buna göre değişir.
          </p>

          <div className="rounded-3xl border border-primary/15 bg-white p-5 sm:p-6 shadow-soft mb-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-2xl">
                <span className="inline-flex rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">
                  Tüm İşletme Paneli
                </span>
                <p className="mt-4 text-sm leading-relaxed text-ink-mid">
                  Randevu akışından müşteri takibine, personel yönetiminden rapor ekranlarına kadar tüm araçlar tek
                  abonelik içinde gelir.
                </p>
              </div>
              <div className="w-full lg:w-[280px] rounded-2xl border border-border-soft bg-primary-50/40 p-4 shrink-0">
                <p className="text-sm font-semibold text-ink">İlk 45 gün sadece 1 TL</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-dim">
                  İşletmeni kur, hizmetlerini ekle, takvimini aç ve tüm sistemi gerçek kullanımla dene.
                </p>
                <Link href="/register-business" className="mt-4 block">
                  <Button fullWidth>45 Gün 1 TL ile Başla</Button>
                </Link>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {PLANS.map((plan) => {
              const featured = plan.key === 'QUARTERLY';
              const listPrice = monthlyPlan.amountKurus * plan.months;
              const hasDiscount = plan.months > 1 && listPrice > plan.amountKurus;
              const perMonth = Math.round(plan.amountKurus / plan.months);

              return (
                <div
                  key={plan.key}
                  className={cn(
                    'rounded-2xl border p-5 shadow-soft bg-white',
                    featured ? 'border-primary ring-2 ring-primary/10' : 'border-border-soft',
                  )}
                >
                  {featured && (
                    <span className="inline-flex rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white">
                      En Çok Tercih Edilen
                    </span>
                  )}
                  <h3 className={cn('text-xl font-bold text-ink', featured ? 'mt-3' : 'mt-8')}>
                    {planLabel(plan)}
                  </h3>
                  <div className="mt-4 min-h-[76px]">
                    {hasDiscount && (
                      <p className="text-sm font-medium text-ink-dim line-through">
                        {formatPrice(listPrice)} TL
                      </p>
                    )}
                    <p className="text-4xl font-extrabold tracking-tight text-ink">
                      {formatPrice(plan.amountKurus)}
                      <span className="ml-1 text-lg font-semibold">TL</span>
                    </p>
                  </div>
                  <p className="mt-2 text-sm text-ink-dim">KDV dahil. {periodLabel(plan.months)} erişim.</p>
                  <p className="mt-1 text-xs text-ink-dim">Aylık ortalama {formatPrice(perMonth)} TL</p>
                </div>
              );
            })}
          </div>

          <div className="mt-5 rounded-3xl border border-border-soft bg-white p-5 sm:p-6 shadow-soft">
            <p className="text-sm font-semibold text-ink mb-4">Pakete dahil olanlar</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3">
              {PACKAGE_FEATURES.map((feature) => (
                <div key={feature} className="flex items-start gap-2.5">
                  <Check size={15} className="text-success mt-0.5 shrink-0" />
                  <span className="text-sm leading-relaxed text-ink-mid">{feature}</span>
                </div>
              ))}
            </div>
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
    desc: 'WhatsApp, SMS ve push bildirim ile no-show oranını düşür.',
  },
];

const PACKAGE_FEATURES = [
  'Mobil + web işletme paneli',
  'WhatsApp / SMS randevu onayı ve hatırlatma',
  'Personel ekleme ve çalışma saatleri',
  'Takvim görünümü ve randevu yönetimi',
  'Müşteri listesi ve geçmiş takibi',
  'Gelir, randevu ve performans raporları',
  'QR ve paylaşılabilir rezervasyon linkleri',
];
