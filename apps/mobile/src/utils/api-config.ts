import { Platform } from 'react-native';
import Constants from 'expo-constants';

const PROD_API_URL = 'https://randvyapi-production.up.railway.app';
const DEV_API_URL = 'http://localhost:4000';
const DEFAULT_API_URL = __DEV__ ? DEV_API_URL : PROD_API_URL;

const ENV_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/$/, '');

function getExpoLanHost(): string | null {
  const debuggerHost = Constants.expoGoConfig?.debuggerHost;
  if (debuggerHost) {
    const ip = debuggerHost.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') return ip;
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') return ip;
  }

  return null;
}

/**
 * Geliştirmede localhost yerine Expo'nun LAN IP'sini kullanır (fiziksel cihaz / Expo Go).
 * Web ve .env'de özel IP varsa ona saygı duyar.
 */
export function resolveApiBaseUrl(): string {
  const host = ENV_URL.replace(/^https?:\/\//, '').split(':')[0];
  const port = ENV_URL.match(/:(\d+)/)?.[1] ?? '4000';

  if (!__DEV__ && (host === 'localhost' || host === '127.0.0.1')) {
    return PROD_API_URL;
  }

  if (host !== 'localhost' && host !== '127.0.0.1') {
    return ENV_URL;
  }

  if (Platform.OS === 'web') {
    return ENV_URL;
  }

  if (Platform.OS === 'android') {
    const lan = getExpoLanHost();
    if (lan) return `http://${lan}:${port}`;
    return `http://10.0.2.2:${port}`;
  }

  const lan = getExpoLanHost();
  if (lan) return `http://${lan}:${port}`;

  return ENV_URL;
}

export function getApiBaseUrl(): string {
  return resolveApiBaseUrl();
}

export function getApiConnectionHint(): string | null {
  const resolved = resolveApiBaseUrl();
  const envHost = ENV_URL.replace(/^https?:\/\//, '').split(':')[0];

  if (Platform.OS === 'web') return null;

  if (envHost === 'localhost' || envHost === '127.0.0.1') {
    if (resolved !== ENV_URL) {
      return `API otomatik: ${resolved} (Expo LAN IP)`;
    }
    return `Telefonda localhost çalışmaz. apps/mobile/.env → EXPO_PUBLIC_API_URL=http://BILGISAYAR_IP:4000`;
  }
  return null;
}
