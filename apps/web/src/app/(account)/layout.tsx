'use client';
import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { Calendar, Heart, User, Bell } from '@/components/icons';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { useAuthStore } from '@/stores/auth.store';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/account/appointments', label: 'Randevularım', icon: Calendar },
  { href: '/account/favorites', label: 'Favorilerim', icon: Heart },
  { href: '/account/profile', label: 'Profilim', icon: User },
  { href: '/account/notifications', label: 'Bildirimler', icon: Bell },
];

export default function AccountLayout({ children }: { children: React.ReactNode }): React.JSX.Element | null {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isHydrated, isSessionValidated } = useAuthStore();

  useEffect(() => {
    if (isHydrated && isSessionValidated && !user) router.push(`/login?redirect=${pathname}`);
  }, [isHydrated, isSessionValidated, user, router, pathname]);

  if (!isSessionValidated || !user) return null;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 max-w-container w-full mx-auto px-4 sm:px-6 py-8 grid lg:grid-cols-[240px_1fr] gap-8">
        <aside>
          <nav className="bg-white rounded-xl border border-border-soft p-2 sticky top-20">
            {NAV.map((n) => {
              const active = pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    active ? 'bg-primary-100 text-primary' : 'text-ink-mid hover:bg-surface-low',
                  )}
                >
                  <n.icon size={16} />
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div>{children}</div>
      </main>
      <Footer />
    </div>
  );
}
