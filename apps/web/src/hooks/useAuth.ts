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
  // Register token DÖNDÜRMEZ — önce e-posta doğrulama gerekir, bu yüzden setAuth yok.
  return useMutation({
    mutationFn: (data: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      phone?: string;
      role?: 'CUSTOMER' | 'BUSINESS_OWNER';
      termsAccepted: boolean;
      termsVersion: string;
    }) => api.post('/api/auth/register', data).then((r) => r.data),
  });
}

export function useVerifyEmail() {
  // Doğrulama artık token döndürüyor → otomatik giriş yap (setAuth)
  // GÜVENLİK: OTP hesaba bağlı olduğu için email de gönderilir.
  const setAuth = useAuthStore((s) => s.setAuth);
  return useMutation({
    mutationFn: ({ token, email }: { token: string; email: string }) =>
      api.post<{ data: AuthResponse }>('/api/auth/verify-email', { token, email }).then(unwrap),
    onSuccess: (data) => setAuth(data),
  });
}

export function useChangePassword() {
  const user = useAuthStore((s) => s.user);
  const setAuth = useAuthStore((s) => s.setAuth);
  return useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) =>
      api
        .post<{ data: { accessToken: string; refreshToken: string } }>('/api/auth/change-password', data)
        .then(unwrap),
    onSuccess: (tokens) => {
      if (user) setAuth({ user, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    },
  });
}

export function useRequestEmailChange() {
  return useMutation({
    mutationFn: (data: { currentPassword: string; newEmail: string }) =>
      api.post<{ data: { newEmail: string; expiresAt: string; message: string } }>('/api/auth/email-change/request', data).then(unwrap),
  });
}

export function useConfirmEmailChange() {
  const setAuth = useAuthStore((s) => s.setAuth);
  return useMutation({
    mutationFn: (data: { token: string }) =>
      api.post<{ data: AuthResponse }>('/api/auth/email-change/confirm', data).then(unwrap),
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
