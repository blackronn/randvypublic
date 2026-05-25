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

export function useOwnedBusiness() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);

  const query = useApiQuery<MeResponse>(
    ['auth', 'me', 'business'],
    '/api/auth/me',
    { enabled: isAuthenticated && (role === 'BUSINESS_OWNER' || role === 'STAFF') },
  );

  const business = query.data?.ownedBusiness ?? null;
  const businessId = business?.id ?? null;

  return {
    business,
    businessId,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    canAccessPanel: role === 'BUSINESS_OWNER' || role === 'STAFF',
    isOwner: role === 'BUSINESS_OWNER',
  };
}
