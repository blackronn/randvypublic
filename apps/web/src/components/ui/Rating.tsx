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
  return (
    <span className={cn('inline-flex items-center gap-1 text-sm font-medium', className)}>
      <Star size={size} className="fill-star stroke-star" />
      {showValue && <span>{value.toFixed(1)}</span>}
      {reviewCount !== undefined && <span className="text-ink-dim">({reviewCount})</span>}
    </span>
  );
}
