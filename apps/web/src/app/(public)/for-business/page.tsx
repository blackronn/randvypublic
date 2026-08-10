import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { JsonLd } from '@/components/seo/JsonLd';
import { faqJsonLd } from '@/lib/seo';
import { API_URL } from '@/lib/resolve-url';
import { cn } from '@/lib/utils';

// Fiyatlar admin panelinden degistirilebildigi icin sayfa saatlik yenilenir.
export const revalidate = 3600;

export const metadata: Metadata = {
  // Kok layout '%s | Randvy' template'i uyguluyor, baslikta tekrar yazmiyoruz.
  title: 'İşletmeler İçin Randevu Programı — Kuaför, Berber ve Güzellik Salonu',
  description:
    'Randvy sadece randevu programı değil; salonunu arayan müşterinin seni bulduğu yer. '
    + 'Online randevu, personel ve takvim yönetimi, WhatsApp hatırlatma, raporlar ve kişiye '
    + 'özel temsilci tek pakette. Komisyon yok, taahhüt yok.',
  alternates: { canonical: '/for-business' },
  openGraph: {
    type: 'website',
    url: '/for-business',
    title: 'İşletmeler İçin Randevu Programı | Randvy',
    description:
      'Randevu yönetimi + yeni müşteri, tek pakette. Komisyon yok, taahhüt yok.',
  },
};

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

// API'ye ulasilamazsa sayfa fiyatsiz kalmasin diye son bilinen web fiyatlari.
// Asil kaynak her zaman SubscriptionPlanConfig tablosudur; buradaki degerler
// yalnizca fallback'tir.
//
// NOT: Bunlar WEB (iyzico) fiyatlaridir. Mobil uygulamada gorunen tutarlar
// App Store / Google Play komisyonunu karsilamak icin daha yuksektir ve
// magazadan gelir (apps/mobile/.../abonelik.tsx). Iki fiyatin farkli olmasi
// beklenen durumdur.
const FALLBACK_PLANS: Plan[] = [
  { key: 'MONTHLY', label: 'Aylık', months: 1, amountKurus: 99900 },
  { key: 'QUARTERLY', label: '3 Aylık', months: 3, amountKurus: 285000 },
  { key: 'BIANNUAL', label: '6 Aylık', months: 6, amountKurus: 540000 },
  { key: 'ANNUAL', label: 'Yıllık', months: 12, amountKurus: 999000 },
];

/**
 * Fiyatlar DB'den gelir. Daha once bu sayfada sabit bir dizi vardi; admin
 * panelinden fiyat degistirildiginde sayfa eski tutari gostermeye devam
 * ediyordu. Sayfa artik iyzico tahsilatinin kullandigi ayni kaynagi okuyor.
 */
async function fetchPlans(): Promise<Plan[]> {
  try {
    const res = await fetch(`${API_URL}/api/subscription-plans`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return FALLBACK_PLANS;
    const json = (await res.json()) as { data?: { plans?: Plan[] } };
    const plans = json.data?.plans;
    if (!Array.isArray(plans) || plans.length === 0) return FALLBACK_PLANS;
    // Gunluk test plani musteriye gosterilmez.
    const visible = plans.filter((plan) => plan.key !== 'TEST_DAILY');
    return visible.length > 0 ? visible : FALLBACK_PLANS;
  } catch {
    return FALLBACK_PLANS;
  }
}

function formatTL(kurus: number): string {
  return `₺${Math.round(kurus / 100).toLocaleString('tr-TR')}`;
}

interface FeatureGroup {
  title: string;
  spotlight?: boolean;
  items: { label: string; note?: string }[];
}

const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: 'Yeni müşteri',
    spotlight: true,
    items: [
      { label: "Randvy'de listelenme", note: 'Semtinde salon arayan müşteri seni bulur' },
      { label: 'Paylaşılabilir rezervasyon linki', note: 'Instagram bio, WhatsApp, her yere koyabilirsin' },
      { label: 'QR kod', note: 'Dükkâna as, okutan direkt randevu alsın' },
      { label: 'Müşteri yorumları ve puan' },
      { label: 'İş galerisi / portfolyo' },
      { label: 'Kampanya ve indirim tanımlama' },
    ],
  },
  {
    title: 'Randevu ve takvim',
    items: [
      { label: 'Mobil ve web işletme paneli', note: 'Telefondan da bilgisayardan da aynı panel' },
      { label: 'Günlük ve haftalık takvim görünümü' },
      { label: 'Randevu onay, erteleme ve iptal' },
      { label: 'WhatsApp ve SMS hatırlatma', note: 'Gelmeyen müşteri sayısı düşer' },
      { label: 'Google Takvim senkronizasyonu' },
      { label: 'İzin ve tatil günü yönetimi' },
    ],
  },
  {
    title: 'Ekip ve hizmetler',
    items: [
      { label: 'Sınırsız personel', note: 'Kaç kişi olursan ol fiyat değişmez' },
      { label: 'Personel bazlı çalışma saatleri' },
      { label: 'Sınırsız hizmet ve kategori' },
      { label: 'Personel performans takibi' },
    ],
  },
  {
    title: 'Müşteri, kasa ve destek',
    items: [
      { label: 'Müşteri listesi ve ziyaret geçmişi', note: 'Kim ne zaman geldi, ne yaptırdı' },
      { label: 'Adisyon ve kasa kaydı', note: 'Nakit, kart, online — hepsi tek yerde' },
      { label: 'Gelir ve randevu raporları' },
      { label: 'Kişiye özel temsilci', note: 'Her zaman ulaşabileceğin, seni tanıyan tek kişi' },
    ],
  },
];

const PACK_BADGES = ['Kurulum yok', 'Komisyon yok', 'Taahhüt yok', 'Kişiye özel temsilci'];

const FAQ: { q: string; a: string }[] = [
  {
    q: 'Randevu başına komisyon alıyor musunuz?',
    a: 'Hayır. Sadece abonelik ücreti alıyoruz. Randvy üzerinden gelen müşteriden de, senin kendi '
      + 'müşterinden de komisyon kesilmez. Kazandığın para tamamen senin kalır.',
  },
  {
    q: '1 ay ücretsiz denemeden nasıl yararlanırım?',
    a: '1 ay ücretsiz deneme yalnızca App Store veya Google Play üzerinden abonelik başlatan '
      + 'uygun yeni aboneler için geçerlidir. Web üzerinden alınan abonelikler iyzico ile '
      + 'satın alındığı anda ücretli olarak başlar.',
  },
  {
    q: 'Kişiye özel temsilci ne demek?',
    a: 'Her işletmeye bir temsilci atanır. Kurulumdan sonra da aynı kişiyle konuşursun; her '
      + 'seferinde durumu baştan anlatmak zorunda kalmazsın. İstediğin zaman doğrudan '
      + 'ulaşabilirsin, çağrı merkezi sırası yok.',
  },
  {
    q: 'Mevcut müşterilerimi nasıl taşırım?',
    a: 'Müşterilerini panele elle ekleyebilirsin ya da listeni temsilcine gönderirsen aktarımı '
      + 'biz yaparız. Geçmiş kayıt olmadan da başlayabilirsin — sistem ilk randevudan itibaren '
      + 'her müşterinin geçmişini kendisi tutmaya başlar.',
  },
  {
    q: 'Personelim de kullanabilir mi? Ek ücret var mı?',
    a: 'Evet, kullanabilir ve ek ücret yok. Her personeli kendi çalışma saatleriyle tanımlarsın, '
      + 'kendi takvimini görür. Kaç kişi eklersen ekle fiyat değişmez.',
  },
  {
    q: 'Bilgisayardan pek anlamıyorum, kullanabilir miyim?',
    a: 'Kurulum yok, indirilecek program yok. Telefondan uygulamayı açıp kaydolursun. Takvim, '
      + 'randevu defterindeki sayfanın aynısı gibi çalışır. Takıldığın yerde temsilcine '
      + 'yazarsın, birlikte hallederiz.',
  },
  {
    q: 'Aboneliğimi iptal edersem randevularım ne olur?',
    a: 'Ödediğin dönem bitene kadar panel açık kalır ve randevuların çalışmaya devam eder. Süre '
      + 'dolduğunda salon sayfan yayından kalkar, ama verilerin silinmez — geri döndüğünde '
      + 'müşterilerin, hizmetlerin ve geçmişin yerinde durur.',
  },
  {
    q: 'Aboneliğimi nereden iptal ederim?',
    a: 'İşletme panelindeki Abonelik sayfasından tek tıkla. Telefon etmen, mail atman ya da '
      + 'gerekçe bildirmen gerekmez.',
  },
];

function Tick() {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-success/10 ring-1 ring-success/30"
    >
      <Check size={11} className="text-success" strokeWidth={3} />
    </span>
  );
}

export default async function ForBusinessPage() {
  const plans = await fetchPlans();
  const monthlyPlan = plans.find((plan) => plan.months === 1) ?? plans[0];
  const monthlyPerMonth = monthlyPlan ? monthlyPlan.amountKurus / monthlyPlan.months : 0;
  const bestPlan = plans.reduce(
    (best, plan) => (plan.months > best.months ? plan : best),
    plans[0],
  );

  return (
    <>
      <JsonLd data={faqJsonLd(FAQ)} />

      <section className="bg-gradient-to-br from-primary-700 via-primary to-primary-500 text-white">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <div className="lg:grid lg:grid-cols-[1fr_auto] lg:gap-16 lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center px-3 py-1 mb-6 text-xs font-semibold tracking-wide bg-white/15 rounded-full border border-white/20">
                İşletmeler için
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold leading-[1.1] tracking-tight mb-5">
                Randevu programı satmıyoruz.
                <br />
                <span className="text-primary-100">Sana müşteri getiriyoruz.</span>
              </h1>
              <p className="text-base sm:text-lg text-white/80 mb-8 leading-relaxed max-w-xl">
                Diğer programlar zaten senin olan müşterileri düzenler. Randvy hem işletme panelin,
                hem de yeni müşterilerin seni bulduğu yer.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/register-business">
                  <Button size="lg" className="bg-white text-primary hover:bg-primary-100 font-semibold">
                    İşletme Hesabı Aç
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
              <p className="mt-5 text-xs text-white/60">
                Kurulum yok · Komisyon yok · İstediğin an bırak
              </p>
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

      {/* ── Pakete dahil olanlar ─────────────────────────────────────── */}
      <section className="bg-white py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-2">
            Tek paket. Kilitli özellik yok.
          </h2>
          <p className="text-ink-dim text-sm max-w-2xl mb-10">
            Başlangıç, standart, pro diye bölmüyoruz. Hangi süreyi seçersen seç, aşağıdaki
            her şey açık gelir.
          </p>

          <div className="overflow-hidden rounded-3xl border border-border-soft shadow-soft">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 bg-primary px-6 py-5 text-white sm:px-8">
              <p className="text-lg font-bold">Randvy İşletme</p>
              <p className="text-xs text-white/70">
                Sürüm farkı yok · Modül ücreti yok · Kullanıcı başı ücret yok
              </p>
            </div>

            <div className="grid gap-px bg-border-soft md:grid-cols-2">
              {FEATURE_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className={cn('px-6 py-7 sm:px-8', group.spotlight ? 'bg-primary-50/50' : 'bg-white')}
                >
                  <div className="mb-5 flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        'text-[11px] font-semibold uppercase tracking-[0.14em]',
                        group.spotlight ? 'text-primary-700' : 'text-ink-dim',
                      )}
                    >
                      {group.title}
                    </p>
                    {group.spotlight && (
                      <span className="rounded-full border border-primary/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-700">
                        Sadece Randvy&apos;de
                      </span>
                    )}
                  </div>

                  <ul className="flex flex-col gap-3.5">
                    {group.items.map((item) => (
                      <li key={item.label} className="flex items-start gap-3">
                        <Tick />
                        <span className="min-w-0">
                          <span className="block text-[15px] font-medium leading-snug text-ink">
                            {item.label}
                          </span>
                          {item.note && (
                            <span className="mt-0.5 block text-[13px] leading-snug text-ink-dim">
                              {item.note}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-x-7 gap-y-2 border-t border-border-soft bg-white px-6 py-5 sm:px-8">
              {PACK_BADGES.map((badge) => (
                <span key={badge} className="flex items-center gap-2 text-[13px] font-medium text-ink-mid">
                  <Tick />
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Fiyat ────────────────────────────────────────────────────── */}
      <section id="pricing" className="bg-surface-low py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-2">
            Ne kadar bağlanacağını sen seç.
          </h2>
          <p className="text-ink-dim text-sm max-w-2xl mb-10">
            Özellikler her planda aynı, tek değişen süre. Uzun dönem seçersen aylık maliyet düşer.
            Web abonelikleri satın alındığı anda başlar.
          </p>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan) => {
              const perMonth = plan.amountKurus / plan.months;
              const saving = monthlyPerMonth > 0
                ? Math.round(100 - (perMonth / monthlyPerMonth) * 100)
                : 0;
              const featured = plan.key === bestPlan?.key && plans.length > 1;

              return (
                <div
                  key={plan.key}
                  className={cn(
                    'relative flex flex-col rounded-2xl border bg-white p-5 shadow-soft',
                    featured ? 'border-primary ring-2 ring-primary/10' : 'border-border-soft',
                  )}
                >
                  {featured && (
                    <span className="absolute -top-2.5 left-5 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white">
                      En Avantajlı
                    </span>
                  )}

                  <p className={cn(
                    'text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-dim',
                    featured && 'mt-2',
                  )}>
                    {plan.label}
                  </p>

                  <p className="mt-3 text-[2rem] font-extrabold leading-none tracking-tight text-ink tabular-nums">
                    {formatTL(plan.amountKurus)}
                  </p>
                  <p className="mt-2 text-sm text-ink-dim tabular-nums">
                    ayda {formatTL(perMonth)}
                  </p>

                  <p className={cn(
                    'mt-2 text-xs font-semibold',
                    saving > 0 ? 'text-success' : 'text-transparent',
                  )}>
                    {saving > 0 ? `%${saving} daha ucuz` : '—'}
                  </p>

                  <Link href="/register-business" className="mt-5 block">
                    <Button fullWidth variant={featured ? 'primary' : 'outline'}>
                      Bu planı seç
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <p className="border-l-2 border-primary pl-4 text-sm font-medium text-ink">
              1 ay ücretsiz deneme, yalnızca App Store ve Google Play üzerinden abonelik başlatan
              uygun yeni aboneler için geçerlidir.
            </p>
            <p className="border-l-2 border-border-soft pl-4 text-sm text-ink-dim">
              Fiyatlara KDV dâhildir. Ödeme iyzico altyapısıyla güvenle alınır.
            </p>
            <p className="border-l-2 border-border-soft pl-4 text-sm text-ink-dim">
              İptal edersen ödediğin dönem sonuna kadar kullanmaya devam edersin, kalan günün yanmaz.
            </p>
          </div>
        </div>
      </section>

      {/* ── SSS ──────────────────────────────────────────────────────── */}
      <section className="bg-white py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-ink mb-2">Sık sorulan sorular</h2>
          <p className="text-ink-dim text-sm max-w-2xl mb-10">
            Aklına takılan başka bir şey varsa temsilcine sorabilirsin.
          </p>

          <div className="border-t border-border-soft">
            {FAQ.map((item, index) => (
              <details
                key={item.q}
                open={index === 0}
                className="group border-b border-border-soft"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-[17px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-xl font-normal leading-none text-primary transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="max-w-3xl pb-5 text-[15px] leading-relaxed text-ink-mid">{item.a}</p>
              </details>
            ))}
          </div>

          <div className="mt-12 flex flex-col items-start gap-4 rounded-3xl border border-border-soft bg-surface-low p-6 sm:p-8">
            <p className="text-xl font-bold text-ink">İşletmeni Randvy&apos;ye taşı.</p>
            <p className="max-w-xl text-sm leading-relaxed text-ink-dim">
              Hesabını açtığın anda sana bir temsilci atanır. Kurulumdan hizmet ekleyene kadar
              her adımda aynı kişiyle konuşursun.
            </p>
            <Link href="/register-business">
              <Button size="lg">İşletme Hesabı Aç</Button>
            </Link>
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
