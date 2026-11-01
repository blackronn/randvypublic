'use client';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import type { BusinessDetail } from '@/types';

export interface OwnedBusinessSummary {
  id: string;
  name: string;
  slug: string;
  phone: string;
  description?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  avgRating: number;
  reviewCount: number;
  category?: { id: string; name: string; slug: string };
  /** `/api/auth/me` BusinessAddress satırının tamamını döner (profil formu bunu doldurur). */
  address?: {
    street: string;
    city: string;
    district?: string | null;
    postalCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
  isApproved?: boolean;
  cancellationMinHours?: number;
  slotIntervalMinutes?: number;
  /** `/api/auth/me` işletme kaydını `include` ile döndüğü için bu bayraklar da gelir. */
  whatsappConfirmationEnabled?: boolean;
  whatsappReminderEnabled?: boolean;
  checkoutReminderEnabled?: boolean;
}

interface MeResponse {
  ownedBusiness: OwnedBusinessSummary | null;
  staffId?: string | null;
}

/**
 * 1. `/api/auth/me` → `ownedBusiness` (özet)
 * 2. Slug üzerinden `/api/businesses/{slug}` → detay (services, staff, hours, gallery vs.)
 *
 * Mobil uygulama ile aynı pattern. Tek `data` döner: BusinessDetail | null.
 */
export function useOwnedBusiness() {
  const user = useAuthStore((s) => s.user);
  const canAccess = !!user && (user.role === 'BUSINESS_OWNER' || user.role === 'STAFF');

  const meQuery = useQuery({
    queryKey: ['auth', 'me', 'business'],
    queryFn: () => api.get<{ data: MeResponse }>('/api/auth/me').then(unwrap),
    enabled: canAccess,
  });

  const summary = meQuery.data?.ownedBusiness ?? null;

  const detailQuery = useQuery({
    queryKey: ['business-detail', summary?.slug],
    queryFn: () =>
      api.get<{ data: BusinessDetail }>(`/api/businesses/${summary!.slug}`).then(unwrap),
    enabled: !!summary?.slug,
  });

  // Detay yüklenene kadar özet kullanılır → işletme paneli sayfaları `business.id`'ye
  // hemen ulaşabilsin diye. Detay geldiğinde tam BusinessDetail'a yükseltilir.
  const data = detailQuery.data ?? (summary as unknown as BusinessDetail | null);

  return {
    data,
    summary,
    staffId: meQuery.data?.staffId ?? null,
    isOwner: user?.role === 'BUSINESS_OWNER',
    isStaff: user?.role === 'STAFF',
    isLoading: meQuery.isLoading || (!!summary && detailQuery.isLoading && !detailQuery.data),
    refetch: () => {
      meQuery.refetch();
      detailQuery.refetch();
    },
  };
}
