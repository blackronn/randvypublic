'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { getCurrentUser, type CurrentUser } from '@/lib/user';

interface UserContextValue {
  user: CurrentUser | null;
  businessId: string | null;
  isLoading: boolean;
}

const UserContext = createContext<UserContextValue>({
  user: null,
  businessId: null,
  isLoading: true,
});

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    setUser(getCurrentUser());
  }, []);

  const needsBusiness = user?.role === 'BUSINESS_OWNER' || user?.role === 'STAFF';

  const { data: meData, isLoading } = useQuery({
    queryKey: ['me-business'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{
        id: string;
        email: string;
        firstName: string;
        role: string;
        ownedBusiness?: { id: string };
      }>>('/api/auth/me');
      return res.data;
    },
    enabled: needsBusiness,
    staleTime: 5 * 60 * 1000,
  });

  const businessId = meData?.ownedBusiness?.id ?? null;

  return (
    <UserContext.Provider value={{ user, businessId, isLoading: needsBusiness ? isLoading : false }}>
      {children}
    </UserContext.Provider>
  );
}

export function useCurrentUser() {
  return useContext(UserContext);
}
