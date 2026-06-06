'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LEGAL_PAGES } from '@/lib/legal-info';
import { cn } from '@/lib/utils';

export function LegalNav() {
  const pathname = usePathname();
  return (
    <aside className="lg:sticky lg:top-24 h-max mb-6 lg:mb-0">
      <h2 className="text-sm font-semibold text-ink mb-3 px-3">Yasal Bilgiler</h2>
      <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar -mx-1 px-1 lg:mx-0 lg:px-0">
        {LEGAL_PAGES.map((p) => {
          const active = pathname === p.href;
          return (
            <Link
              key={p.href}
              href={p.href}
              className={cn(
                'shrink-0 px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap lg:whitespace-normal',
                active ? 'bg-primary-50 text-primary font-semibold' : 'text-ink-mid hover:bg-surface-low',
              )}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
