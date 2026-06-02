import { Star } from '@/components/icons';
import { cn } from '@/lib/utils';

interface Props {
  ratingAvg: number;
  total: number;
  counts?: Record<string, number>;
}

export function RatingDistribution({ ratingAvg, total, counts }: Props) {
  const bars = [5, 4, 3, 2, 1].map((star) => {
    const count = counts?.[star] ?? 0;
    const pct = total > 0 ? (count / total) * 100 : 0;
    return { star, count, pct };
  });

  return (
    <div className="flex flex-col md:flex-row gap-8">
      <div className="text-center">
        <div className="text-5xl font-bold text-primary">{ratingAvg.toFixed(1)}</div>
        <div className="flex justify-center gap-0.5 mt-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <Star
              key={i}
              size={16}
              className={cn(
                'transition-colors',
                i <= Math.round(ratingAvg) ? 'fill-star stroke-star' : 'stroke-border',
              )}
            />
          ))}
        </div>
        <div className="text-sm text-ink-dim mt-1">{total} yorum</div>
      </div>
      <div className="flex-1 space-y-2">
        {bars.map((b) => (
          <div key={b.star} className="flex items-center gap-3">
            <span className="text-xs w-6 text-ink-mid">{b.star}★</span>
            <div className="flex-1 h-2 bg-surface-low rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${b.pct}%` }}
              />
            </div>
            <span className="text-xs w-8 text-right text-ink-dim">{b.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
