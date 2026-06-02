import { useApiQuery } from '@/hooks/useApi';
import { useAuthStore } from '@/stores/auth.store';

export interface OwnedBusiness {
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
  address?: {
    street: string;
    city: string;
    district?: string | null;
  } | null;
}

interface MeResponse {
  ownedBusiness: OwnedBusiness | null;
}

interface StaffMeResponse {
  data?: { id: string; userId?: string }[];
}

export function useOwnedBusiness() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const userId = useAuthStore((s) => s.user?.id);

  const meQuery = useApiQuery<MeResponse>(
    ['auth', 'me', 'business'],
    '/api/auth/me',
    { enabled: isAuthenticated && (role === 'BUSINESS_OWNER' || role === 'STAFF') },
  );

  const business = meQuery.data?.ownedBusiness ?? null;
  const businessId = business?.id ?? null;

  // STAFF için staff kaydını bul (kendi profilini düzenlemek için staffId gerekli)
  const staffMeQuery = useApiQuery<{ id: string; userId?: string }[]>(
    ['business-staff-me', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && role === 'STAFF' },
  );

  // Owner için tek staff kaydı yok; STAFF için userId eşleşeni bul
  const myStaff = role === 'STAFF' && Array.isArray(staffMeQuery.data)
    ? staffMeQuery.data.find((s) => s.userId === userId) ?? staffMeQuery.data[0]
    : null;
  const staffId = myStaff?.id ?? null;

  return {
    business,
    businessId,
    staffId,
    isLoading: meQuery.isLoading,
    isError: meQuery.isError,
    refetch: meQuery.refetch,
    canAccessPanel: role === 'BUSINESS_OWNER' || role === 'STAFF',
    isOwner: role === 'BUSINESS_OWNER',
    isStaff: role === 'STAFF',
  };
}
