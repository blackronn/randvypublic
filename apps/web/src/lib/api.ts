import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import {
  getToken,
  setToken,
  getRefreshToken,
  setRefreshToken,
  clearAuth,
} from './auth-storage';
import { API_URL } from './resolve-url';
import { notifyAuthInvalidated } from './auth-session';

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let queue: Array<{ resolve: (t: string) => void; reject: (e: unknown) => void }> = [];

function processQueue(token: string | null, err?: unknown) {
  queue.forEach(({ resolve, reject }) => (token ? resolve(token) : reject(err)));
  queue = [];
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    if (error.response?.status === 401 && original && !original._retry) {
      const rt = getRefreshToken();
      if (!rt) {
        clearAuth();
        notifyAuthInvalidated();
        if (typeof window !== 'undefined') {
          // sadece korunan sayfalardan ise login'e at
          const path = window.location.pathname;
          if (path.startsWith('/account') || path.startsWith('/business-panel')) {
            window.location.href = '/login';
          }
        }
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          queue.push({
            resolve: (t) => {
              if (original.headers) original.headers.Authorization = `Bearer ${t}`;
              resolve(api(original));
            },
            reject,
          });
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post<{
          data: { accessToken: string; refreshToken: string };
        }>(`${API_URL}/api/auth/refresh-token`, { refreshToken: rt });
        setToken(data.data.accessToken);
        setRefreshToken(data.data.refreshToken);
        processQueue(data.data.accessToken);
        if (original.headers) original.headers.Authorization = `Bearer ${data.data.accessToken}`;
        return api(original);
      } catch (e) {
        processQueue(null, e);
        clearAuth();
        notifyAuthInvalidated();
        if (typeof window !== 'undefined') {
          const path = window.location.pathname;
          if (path.startsWith('/account') || path.startsWith('/business-panel')) {
            window.location.href = '/login';
          }
        }
        return Promise.reject(e);
      } finally {
        isRefreshing = false;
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

// Axios response → API'nin `data` alanını döner.
// Generic kullanımda Axios payload tipi `{ data: T }` veya `ApiSuccess<T>` olabilir.
export function unwrap<T>(res: { data: { data: T } | ApiSuccess<T> }): T {
  return (res.data as { data: T }).data;
}
