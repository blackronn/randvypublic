'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  Users,
  Calendar,
  Tags,
  LogOut,
  UserCog,
  Scissors,
  Settings,
  CreditCard,
  QrCode,
  Star,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { clearToken } from '@/lib/auth';
import { clearCurrentUser, getCurrentUser } from '@/lib/user';
import { useEffect, useState } from 'react';

const adminLinks = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/businesses', label: 'İşletmeler', icon: Building2 },
  { href: '/dashboard/users', label: 'Kullanıcılar', icon: Users },
  { href: '/dashboard/appointments', label: 'Randevular', icon: Calendar },
  { href: '/dashboard/revenue', label: 'Gelir Raporu', icon: CreditCard },
  { href: '/dashboard/reviews', label: 'Yorumlar', icon: Star },
  { href: '/dashboard/categories', label: 'Kategoriler', icon: Tags },
  { href: '/dashboard/subscription-plans', label: 'Abonelik Planları', icon: CreditCard },
  { href: '/dashboard/qr-codes', label: 'QR Kodlar', icon: QrCode },
];

const businessOwnerLinks = [
  { href: '/dashboard/calendar', label: 'Takvim', icon: Calendar },
  { href: '/dashboard/staff', label: 'Personel', icon: UserCog },
  { href: '/dashboard/services', label: 'Hizmetler', icon: Scissors },
  { href: '/dashboard/settings', label: 'Ayarlar', icon: Settings },
];

const staffLinks = [
  { href: '/dashboard/calendar', label: 'Takvimim', icon: Calendar },
  { href: '/dashboard/settings', label: 'Saatlerim', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    const user = getCurrentUser();
    setRole(user?.role ?? null);
  }, []);

  const handleLogout = () => {
    clearToken();
    clearCurrentUser();
    window.location.href = '/login';
  };

  const links =
    role === 'ADMIN'
      ? adminLinks
      : role === 'STAFF'
        ? staffLinks
        : businessOwnerLinks;

  const roleLabel =
    role === 'ADMIN' ? 'Admin Panel' : role === 'STAFF' ? 'Personel Paneli' : 'İşletme Paneli';

  return (
    <>
      {/* ── Desktop sidebar (md ve üzeri) ── */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col bg-sidebar text-white min-h-screen">
        <div className="border-b border-white/10 px-5 py-6">
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 1024 1024" className="h-7 w-7 shrink-0 rounded-lg" aria-hidden>
              <rect width="1024" height="1024" fill="#085C44" />
              <path d="M0 0 H1024 L0 1024 Z" fill="#0E8F68" />
              <g transform="translate(60.4,112.9) scale(7.965)">
                <path
                  d="M32 86 L32 14 L57 14 C71 14 80 23 80 35 C80 45 74 52 65 55 L81 86 L65 86 L51 57 L46 57 L46 86 Z M46 27 L46 45 L56 45 C62 45 66 42 66 36 C66 30 62 27 56 27 Z"
                  fill="#FFFFFF"
                  fillRule="evenodd"
                />
              </g>
            </svg>
            <p className="text-lg font-bold">Randvy</p>
          </div>
          <p className="mt-1 text-xs text-white/60">{roleLabel}</p>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition',
                  active ? 'bg-primary text-white' : 'text-white/80 hover:bg-white/10',
                )}
              >
                <Icon size={18} />
                {label}
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={handleLogout}
          className="m-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/70 hover:bg-white/10"
        >
          <LogOut size={18} />
          Çıkış
        </button>
      </aside>

      {/* ── Mobile bottom navigation bar (md altı) ── */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around border-t border-slate-200 bg-white px-2 py-2 md:hidden">
        {links.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] transition',
                active ? 'text-primary' : 'text-slate-400',
              )}
            >
              <Icon size={20} />
              <span className="leading-tight">{label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={handleLogout}
          className="flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] text-slate-400"
        >
          <LogOut size={20} />
          <span className="leading-tight">Çıkış</span>
        </button>
      </nav>
    </>
  );
}
