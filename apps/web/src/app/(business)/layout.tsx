'use client';
import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { RandvyLogo } from '@/components/brand/RandvyLogo';
import {
  Armchair,
  LayoutDashboard,
  Calendar,
  Clock,
  Users,
  Scissors,
  UserCheck,
  Settings,
  CreditCard,
  BarChart3,
  Image as ImageIcon,
  Package,
  ShoppingBag,
  Umbrella,
  Share2,
  Briefcase,
  Tag,
  Sparkles,
  LogOut,
  Menu,
  X,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Star,
  Zap,
} from '@/components/icons';
import { useAuthStore } from '@/stores/auth.store';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  /** Yalnızca işletme sahibine gösterilir (uç da aynı rolü zorunlu kılar). */
  ownerOnly?: boolean;
};
type NavGroup = { title: string; ownerOnly?: boolean; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Genel',
    items: [
      { href: '/business-panel', label: 'Bugün', icon: LayoutDashboard, exact: true },
      { href: '/business-panel/calendar', label: 'Takvim', icon: Calendar },
      { href: '/business-panel/customers', label: 'Müşteriler', icon: Users },
      { href: '/business-panel/checkout', label: 'Adisyon & Satışlar', icon: ShoppingBag },
      { href: '/business-panel/debts', label: 'Borç Takibi', icon: AlertTriangle },
      { href: '/business-panel/feedback', label: 'Müşteri Geri Bildirimleri', icon: Star },
    ],
  },
  {
    title: 'Raporlar',
    items: [
      { href: '/business-panel/reports', label: 'Gelir Raporu', icon: BarChart3 },
      { href: '/business-panel/appointments', label: 'Tüm Randevular', icon: Calendar },
      { href: '/business-panel/expenses', label: 'Masraflar', icon: DollarSign },
      // Personel de görür ama sunucu yalnızca kendi primini döner.
      { href: '/business-panel/commissions', label: 'Prim', icon: UserCheck },
      { href: '/business-panel/cash-report', label: 'Kasa Raporu', icon: TrendingUp, ownerOnly: true },
    ],
  },
  {
    title: 'İşletme Yönetimi',
    ownerOnly: true,
    items: [
      { href: '/business-panel/services', label: 'Hizmetler', icon: Scissors },
      { href: '/business-panel/packages', label: 'Paketler', icon: Package },
      { href: '/business-panel/products', label: 'Ürünler & Stok', icon: ShoppingBag },
      { href: '/business-panel/campaigns', label: 'Kampanyalar', icon: Tag },
      { href: '/business-panel/coupons', label: 'Kuponlar', icon: Sparkles },
      { href: '/business-panel/staff', label: 'Personel', icon: UserCheck },
      { href: '/business-panel/resources', label: 'Kaynaklar', icon: Armchair },
      { href: '/business-panel/waitlist', label: 'Bekleme Listesi', icon: Clock },
      { href: '/business-panel/time-off', label: 'İzinler & Tatiller', icon: Umbrella },
      { href: '/business-panel/profile', label: 'İşletme Bilgileri', icon: Briefcase },
      { href: '/business-panel/gallery', label: 'Galeri', icon: ImageIcon },
      { href: '/business-panel/social-media', label: 'Sosyal Medya', icon: Share2 },
      { href: '/business-panel/settings', label: 'Çalışma Saatleri', icon: Settings },
      { href: '/business-panel/integrations', label: 'Entegrasyonlar', icon: Zap },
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
  const { user, isHydrated, isSessionValidated, logout } = useAuthStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!isHydrated || !isSessionValidated) return;
    if (!user) router.push(`/login?redirect=${pathname}`);
    else if (user.mustChangePassword) router.replace('/change-password');
    else if (user.role !== 'BUSINESS_OWNER' && user.role !== 'STAFF') router.push('/');
  }, [isHydrated, isSessionValidated, user, router, pathname]);

  // Rota değişince drawer'ı kapat (sekme seçilince kapanma)
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Drawer açıkken arka planı kilitle
  useEffect(() => {
    if (!drawerOpen) return;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [drawerOpen]);

  if (!isSessionValidated || !user) return null;

  const isOwner = user.role === 'BUSINESS_OWNER';

  // Sidebar içeriği — hem masaüstü aside hem mobil drawer kullanır.
  // onNavigate: mobilde bir sekmeye tıklayınca drawer'ı kapatır.
  const sidebarBody = (onNavigate?: () => void) => (
    <>
      <Link
        href="/business-panel"
        onClick={onNavigate}
        className="flex items-center px-5 h-16 border-b border-border-soft shrink-0"
      >
        <RandvyLogo />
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
                  if (n.ownerOnly && !isOwner) return null;
                  const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      onClick={onNavigate}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                        active ? 'bg-primary-100 text-primary' : 'text-ink-mid hover:bg-surface-low',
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

      <div className="border-t border-border-soft p-3 shrink-0">
        <div className="flex items-center gap-3 mb-2 px-2">
          <Avatar src={user.avatarUrl} name={`${user.firstName} ${user.lastName}`} size={36} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{user.firstName} {user.lastName}</p>
            <p className="text-xs text-ink-dim">{isOwner ? 'İşletme Sahibi' : 'Personel'}</p>
          </div>
        </div>
        <button
          onClick={async () => {
            try { await api.post('/api/auth/logout'); } catch { /* yerel oturum yine temizlenir */ }
            logout();
            router.push('/');
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-danger hover:bg-red-50"
        >
          <LogOut size={14} /> Çıkış Yap
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-surface flex">
      {/* Masaüstü sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-border-soft sticky top-0 h-screen">
        {sidebarBody()}
      </aside>

      {/* Mobil drawer + backdrop */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/40 motion-safe:animate-fade-in"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[82%] bg-white flex flex-col shadow-lift motion-safe:animate-slide-in-left">
            <button
              onClick={() => setDrawerOpen(false)}
              aria-label="Menüyü kapat"
              className="absolute top-4 right-3 h-9 w-9 grid place-items-center rounded-lg text-ink-dim hover:bg-surface-low z-10"
            >
              <X size={18} />
            </button>
            {sidebarBody(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* İçerik + mobil üst bar */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 flex items-center gap-3 h-14 px-4 bg-white border-b border-border-soft">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Menüyü aç"
            className="h-9 w-9 -ml-1 grid place-items-center rounded-lg text-ink hover:bg-surface-low"
          >
            <Menu size={20} />
          </button>
          <Link href="/business-panel" className="flex items-center">
            <RandvyLogo />
          </Link>
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
