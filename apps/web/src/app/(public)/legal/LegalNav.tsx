'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LEGAL_PAGES } from '@/lib/legal-info';
import { cn } from '@/lib/utils';

/** Yasal belgeler arası yatay gezinme (pill sekmeler). Yazdırmada gizlenir. */
export function LegalNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
      {LEGAL_PAGES.map((p) => {
        const active = pathname === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            className={cn(
              'shrink-0 px-3 py-1.5 rounded-full text-sm transition-colors whitespace-nowrap border',
              active
                ? 'bg-primary-50 text-primary font-semibold border-primary/30'
                : 'text-ink-mid border-border-soft hover:bg-white hover:text-primary',
            )}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
