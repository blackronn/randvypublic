import { Star } from '@/components/icons';
import { cn } from '@/lib/utils';

interface RatingProps {
  value: number;
  size?: number;
  showValue?: boolean;
  reviewCount?: number;
  className?: string;
}

export function Rating({ value, size = 14, showValue = true, reviewCount, className }: RatingProps) {
  const rating = Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 0;
  const hasReviews = reviewCount === undefined || reviewCount > 0;

  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium leading-none', className)}>
      {hasReviews ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 leading-none" aria-label={`${rating.toFixed(1)} puan`}>
          {Array.from({ length: 5 }, (_, index) => {
            const starNumber = index + 1;
            const filled = rating >= starNumber;
            const half = !filled && rating >= starNumber - 0.5;
            return (
              <span key={starNumber} className="relative block shrink-0 leading-none" style={{ width: size, height: size }}>
                <Star size={size} className="block stroke-border" />
                {(filled || half) && (
                  <span className="absolute left-0 top-0 block h-full overflow-hidden leading-none" style={{ width: half ? '50%' : '100%' }}>
                    <Star size={size} className="block max-w-none fill-star stroke-star" />
                  </span>
                )}
              </span>
            );
          })}
        </span>
      ) : null}
      {hasReviews && showValue && <span>{rating.toFixed(1)}</span>}
      {reviewCount !== undefined && (
        <span className="text-ink-dim">
          {reviewCount > 0 ? `(${reviewCount} yorum)` : 'Henüz değerlendirme yok'}
        </span>
      )}
    </span>
  );
}
