'use client';
import Link from 'next/link';
import { ArrowLeft } from '@/components/icons';
import { cn } from '@/lib/utils';

interface Props {
  title: string;
  subtitle?: string;
  backHref?: string;
  right?: React.ReactNode;
  className?: string;
}

export function PanelHeader({ title, subtitle, backHref, right, className }: Props) {
  return (
    <div className={cn('flex items-start justify-between gap-4 mb-6', className)}>
      <div className="flex items-center gap-3 min-w-0">
        {backHref ? (
          <Link href={backHref} className="p-2 -ml-2 rounded-lg hover:bg-surface-low">
            <ArrowLeft size={18} />
          </Link>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold truncate">{title}</h1>
          {subtitle && <p className="text-sm text-ink-dim mt-1">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}
