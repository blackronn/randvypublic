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
  termsAccepted: boolean;
  termsVersion: string;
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

  async verifyEmail(token: string, email: string) {
    // Backend doğrulama sonrası auto-login için { user, accessToken, refreshToken } döner.
    // GÜVENLİK: OTP hesaba bağlı olduğu için email de gönderilir.
    const { data } = await api.post<ApiSuccessResponse<AuthTokensResponse>>('/api/auth/verify-email', {
      token,
      email,
    });
    return data.data;
  },

  async changePassword(currentPassword: string, newPassword: string) {
    const { data } = await api.post<ApiSuccessResponse<{ accessToken: string; refreshToken: string }>>(
      '/api/auth/change-password',
      { currentPassword, newPassword },
    );
    return data.data;
  },

  async requestEmailChange(currentPassword: string, newEmail: string) {
    const { data } = await api.post<ApiSuccessResponse<{ newEmail: string; expiresAt: string; message: string }>>(
      '/api/auth/email-change/request',
      { currentPassword, newEmail },
    );
    return data.data;
  },

  async confirmEmailChange(token: string) {
    const { data } = await api.post<ApiSuccessResponse<AuthTokensResponse>>(
      '/api/auth/email-change/confirm',
      { token },
    );
    return data.data;
  },

  async updateMe(payload: { firstName?: string; lastName?: string; phone?: string | null; avatarUrl?: string | null }) {
    const { data } = await api.put<ApiSuccessResponse<AuthUser>>('/api/auth/me', payload);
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

  async resendVerification(email: string, channel?: 'whatsapp' | 'email') {
    const { data } = await api.post<ApiSuccessResponse<{ message: string }>>(
      '/api/auth/resend-verification',
      { email, channel },
    );
    return data.data;
  },

  async getMe() {
    const { data } = await api.get<ApiSuccessResponse<AuthUser>>('/api/auth/me');
    return data.data;
  },
};
