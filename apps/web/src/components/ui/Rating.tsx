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
    <span className={cn('inline-flex items-center gap-1 text-sm font-medium', className)}>
      {hasReviews ? (
        <span className="inline-flex items-center gap-0.5" aria-label={`${rating.toFixed(1)} puan`}>
          {Array.from({ length: 5 }, (_, index) => {
            const starNumber = index + 1;
            const filled = rating >= starNumber;
            const half = !filled && rating >= starNumber - 0.5;
            return (
              <span key={starNumber} className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
                <Star size={size} className="stroke-border" />
                {(filled || half) && (
                  <span className="absolute inset-0 overflow-hidden" style={{ width: half ? '50%' : '100%' }}>
                    <Star size={size} className="fill-star stroke-star" />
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
