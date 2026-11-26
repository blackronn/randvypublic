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
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS, type StaffPermission } from '@/lib/permissions';
import { NoPermission } from '@/components/business/NoPermission';

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  /** Yalnızca işletme sahibine gösterilir (uç da aynı rolü zorunlu kılar). */
  ownerOnly?: boolean;
  /**
   * Sekmeyi açan yetki. Kapsam ayrımı olan yerlerde DAR anahtar yazılır;
   * hasPermission geniş yetkiyi zaten kapsıyor (`.view.all` olan `.view.own`
   * kapısından da geçer).
   */
  permission?: StaffPermission;
};
type NavGroup = { title: string; ownerOnly?: boolean; items: NavItem[] };

/**
 * MENÜ VE ROTA KORUMASI TEK KAYNAKTAN.
 *
 * Aynı tablo hem sekmeleri çiziyor hem de adres çubuğundan girilen sayfayı
 * karşılıyor; iki ayrı liste tutulsaydı biri güncellenip diğeri unutulurdu ve
 * gizlenmiş bir sekmeye doğrudan gidilebilirdi.
 *
 * GİZLEME KORUMA DEĞİLDİR — sunucu her uçta yetkiyi ayrıca doğruluyor.
 */
const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Genel',
    items: [
      // Bugün ekranı yetkisiz de açılır; içindeki bölümler tek tek gizlenir.
      { href: '/business-panel', label: 'Bugün', icon: LayoutDashboard, exact: true },
      {
        href: '/business-panel/calendar',
        label: 'Takvim',
        icon: Calendar,
        permission: PERMISSIONS.APPOINTMENTS_VIEW_OWN,
      },
      {
        href: '/business-panel/customers',
        label: 'Müşteriler',
        icon: Users,
        permission: PERMISSIONS.CUSTOMERS_VIEW,
      },
      {
        href: '/business-panel/checkout',
        label: 'Adisyon & Satışlar',
        icon: ShoppingBag,
        permission: PERMISSIONS.CHECKOUTS_VIEW_OWN,
      },
      {
        href: '/business-panel/debts',
        label: 'Borç Takibi',
        icon: AlertTriangle,
        permission: PERMISSIONS.DEBTS_VIEW,
      },
      {
        href: '/business-panel/feedback',
        label: 'Müşteri Geri Bildirimleri',
        icon: Star,
        permission: PERMISSIONS.REVIEWS_VIEW,
      },
    ],
  },
  {
    title: 'Raporlar',
    items: [
      {
        href: '/business-panel/reports',
        label: 'Gelir Raporu',
        icon: BarChart3,
        permission: PERMISSIONS.REPORTS_VIEW_OWN,
      },
      {
        href: '/business-panel/appointments',
        label: 'Tüm Randevular',
        icon: Calendar,
        permission: PERMISSIONS.APPOINTMENTS_VIEW_OWN,
      },
      {
        href: '/business-panel/expenses',
        label: 'Masraflar',
        icon: DollarSign,
        permission: PERMISSIONS.EXPENSES_VIEW,
      },
      // Personel de görür ama sunucu yalnızca kendi primini döner.
      {
        href: '/business-panel/commissions',
        label: 'Prim',
        icon: UserCheck,
        permission: PERMISSIONS.COMMISSIONS_VIEW_OWN,
      },
      {
        href: '/business-panel/cash-report',
        label: 'Kasa Raporu',
        icon: TrendingUp,
        permission: PERMISSIONS.CASH_REPORT_VIEW,
      },
    ],
  },
  {
    title: 'İşletme Yönetimi',
    items: [
      {
        href: '/business-panel/services',
        label: 'Hizmetler',
        icon: Scissors,
        permission: PERMISSIONS.SERVICES_VIEW,
      },
      {
        href: '/business-panel/packages',
        label: 'Paketler',
        icon: Package,
        permission: PERMISSIONS.PACKAGES_SELL,
      },
      {
        href: '/business-panel/products',
        label: 'Ürünler & Stok',
        icon: ShoppingBag,
        permission: PERMISSIONS.PRODUCTS_VIEW,
      },
      {
        href: '/business-panel/campaigns',
        label: 'Kampanyalar',
        icon: Tag,
        permission: PERMISSIONS.CAMPAIGNS_MANAGE,
      },
      {
        href: '/business-panel/coupons',
        label: 'Kuponlar',
        icon: Sparkles,
        permission: PERMISSIONS.COUPONS_VIEW,
      },
      {
        href: '/business-panel/staff',
        label: 'Personel',
        icon: UserCheck,
        permission: PERMISSIONS.STAFF_VIEW,
      },
      {
        href: '/business-panel/resources',
        label: 'Kaynaklar',
        icon: Armchair,
        permission: PERMISSIONS.RESOURCES_VIEW,
      },
      {
        href: '/business-panel/waitlist',
        label: 'Bekleme Listesi',
        icon: Clock,
        permission: PERMISSIONS.WAITLIST_VIEW,
      },
      {
        href: '/business-panel/time-off',
        label: 'İzinler & Tatiller',
        icon: Umbrella,
        permission: PERMISSIONS.TIMEOFF_VIEW,
      },
      {
        href: '/business-panel/profile',
        label: 'İşletme Bilgileri',
        icon: Briefcase,
        permission: PERMISSIONS.SETTINGS_VIEW,
      },
      {
        href: '/business-panel/gallery',
        label: 'Galeri',
        icon: ImageIcon,
        permission: PERMISSIONS.GALLERY_MANAGE,
      },
      {
        href: '/business-panel/social-media',
        label: 'Sosyal Medya',
        icon: Share2,
        permission: PERMISSIONS.SOCIAL_MANAGE,
      },
      {
        href: '/business-panel/settings',
        label: 'İşletme Çalışma Saatleri',
        icon: Settings,
        ownerOnly: true,
      },
      {
        href: '/business-panel/settings/own',
        label: 'Kendi Çalışma Saatlerim',
        icon: Settings,
      },
      {
        href: '/business-panel/integrations',
        label: 'Entegrasyonlar',
        icon: Zap,
        permission: PERMISSIONS.SETTINGS_VIEW,
      },
    ],
  },
  {
    title: 'Abonelik',
    // Faturalandırma yetkiyle açılmaz; işletmenin sahibine bağlı kalır.
    ownerOnly: true,
    items: [
      { href: '/business-panel/subscription', label: 'Abonelik', icon: CreditCard },
    ],
  },
];

/** Rota bir sekmeyle eşleşiyorsa o sekmenin kuralı geçerli olur. */
function matchNavItem(pathname: string): { item: NavItem; group: NavGroup } | null {
  let best: { item: NavItem; group: NavGroup } | null = null;
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const eslesti = item.exact
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (!eslesti) continue;
      // En uzun eşleşme kazanır: /business-panel her yola önek olduğu için.
      if (!best || item.href.length > best.item.href.length) best = { item, group };
    }
  }
  return best;
}

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isHydrated, isSessionValidated, logout } = useAuthStore();
  const { can, isLoading: permsLoading } = useMyPermissions();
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

  const visible = (n: NavItem) => {
    if (n.ownerOnly && !isOwner) return false;
    if (n.permission && !can(n.permission)) return false;
    return true;
  };

  // Adres çubuğundan doğrudan girilen sayfa: sekme gizliyse içerik de gizlenir.
  // Yetkiler yüklenene kadar hüküm verilmez, aksi halde her açılışta bir an
  // "yetkiniz yok" yanıp sönerdi.
  const matched = matchNavItem(pathname);
  const blocked =
    !permsLoading &&
    !!matched &&
    ((matched.group.ownerOnly && !isOwner) || !visible(matched.item));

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
          const items = group.items.filter(visible);
          // Tamamı gizlenmiş grubun başlığı tek başına kalmasın.
          if (items.length === 0) return null;
          return (
            <div key={group.title}>
              <p className="px-3 mb-2 text-[11px] font-semibold text-ink-dim uppercase tracking-wide">
                {group.title}
              </p>
              <nav className="space-y-0.5">
                {items.map((n) => {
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

        <main className="flex-1 min-w-0">{blocked ? <NoPermission /> : children}</main>
      </div>
    </div>
  );
}
