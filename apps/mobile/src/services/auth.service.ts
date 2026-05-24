import { api, type ApiSuccessResponse } from './api';
import type { AuthUser } from '@/stores/auth.store';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role?: 'CUSTOMER' | 'BUSINESS_OWNER';
}

export interface AuthTokensResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

export const authService = {
  async login(payload: LoginPayload) {
    const { data } = await api.post<ApiSuccessResponse<AuthTokensResponse>>(
      '/api/auth/login',
      payload,
    );
    return data.data;
  },

  async register(payload: RegisterPayload) {
    const { data } = await api.post<ApiSuccessResponse<AuthUser>>(
      '/api/auth/register',
      payload,
    );
    return data.data;
  },

  async verifyEmail(token: string) {
    const { data } = await api.post<ApiSuccessResponse<AuthUser>>('/api/auth/verify-email', {
      token,
    });
    return data.data;
  },

  async forgotPassword(email: string) {
    const { data } = await api.post<ApiSuccessResponse<{ message: string }>>(
      '/api/auth/forgot-password',
      { email },
    );
    return data.data;
  },

  async resetPassword(token: string, newPassword: string) {
    await api.post<ApiSuccessResponse<null>>('/api/auth/reset-password', {
      token,
      newPassword,
    });
  },

  /** TODO: Backend — POST /api/auth/resend-verification */
  async resendVerification(_email: string) {
    return { message: 'Doğrulama kodu e-postanıza yeniden gönderildi.' };
  },

  async getMe() {
    const { data } = await api.get<ApiSuccessResponse<AuthUser>>('/api/auth/me');
    return data.data;
  },
};
