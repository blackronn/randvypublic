/**
 * Randvy marka logosu — "R" işareti (çapraz iki-ton yeşil) + "randvy" wordmark.
 * Header/Footer/auth/işletme paneli her yerde aynı logoyu kullansın diye tek bileşen.
 * Kaynak görsel: assets/randvy-icon.svg
 */
export function RandvyLogo({
  size = 'md',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const box = size === 'lg' ? 'w-10 h-10' : size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const text = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-lg' : 'text-xl';

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 1024 1024" className={`${box} shrink-0 rounded-[10px] shadow-sm`} aria-hidden>
        <rect width="1024" height="1024" fill="#085C44" />
        <path d="M0 0 H1024 L0 1024 Z" fill="#0E8F68" />
        <g transform="translate(60.4,112.9) scale(7.965)">
          <path
            d="M32 86 L32 14 L57 14 C71 14 80 23 80 35 C80 45 74 52 65 55 L81 86 L65 86 L51 57 L46 57 L46 86 Z M46 27 L46 45 L56 45 C62 45 66 42 66 36 C66 30 62 27 56 27 Z"
            fill="#FFFFFF"
            fillRule="evenodd"
          />
        </g>
      </svg>
      <span className={`font-extrabold ${text} tracking-tight leading-none`}>
        <span className="text-ink">rand</span>
        <span className="text-primary">vy</span>
      </span>
    </span>
  );
}
