import { cn } from '@/lib/utils';

export function Skeleton({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-md bg-surface-dim/60', className)}
      {...rest}
    />
  );
}
