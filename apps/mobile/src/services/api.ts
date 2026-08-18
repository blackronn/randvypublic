import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/stores/auth.store';
import { getSecureItem } from '@/utils/secure-storage';
import { resolveApiBaseUrl } from '@/utils/api-config';
import { getAppRequestHeaders, getNativeAppInfo } from '@/services/app-update.service';
import { useAppUpdateStore } from '@/stores/app-update.store';
import { resetToAfterLogout } from '@/lib/session-exit';

export const API_URL = resolveApiBaseUrl();

if (__DEV__) {
  console.log('[api] baseURL:', API_URL);
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    'X-Randvy-Client': 'mobile',
  },
});

export interface ApiSuccessResponse<T> {
  success: boolean;
  data: T;
  error: string | null;
  message: string | null;
}

let isRefreshing = false;
let refreshQueue: Array<(token: string | null) => void> = [];

function processQueue(token: string | null) {
  refreshQueue.forEach((cb) => cb(token));
  refreshQueue = [];
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  for (const [key, value] of Object.entries(getAppRequestHeaders())) {
    config.headers[key] = value;
  }
  const token =
    useAuthStore.getState().accessToken ?? (await getSecureItem('appointly_access_token'));

  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiSuccessResponse<unknown>>) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 426 && error.response.data?.error === 'APP_UPDATE_REQUIRED') {
      const info = getNativeAppInfo();
      const details = error.response.data.data as {
        minimumVersion?: string;
        storeUrl?: string;
        title?: string;
      } | null;
      useAppUpdateStore.getState().setBlocking({
        kind: 'update',
        title: details?.title ?? "Randvy'yi güncelle",
        message:
          error.response.data.message ?? 'Devam etmek için uygulamanın en güncel sürümünü yükle.',
        storeUrl: details?.storeUrl ?? null,
        minimumVersion: details?.minimumVersion ?? info.version,
      });
      return Promise.reject(
        new Error(error.response.data.message ?? 'Uygulama güncellemesi gerekli'),
      );
    }

    if (error.response?.status === 503 && error.response.data?.error === 'APP_MAINTENANCE') {
      useAppUpdateStore.getState().setBlocking({
        kind: 'maintenance',
        title: 'Kısa süreli bakımdayız',
        message: error.response.data.message ?? 'Lütfen biraz sonra tekrar deneyin.',
        storeUrl: null,
      });
      return Promise.reject(new Error(error.response.data.message ?? 'Uygulama bakımda'));
    }

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      const hadToken =
        useAuthStore.getState().accessToken ?? (await getSecureItem('appointly_access_token'));

      if (!hadToken) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshQueue.push((token) => {
            if (!token) {
              reject(error);
              return;
            }
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            resolve(api(originalRequest));
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken =
          useAuthStore.getState().refreshToken ?? (await getSecureItem('appointly_refresh_token'));

        if (!refreshToken) {
          throw new Error('No refresh token');
        }

        const { data } = await axios.post<
          ApiSuccessResponse<{ accessToken: string; refreshToken: string }>
        >(`${API_URL}/api/auth/refresh-token`, { refreshToken });

        const newAccess = data.data.accessToken;
        const newRefresh = data.data.refreshToken;
        await useAuthStore.getState().setTokens(newAccess, newRefresh);
        processQueue(newAccess);
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        }
        return api(originalRequest);
      } catch {
        processQueue(null);
        await useAuthStore.getState().logout();
        // Oturum süresi dolduğunda kullanıcıyı login duvarına çarpma —
        // misafir olarak Keşfet'e düşür; istediğinde Profil > Giriş'ten girer.
        // Yığın da temizlenir: aksi halde geri tuşu, oturumu düşmüş
        // kullanıcıyı panelin içindeki eski ekranlara geri sokuyordu.
        resetToAfterLogout('/(tabs)');
        return Promise.reject(error);
      } finally {
        isRefreshing = false;
      }
    }

    if (error.response?.status && error.response.status >= 500) {
      const serverError = new Error('Sunucu hatası. Lütfen daha sonra tekrar deneyin.');
      return Promise.reject(serverError);
    }

    const message = error.response?.data?.message ?? error.message ?? 'Bir hata oluştu';
    return Promise.reject(new Error(message));
  },
);
