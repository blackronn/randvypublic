'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import { useAuthStore } from '@/stores/auth.store';
import { Avatar } from '@/components/ui/Avatar';
import {
  IcSearch, IcMenu, IcX, IcUser, IcCalendar, IcHeart, IcLogOut, IcBriefcase,
} from '@/components/ui/Icon';
import { cn } from '@/lib/utils';

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  // Hydration guard: zustand persist client'ta localStorage'dan user yüklüyor.
  // Mount olmadan auth UI'ı render etmiyoruz.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isBusinessUser = user?.role === 'BUSINESS_OWNER' || user?.role === 'STAFF';

  const links = [
    { href: '/search', label: 'İşletme Bul' },
    { href: '/categories', label: 'Kategoriler' },
    { href: '/for-business', label: 'İşletmen mi var?' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-border-soft backdrop-blur supports-[backdrop-filter]:bg-white/90">
      <div className="max-w-container mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Logo — check-mark + randvy wordmark (design) */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <span className="w-9 h-9 rounded-[10px] bg-primary grid place-items-center shadow-sm">
            <svg
              viewBox="0 0 100 100"
              className="w-[58%] h-[58%]"
              fill="none"
              stroke="white"
              strokeWidth={13}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 54 L40 78 L84 22" />
            </svg>
          </span>
          <span className="font-extrabold text-xl tracking-tight leading-none">
            <span className="text-ink">rand</span>
            <span className="text-primary">vy</span>
          </span>
        </Link>

        {/* Quick search (desktop) */}
        <Link
          href="/search"
          className="hidden md:flex items-center gap-2 flex-1 max-w-md h-10 px-4 rounded-full border border-border-soft bg-surface-low/50 text-sm text-ink-dim hover:border-primary/40 transition-colors"
        >
          <IcSearch size={16} />
          Salon, hizmet veya şehir ara...
        </Link>

        {/* Nav */}
        <nav className="hidden lg:flex items-center gap-1">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                'px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                pathname === l.href ? 'text-primary' : 'text-ink-mid hover:text-ink',
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        {/* Right */}
        <div className="flex items-center gap-2" suppressHydrationWarning>
          {!mounted ? (
            <div className="w-32 h-10" aria-hidden />
          ) : user ? (
            <div className="relative">
              <button
                onClick={() => setUserOpen((v) => !v)}
                className="flex items-center gap-2 p-1 pr-3 rounded-full hover:bg-surface-low"
              >
                <Avatar src={user.avatarUrl} name={`${user.firstName} ${user.lastName}`} size={32} />
                <span className="hidden md:inline text-sm font-medium">{user.firstName}</span>
              </button>
              {userOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setUserOpen(false)} />
                  <div className="absolute right-0 top-12 z-40 w-60 bg-white rounded-xl border border-border-soft shadow-lift overflow-hidden animate-fade-in">
                    <div className="p-3 border-b border-border-soft">
                      <p className="text-sm font-semibold">
                        {user.firstName} {user.lastName}
                      </p>
                      <p className="text-xs text-ink-dim">{user.email}</p>
                    </div>
                    <div className="p-1">
                      {isBusinessUser && (
                        <MenuLink href="/business-panel" icon={<IcBriefcase size={16} />}>
                          İşletme Paneli
                        </MenuLink>
                      )}
                      <MenuLink href="/account/appointments" icon={<IcCalendar size={16} />}>
                        Randevularım
                      </MenuLink>
                      <MenuLink href="/account/favorites" icon={<IcHeart size={16} />}>
                        Favorilerim
                      </MenuLink>
                      <MenuLink href="/account/profile" icon={<IcUser size={16} />}>
                        Profilim
                      </MenuLink>
                      <button
                        onClick={() => {
                          logout();
                          router.push('/');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-danger hover:bg-red-50 rounded-md"
                      >
                        <IcLogOut size={16} /> Çıkış Yap
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden sm:inline-flex h-10 px-4 items-center text-sm font-medium text-ink-mid hover:text-ink"
              >
                Giriş Yap
              </Link>
              <Link
                href="/register"
                className="inline-flex h-10 px-4 items-center bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-700"
              >
                Kayıt Ol
              </Link>
            </>
          )}
          <button
            className="lg:hidden p-2 -mr-2 rounded-lg hover:bg-surface-low"
            onClick={() => setMenuOpen(true)}
          >
            <IcMenu size={20} />
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div
            className="absolute right-0 top-0 bottom-0 w-72 bg-white p-5 flex flex-col gap-2 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button onClick={() => setMenuOpen(false)} className="p-2 rounded-lg hover:bg-surface-low">
                <IcX size={20} />
              </button>
            </div>
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="px-3 py-3 rounded-lg text-base font-medium hover:bg-surface-low"
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/search"
              onClick={() => setMenuOpen(false)}
              className="mt-4 flex items-center gap-2 h-11 px-4 rounded-lg border border-border-soft text-sm text-ink-dim"
            >
              <IcSearch size={16} /> İşletme ara
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

function MenuLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 px-3 py-2 text-sm text-ink-mid hover:text-ink hover:bg-surface-low rounded-md"
    >
      {icon} {children}
    </Link>
  );
}
