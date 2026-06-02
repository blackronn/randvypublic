'use client';
import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Calendar,
  Users,
  Scissors,
  UserCheck,
  Settings,
  CreditCard,
  BarChart3,
  Image as ImageIcon,
  ShoppingBag,
  Umbrella,
  Share2,
  Briefcase,
  LogOut,
} from '@/components/icons';
import { useAuthStore } from '@/stores/auth.store';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/utils';

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};
type NavGroup = { title: string; ownerOnly?: boolean; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Genel',
    items: [
      { href: '/business-panel', label: 'Bugün', icon: LayoutDashboard, exact: true },
      { href: '/business-panel/calendar', label: 'Takvim', icon: Calendar },
      { href: '/business-panel/customers', label: 'Müşteriler', icon: Users },
    ],
  },
  {
    title: 'Raporlar',
    items: [
      { href: '/business-panel/reports', label: 'Gelir Raporu', icon: BarChart3 },
      { href: '/business-panel/appointments', label: 'Tüm Randevular', icon: Calendar },
      { href: '/business-panel/checkout', label: 'Checkout & Satışlar', icon: ShoppingBag },
    ],
  },
  {
    title: 'İşletme Yönetimi',
    ownerOnly: true,
    items: [
      { href: '/business-panel/services', label: 'Hizmetler', icon: Scissors },
      { href: '/business-panel/staff', label: 'Personel', icon: UserCheck },
      { href: '/business-panel/time-off', label: 'İzinler & Tatiller', icon: Umbrella },
      { href: '/business-panel/profile', label: 'İşletme Bilgileri', icon: Briefcase },
      { href: '/business-panel/gallery', label: 'Galeri', icon: ImageIcon },
      { href: '/business-panel/social-media', label: 'Sosyal Medya', icon: Share2 },
      { href: '/business-panel/settings', label: 'Çalışma Saatleri', icon: Settings },
    ],
  },
  {
    title: 'Abonelik',
    ownerOnly: true,
    items: [
      { href: '/business-panel/subscription', label: 'Abonelik', icon: CreditCard },
    ],
  },
];

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isHydrated, logout } = useAuthStore();

  useEffect(() => {
    if (!isHydrated) return;
    if (!user) router.push(`/login?redirect=${pathname}`);
    else if (user.role !== 'BUSINESS_OWNER' && user.role !== 'STAFF') router.push('/');
  }, [isHydrated, user, router, pathname]);

  if (!user) return null;

  const isOwner = user.role === 'BUSINESS_OWNER';

  return (
    <div className="min-h-screen bg-surface flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-border-soft sticky top-0 h-screen">
        <Link href="/business-panel" className="flex items-center gap-2 font-bold text-xl text-primary px-5 h-16 border-b border-border-soft">
          <span className="w-8 h-8 rounded-lg bg-primary text-white grid place-items-center text-sm">A</span>
          Appointly
        </Link>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {NAV_GROUPS.map((group) => {
            if (group.ownerOnly && !isOwner) return null;
            return (
              <div key={group.title}>
                <p className="px-3 mb-2 text-[11px] font-semibold text-ink-dim uppercase tracking-wide">
                  {group.title}
                </p>
                <nav className="space-y-0.5">
                  {group.items.map((n) => {
                    const active = n.exact
                      ? pathname === n.href
                      : pathname.startsWith(n.href);
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        className={cn(
                          'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                          active
                            ? 'bg-primary-100 text-primary'
                            : 'text-ink-mid hover:bg-surface-low',
                        )}
                      >
                        <n.icon size={16} /> {n.label}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            );
          })}
        </div>

        <div className="border-t border-border-soft p-3">
          <div className="flex items-center gap-3 mb-2 px-2">
            <Avatar src={user.avatarUrl} name={`${user.firstName} ${user.lastName}`} size={36} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.firstName} {user.lastName}</p>
              <p className="text-xs text-ink-dim">{isOwner ? 'İşletme Sahibi' : 'Personel'}</p>
            </div>
          </div>
          <button
            onClick={() => { logout(); router.push('/'); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-danger hover:bg-red-50"
          >
            <LogOut size={14} /> Çıkış Yap
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}
