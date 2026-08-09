import type { Metadata } from 'next';
import Link from 'next/link';
import { Search, Star, MapPin, Bell, Calendar, Heart, Zap, Globe, Briefcase, ChevronRight } from '@/components/icons';
import { HeroParticles } from '@/components/HeroParticles';
import { AppBadges } from '@/components/app/AppBadges';
import { RandvyLogo } from '@/components/brand/RandvyLogo';

export const metadata: Metadata = {
  title: 'Randvy Mobil Uygulama — Randevunu Cebinden Al',
  description:
    'Randvy uygulaması ile kuaför, berber, güzellik merkezi ve spa randevunu saniyeler içinde '
    + 'cebinden al. Favori salonların, bildirimlerle hiç kaçırmayacağın randevuların hep elinin '
    + 'altında. App Store\'da yayında, Google Play yakında.',
  alternates: { canonical: '/uygulama' },
  openGraph: {
    type: 'website',
    url: '/uygulama',
    title: 'Randvy Mobil Uygulama | Randevunu Cebinden Al',
    description: 'Salon ara, randevu al, bildirimle hatırla — hepsi tek uygulamada. App Store\'da yayında.',
  },
};

const FEATURES = [
  {
    icon: Search,
    title: 'Yakınındaki Salonları Keşfet',
    body: 'Konumuna göre en iyi kuaför, berber, güzellik merkezi ve spa\'ları anında listele, karşılaştır.',
  },
  {
    icon: Calendar,
    title: 'Anında Randevu Al',
    body: 'Uygun saati gör, tek dokunuşla randevunu oluştur. Telefonla arama, bekleme yok.',
  },
  {
    icon: Bell,
    title: 'Randevunu Kaçırma',
    body: 'Akıllı bildirimlerle randevu saatinden önce hatırlatma al, plan değişikliklerinden anında haberdar ol.',
  },
  {
    icon: Heart,
    title: 'Favorilerin Bir Tık Uzağında',
    body: 'Sevdiğin salonları favorile, geçmiş randevularını gör, tekrar randevu almak saniyeler sürsün.',
  },
];

export default function AppPage() {
  return (
    <>
      {/* Hero */}
      <section className="relative bg-gradient-to-br from-primary-700 via-primary to-primary-500 text-white overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 -left-16 h-72 w-72 rounded-full bg-primary-300/30 blur-3xl motion-safe:animate-blob-drift" />
          <div className="absolute top-8 right-0 h-80 w-80 rounded-full bg-white/10 blur-3xl motion-safe:animate-blob-drift [animation-delay:-5s]" />
          <div className="absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-primary-400/25 blur-3xl motion-safe:animate-blob-drift [animation-delay:-9s]" />
        </div>
        <HeroParticles />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary-800/30 via-transparent to-transparent" />

        <div className="relative max-w-container mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            {/* Left — copy + badges */}
            <div className="text-center lg:text-left">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 mb-6 text-xs font-semibold tracking-wide bg-white/15 rounded-full border border-white/20">
                <Zap size={13} /> Yeni
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold leading-[1.1] tracking-tight mb-5">
                Randvy artık cebinde
              </h1>
              <p className="text-white/85 text-base sm:text-lg max-w-md mx-auto lg:mx-0 mb-8">
                Salon ara, uygun saati gör, tek dokunuşla randevunu al. Kuaförden spa&apos;ya,
                Türkiye&apos;nin yeni nesil randevu deneyimi artık cebinde.
              </p>
              <div className="flex justify-center lg:justify-start">
                <AppBadges />
              </div>
              <p className="mt-4 text-xs text-white/60">
                App Store&apos;da yayında · Google Play sürümü yakında
              </p>

              {/* Web / işletme yönlendirmeleri — rozetlerin hemen altında, ikincil ağırlıkta */}
              <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-white/25 bg-white/10 text-sm font-medium text-white/90 hover:bg-white/20 hover:border-white/40 transition-colors backdrop-blur-sm"
                >
                  <Globe size={14} />
                  Web&apos;den göz at
                  <ChevronRight size={13} />
                </Link>
                <Link
                  href="/for-business"
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-white/25 bg-white/10 text-sm font-medium text-white/90 hover:bg-white/20 hover:border-white/40 transition-colors backdrop-blur-sm"
                >
                  <Briefcase size={14} />
                  İşletmen mi var?
                  <ChevronRight size={13} />
                </Link>
              </div>
            </div>

            {/* Right — phone mockup */}
            <div className="flex justify-center lg:justify-end">
              <PhoneMockup />
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <div className="text-center max-w-xl mx-auto mb-12">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink mb-3">
            Randevu almanın en hızlı yolu
          </h2>
          <p className="text-ink-dim">
            Web&apos;de yaptığın her şey artık uygulamada — daha hızlı, daha akıcı, hep cebinde.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-border-soft bg-white p-6 shadow-soft hover:shadow-card transition-shadow"
            >
              <div className="w-11 h-11 rounded-xl bg-primary-50 text-primary flex items-center justify-center mb-4">
                <f.icon size={20} />
              </div>
              <h3 className="font-semibold text-ink mb-1.5">{f.title}</h3>
              <p className="text-sm text-ink-dim leading-relaxed">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="border-t border-border-soft bg-surface-low">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="rounded-3xl bg-ink text-white px-6 sm:px-12 py-10 sm:py-12 flex flex-col lg:flex-row items-center gap-8 lg:gap-12 overflow-hidden relative">
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <div className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-primary-500/25 blur-3xl" />
            </div>
            <div className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/app-icon.png"
                alt="Randvy uygulama ikonu"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-[22%] shadow-lift"
              />
            </div>
            <div className="relative flex-1 text-center lg:text-left">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mb-2">
                Şimdi indir, ilk randevunu bugün al
              </h2>
              <p className="text-white/70 text-sm sm:text-base">
                App Store&apos;dan ücretsiz indir. Google Play sürümü çok yakında.
              </p>
            </div>
            <div className="relative shrink-0 flex justify-center">
              <AppBadges />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function PhoneMockup() {
  const chips = ['Kuaför', 'Berber', 'Spa', 'Tırnak'];
  return (
    <div className="relative w-[240px] sm:w-[280px] select-none" aria-hidden>
      <div className="relative rounded-[2.4rem] border-[6px] border-ink bg-ink shadow-lift overflow-hidden aspect-[9/19]">
        <div className="absolute top-0 inset-x-0 h-6 flex justify-center z-10">
          <div className="w-24 h-5 bg-ink rounded-b-2xl" />
        </div>
        <div className="absolute inset-0 bg-white flex flex-col">
          <div className="h-9" />
          <div className="px-4 pb-3">
            <RandvyLogo size="sm" />
          </div>
          <div className="mx-4 h-9 rounded-full bg-surface-low border border-border-soft flex items-center px-3 gap-2 text-ink-dim">
            <Search size={13} />
            <span className="text-[11px]">Salon, hizmet veya şehir ara...</span>
          </div>
          <div className="flex gap-1.5 px-4 mt-3">
            {chips.map((c, i) => (
              <span
                key={c}
                className={`shrink-0 px-2.5 h-6 rounded-full text-[10px] font-medium flex items-center ${
                  i === 0 ? 'bg-primary text-white' : 'bg-primary-50 text-primary'
                }`}
              >
                {c}
              </span>
            ))}
          </div>
          <div className="mx-4 mt-3.5 rounded-xl border border-border-soft overflow-hidden shadow-soft">
            <div className="h-16 bg-gradient-to-br from-primary-400 to-primary-700" />
            <div className="p-2.5">
              <div className="h-2.5 w-2/3 bg-ink/10 rounded mb-2" />
              <div className="flex items-center gap-1 text-star text-[10px]">
                <Star size={11} fill="currentColor" /> 4.9
                <span className="text-ink-dim ml-0.5">(212)</span>
              </div>
            </div>
          </div>
          <div className="mx-4 mt-2.5 rounded-xl border border-border-soft overflow-hidden shadow-soft">
            <div className="h-16 bg-gradient-to-br from-secondary/50 to-primary-300" />
            <div className="p-2.5 flex items-center justify-between">
              <div className="h-2.5 w-1/2 bg-ink/10 rounded" />
              <MapPin size={12} className="text-ink-dim" />
            </div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-4 -right-4 w-14 h-14 rounded-2xl shadow-lift ring-4 ring-white overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/app-icon.png" alt="" className="w-full h-full object-cover" />
      </div>
    </div>
  );
}
