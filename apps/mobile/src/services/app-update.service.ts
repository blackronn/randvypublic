import axios from 'axios';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { getSecureItem, setSecureItem } from '@/utils/secure-storage';
import { resolveApiBaseUrl } from '@/utils/api-config';

const APP_UPDATE_CACHE_KEY = 'randvy_app_update_policy_v1';
const NON_BLOCKING_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export interface AppUpdatePolicy {
  platform: 'ios' | 'android';
  installedVersion: string;
  installedBuild: string | null;
  minimumVersion: string;
  latestVersion: string;
  updateRequired: boolean;
  updateRecommended: boolean;
  maintenanceMode: boolean;
  storeUrl: string;
  title: string;
  message: string;
  checkedAt: string;
}

interface CachedPolicy {
  cachedAt: number;
  policy: AppUpdatePolicy;
}

export interface NativeAppInfo {
  platform: 'ios' | 'android';
  version: string;
  build: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
}

export function getNativeAppInfo(): NativeAppInfo {
  const platform = Platform.OS === 'android' ? 'android' : 'ios';
  return {
    platform,
    version: Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0',
    build: Application.nativeBuildVersion ?? null,
    runtimeVersion: Updates.runtimeVersion ?? null,
    updateId: Updates.updateId ?? null,
  };
}

export function getAppRequestHeaders(): Record<string, string> {
  const info = getNativeAppInfo();
  return {
    'X-App-Platform': info.platform,
    'X-App-Version': info.version,
    ...(info.build ? { 'X-App-Build': info.build } : {}),
    ...(info.runtimeVersion ? { 'X-App-Runtime-Version': info.runtimeVersion } : {}),
    ...(info.updateId ? { 'X-App-Update-ID': info.updateId } : {}),
  };
}

function isPolicy(value: unknown): value is AppUpdatePolicy {
  if (!value || typeof value !== 'object') return false;
  const policy = value as Partial<AppUpdatePolicy>;
  return (
    (policy.platform === 'ios' || policy.platform === 'android') &&
    typeof policy.installedVersion === 'string' &&
    typeof policy.minimumVersion === 'string' &&
    typeof policy.latestVersion === 'string' &&
    typeof policy.updateRequired === 'boolean' &&
    typeof policy.updateRecommended === 'boolean' &&
    typeof policy.maintenanceMode === 'boolean' &&
    typeof policy.storeUrl === 'string' &&
    typeof policy.title === 'string' &&
    typeof policy.message === 'string'
  );
}

async function readCachedPolicy(): Promise<CachedPolicy | null> {
  try {
    const raw = await getSecureItem(APP_UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPolicy>;
    if (typeof parsed.cachedAt !== 'number' || !isPolicy(parsed.policy)) return null;
    return { cachedAt: parsed.cachedAt, policy: parsed.policy };
  } catch {
    return null;
  }
}

export async function fetchAppUpdatePolicy(): Promise<AppUpdatePolicy | null> {
  const info = getNativeAppInfo();
  try {
    const { data: response } = await axios.get<{
      success: boolean;
      data: AppUpdatePolicy;
    }>(`${resolveApiBaseUrl()}/api/mobile/app-config`, {
      params: {
        platform: info.platform,
        version: info.version,
        ...(info.build ? { build: info.build } : {}),
      },
      headers: {
        'X-Randvy-Client': 'mobile',
        ...getAppRequestHeaders(),
      },
      timeout: 5_000,
    });

    if (!response.success || !isPolicy(response.data)) return null;
    await setSecureItem(
      APP_UPDATE_CACHE_KEY,
      JSON.stringify({ cachedAt: Date.now(), policy: response.data } satisfies CachedPolicy),
    );
    return response.data;
  } catch {
    const cached = await readCachedPolicy();
    if (!cached) return null;

    if (cached.policy.updateRequired || cached.policy.maintenanceMode) return cached.policy;
    if (Date.now() - cached.cachedAt <= NON_BLOCKING_CACHE_MAX_AGE_MS) return cached.policy;
    return null;
  }
}
