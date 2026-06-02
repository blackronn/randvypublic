import { resolveImageUrl } from '@/lib/resolve-url';
import { initialsFromName } from '@/lib/utils';
import { cn } from '@/lib/utils';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}

export function Avatar({ src, name, size = 40, className }: AvatarProps) {
  const url = resolveImageUrl(src);
  const initials = initialsFromName(name);
  return (
    <div
      style={{ width: size, height: size }}
      className={cn(
        'rounded-full bg-primary-100 text-primary flex items-center justify-center font-semibold overflow-hidden flex-shrink-0',
        className,
      )}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name ?? ''} className="w-full h-full object-cover" />
      ) : (
        <span style={{ fontSize: size * 0.4 }}>{initials || '?'}</span>
      )}
    </div>
  );
}
