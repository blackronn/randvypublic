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
  Menu,
  X,
  Activity,
  BellRing,
  ShieldAlert,
  Receipt,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { clearToken } from '@/lib/auth';
import { clearCurrentUser, getCurrentUser } from '@/lib/user';
import { api, type ApiSuccess } from '@/lib/api';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

const adminLinks = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/businesses', label: 'İşletmeler', icon: Building2 },
  { href: '/dashboard/users', label: 'Kullanıcılar', icon: Users },
  { href: '/dashboard/appointments', label: 'Randevular', icon: Calendar },
  { href: '/dashboard/revenue', label: 'Gelir Raporu', icon: CreditCard },
  { href: '/dashboard/reviews', label: 'Yorumlar', icon: Star },
  { href: '/dashboard/payments', label: 'Odemeler', icon: Receipt },
  { href: '/dashboard/support', label: 'Destek', icon: ShieldAlert },
  // badgeKey: bekleyen sayisi rozeti (asagida useQuery ile cekilir).
  { href: '/dashboard/deletion-requests', label: 'Silme Talepleri', icon: Trash2, badgeKey: 'deletionRequests' as const },
  { href: '/dashboard/notifications', label: 'Bildirimler', icon: BellRing },
  { href: '/dashboard/audit-log', label: 'Audit Log', icon: Activity },
  { href: '/dashboard/categories', label: 'Kategoriler', icon: Tags },
  { href: '/dashboard/subscription-plans', label: 'Abonelik Planları', icon: CreditCard },
  { href: '/dashboard/qr-codes', label: 'QR Kodlar', icon: QrCode },
  { href: '/dashboard/system', label: 'Sistem Durumu', icon: Activity },
  { href: '/dashboard/mobile-versions', label: 'Mobil Sürümler', icon: Smartphone },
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

function BrandLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" className={cn('h-7 w-7 shrink-0 rounded-lg', className)} aria-hidden>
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
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const user = getCurrentUser();
    setRole(user?.role ?? null);
  }, []);

  // Bekleyen isletme silme talebi sayisi: admin kuyrugu fark etsin diye
  // menude rozet. Yalnizca admin rolunde sorulur; 60 sn'de bir tazelenir.
  const { data: pendingDeletionCount } = useQuery({
    queryKey: ['admin-deletion-requests-pending-count'],
    queryFn: async () => {
      const { data } = await api.get<ApiSuccess<{ count: number }>>('/api/admin/deletion-requests/pending-count');
      return data.data.count;
    },
    enabled: role === 'ADMIN',
    refetchInterval: 60_000,
  });
  const badges: Record<string, number | undefined> = { deletionRequests: pendingDeletionCount };

  // Sayfa değişince mobil drawer'ı kapat
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Yerel oturum her durumda temizlenir.
    }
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

  const navContent = (
    <>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {links.map(({ href, label, icon: Icon, ...rest }) => {
          const active = pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
          const badgeKey = (rest as { badgeKey?: string }).badgeKey;
          const badge = badgeKey ? badges[badgeKey] : undefined;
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
              <span className="flex-1">{label}</span>
              {badge ? (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-900">
                  {badge}
                </span>
              ) : null}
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
    </>
  );

  return (
    <>
      {/* ── Desktop sidebar (md ve üzeri) ── */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col bg-sidebar text-white min-h-screen">
        <div className="border-b border-white/10 px-5 py-6">
          <div className="flex items-center gap-2">
            <BrandLogo />
            <p className="text-lg font-bold">Randvy</p>
          </div>
          <p className="mt-1 text-xs text-white/60">{roleLabel}</p>
        </div>
        {navContent}
      </aside>

      {/* ── Mobile üst bar (md altı) ── */}
      <header className="fixed left-0 right-0 top-0 z-40 flex items-center gap-3 border-b border-white/10 bg-sidebar px-3 py-2.5 text-white md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Menüyü aç"
          className="rounded-lg p-1.5 hover:bg-white/10"
        >
          <Menu size={22} />
        </button>
        <BrandLogo className="h-6 w-6" />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight">Randvy</p>
          <p className="truncate text-[10px] leading-tight text-white/60">{roleLabel}</p>
        </div>
      </header>

      {/* ── Mobile drawer sidebar (md altı) ── */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-sidebar text-white transition-transform duration-200 md:hidden',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-start justify-between border-b border-white/10 px-5 py-6">
          <div>
            <div className="flex items-center gap-2">
              <BrandLogo />
              <p className="text-lg font-bold">Randvy</p>
            </div>
            <p className="mt-1 text-xs text-white/60">{roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Menüyü kapat"
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10"
          >
            <X size={20} />
          </button>
        </div>
        {navContent}
      </aside>
    </>
  );
}
