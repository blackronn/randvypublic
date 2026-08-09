/**
 * Mağaza rozetleri — App Store (canlı link) + Google Play (yakında, tıklanmaz).
 * Rozet görselleri resmi kaynaklardan: Apple badge API + Google Play badge kiti.
 * Google Play linki gelince bu bileşeni <a href="..."> yapıp "Yakında" rozetini kaldırmak yeterli.
 */
const APP_STORE_URL =
  'https://apps.apple.com/tr/app/randvy/id6792024039?itscg=30200&itsct=apps_box_link&mttnsubad=6792024039';

export function AppBadges({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      {/*
        target="_blank" bilerek yok: Instagram/TikTok gibi uygulama içi
        tarayıcılar (WebView) yeni sekme açma isteklerini çoğu zaman sessizce
        yutuyor — tıklama hiçbir şey yapmıyormuş gibi görünüyordu. Aynı
        sekmede normal navigasyon hem bu WebView'lerde hem gerçek
        Safari/Chrome'da güvenilir şekilde App Store'a yönlendiriyor.
      */}
      <a
        href={APP_STORE_URL}
        className="inline-block rounded-lg transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        aria-label="App Store'dan indir"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badges/app-store-badge.svg" alt="App Store'dan indirin" className="h-[46px] w-auto" />
      </a>

      <div
        className="relative inline-block rounded-lg cursor-not-allowed select-none"
        aria-disabled="true"
        title="Google Play sürümü yakında"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/badges/google-play-badge.png"
          alt="Google Play — yakında"
          className="h-[46px] w-auto grayscale opacity-60"
        />
        <span className="absolute -top-2 -right-2 inline-flex items-center h-[18px] px-1.5 rounded-full bg-secondary text-white text-[9px] font-bold tracking-wide shadow-sm">
          YAKINDA
        </span>
      </div>
    </div>
  );
}
