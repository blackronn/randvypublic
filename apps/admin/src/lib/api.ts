import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { clearToken } from './auth';

const upstreamApiUrl = (
  process.env.NEXT_PUBLIC_API_URL ?? 'https://randvyapi-production.up.railway.app'
).replace(/\/+$/, '');
const baseURL = typeof window === 'undefined' ? upstreamApiUrl : '/backend';

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json', 'X-Randvy-Client': 'admin' },
  withCredentials: true,
});

let refreshPromise: Promise<void> | null = null;

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const url = original?.url ?? '';
    const cannotRefresh = url.includes('/api/auth/login') || url.includes('/api/auth/refresh-token');
    if (error.response?.status === 401 && original && !original._retry && !cannotRefresh) {
      original._retry = true;
      try {
        refreshPromise ??= axios.post(`${baseURL}/api/auth/refresh-token`, {}, {
          withCredentials: true,
          headers: { 'Content-Type': 'application/json', 'X-Randvy-Client': 'admin' },
        }).then(() => undefined).finally(() => {
          refreshPromise = null;
        });
        await refreshPromise;
        return api(original);
      } catch {
        clearToken();
        if (typeof window !== 'undefined') window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

export interface ApiSuccess<T> {
  success: boolean;
  data: T;
  message?: string | null;
}
