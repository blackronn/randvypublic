/**
 * Randvy marka logosu — check-mark + "randvy" wordmark.
 * Header/Footer/auth/işletme paneli her yerde aynı logoyu kullansın diye tek bileşen.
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
      <span className={`${box} rounded-[10px] bg-primary grid place-items-center shadow-sm shrink-0`}>
        <svg
          viewBox="0 0 100 100"
          className="w-[58%] h-[58%]"
          fill="none"
          stroke="white"
          strokeWidth={13}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M16 54 L40 78 L84 22" />
        </svg>
      </span>
      <span className={`font-extrabold ${text} tracking-tight leading-none`}>
        <span className="text-ink">rand</span>
        <span className="text-primary">vy</span>
      </span>
    </span>
  );
}
