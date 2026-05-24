import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

function webGetItem(key: string): string | null {
  if (typeof globalThis.localStorage === 'undefined') return null;
  return globalThis.localStorage.getItem(key);
}

function webSetItem(key: string, value: string): void {
  globalThis.localStorage?.setItem(key, value);
}

function webRemoveItem(key: string): void {
  globalThis.localStorage?.removeItem(key);
}

export async function getSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return webGetItem(key);
  }
  return SecureStore.getItemAsync(key);
}

export async function setSecureItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webSetItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteSecureItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webRemoveItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
