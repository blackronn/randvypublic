import { useApiQuery } from '@/hooks/useApi';
import { useAuthStore } from '@/stores/auth.store';

export interface OwnedBusiness {
  id: string;
  name: string;
  slug: string;
  phone: string;
  email?: string | null;
  website?: string | null;
  description?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  avgRating: number;
  reviewCount: number;
  isApproved: boolean;
  cancellationMinHours?: number;
  slotIntervalMinutes?: number;
  whatsappConfirmationEnabled?: boolean;
  whatsappReminderEnabled?: boolean;
  checkoutReminderEnabled?: boolean;
  category?: { id: string; name: string; slug: string };
  address?: {
    street: string;
    city: string;
    district?: string | null;
    // /api/auth/me adres satirinin tamamini donuyor (address: true);
    // Isletme Bilgileri duzenleme ekrani formu buradan dolduruyor.
    postalCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
}

interface MeResponse {
  ownedBusiness: OwnedBusiness | null;
}

interface StaffProfile {
  id: string;
  userId?: string;
  autoConfirmAppointments?: boolean;
  /** Kisinin kendi "Kazancimi goster" tercihi; varsayilan acik. */
  showEarnings?: boolean;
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

  // Owner da işletme oluşturulurken bir staff kaydı alır. Her rol için oturum
  // açan kişinin kendi kaydını bul; otomatik onay kişiye özeldir.
  const staffMeQuery = useApiQuery<StaffProfile[]>(
    ['business-staff-me', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && (role === 'BUSINESS_OWNER' || role === 'STAFF') },
  );

  const myStaff = Array.isArray(staffMeQuery.data)
    ? staffMeQuery.data.find((s) => s.userId === userId) ?? null
    : null;
  const staffId = myStaff?.id ?? null;

  return {
    business,
    businessId,
    staffId,
    staffProfile: myStaff,
    // "Kazancimi goster". Kayit gelmeden (yukleniyor) ya da alan yoksa ACIK
    // kabul edilir: varsayilan herkes icin acik, kapatmak kisinin secimi.
    showEarnings: myStaff ? myStaff.showEarnings !== false : true,
    isLoading: meQuery.isLoading,
    isError: meQuery.isError,
    refetch: meQuery.refetch,
    canAccessPanel: role === 'BUSINESS_OWNER' || role === 'STAFF',
    isOwner: role === 'BUSINESS_OWNER',
    isStaff: role === 'STAFF',
  };
}
