/** Mağaza rozetleri — App Store ve Google Play canlı indirme bağlantıları. */
const APP_STORE_URL =
  'https://apps.apple.com/tr/app/randvy/id6792024039?itscg=30200&itsct=apps_box_link&mttnsubad=6792024039';
const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=com.randvy.app';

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

      <a
        href={GOOGLE_PLAY_URL}
        className="inline-block rounded-lg transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        aria-label="Google Play'den indir"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/badges/google-play-badge.png"
          alt="Google Play'den indirin"
          className="-my-[7px] h-[60px] w-auto"
        />
      </a>
    </div>
  );
}
