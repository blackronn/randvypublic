import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { clearAuth } from './auth-storage';
import { API_URL } from './resolve-url';
import { notifyAuthInvalidated } from './auth-session';

const BROWSER_API_URL = '/backend';
const apiBaseUrl = typeof window === 'undefined' ? API_URL : BROWSER_API_URL;

export const api = axios.create({
  baseURL: apiBaseUrl,
  headers: { 'Content-Type': 'application/json', 'X-Randvy-Client': 'web' },
  withCredentials: true,
  timeout: 15000,
});

let isRefreshing = false;
let queue: Array<{ resolve: () => void; reject: (e: unknown) => void }> = [];

function processQueue(succeeded: boolean, err?: unknown) {
  queue.forEach(({ resolve, reject }) => (succeeded ? resolve() : reject(err)));
  queue = [];
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    const url = original?.url ?? '';
    const isSessionStart = url.includes('/api/auth/login') || url.includes('/api/auth/verify-email');
    const isRefresh = url.includes('/api/auth/refresh-token');
    if (error.response?.status === 401 && original && !original._retry && !isSessionStart && !isRefresh) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          queue.push({
            resolve: () => resolve(api(original)),
            reject,
          });
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        await axios.post(`${apiBaseUrl}/api/auth/refresh-token`, {}, {
          withCredentials: true,
          headers: { 'Content-Type': 'application/json', 'X-Randvy-Client': 'web' },
        });
        processQueue(true);
        return api(original);
      } catch (e) {
        processQueue(false, e);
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
