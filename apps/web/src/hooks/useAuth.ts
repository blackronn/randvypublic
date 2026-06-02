import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import type { User } from '@/types';

interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export function useLogin() {
  const setAuth = useAuthStore((s) => s.setAuth);
  return useMutation({
    mutationFn: (data: { email: string; password: string }) =>
      api.post<{ data: AuthResponse }>('/api/auth/login', data).then(unwrap),
    onSuccess: (data) => setAuth(data),
  });
}

export function useRegister() {
  const setAuth = useAuthStore((s) => s.setAuth);
  return useMutation({
    mutationFn: (data: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      phone?: string;
      role?: 'CUSTOMER' | 'BUSINESS_OWNER';
    }) =>
      api.post<{ data: AuthResponse }>('/api/auth/register', data).then(unwrap),
    onSuccess: (data) => setAuth(data),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (email: string) =>
      api.post('/api/auth/forgot-password', { email }).then((r) => r.data),
  });
}

export function useUpdateMe() {
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: (data: Partial<User>) =>
      api.put<{ data: User }>('/api/auth/me', data).then(unwrap),
    onSuccess: (user) => setUser(user),
  });
}
