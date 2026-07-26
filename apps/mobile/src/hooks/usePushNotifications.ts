import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';
import { setSecureItem } from '@/utils/secure-storage';

export const PUSH_TOKEN_KEY = 'randvy_expo_push_token';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function getProjectId(): string | undefined {
  return (
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.manifest2?.extra?.eas?.projectId
  );
}

function getPlatform() {
  return Platform.OS === 'ios' ? 'IOS' : 'ANDROID';
}

async function refreshUnreadNotifications() {
  const response = await api.get<{ data: { count: number } }>('/api/notifications/unread-count');
  useAuthStore.getState().setUnreadNotifications(response.data.data.count);
}

async function markNotificationAsRead(notificationId: unknown) {
  if (typeof notificationId !== 'string' || notificationId.length === 0) return;
  await api.put(`/api/notifications/${notificationId}/read`);
  await refreshUnreadNotifications();
}

async function registerCurrentDeviceForPush(): Promise<void> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Randvy',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0c8a5c',
    });
  }

  const projectId = getProjectId();
  const tokenResponse = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined,
  );

  await setSecureItem(PUSH_TOKEN_KEY, tokenResponse.data);

  await api.post('/api/device-tokens', {
    token: tokenResponse.data,
    platform: getPlatform(),
  });
}

export function usePushNotifications() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userId = useAuthStore((state) => state.user?.id);
  const setUnreadNotifications = useAuthStore((state) => state.setUnreadNotifications);

  useEffect(() => {
    if (!isAuthenticated || !userId) return;

    void registerCurrentDeviceForPush().catch((error) => {
      if (__DEV__) {
        console.warn('[push] device registration failed:', error);
      }
    });
  }, [isAuthenticated, userId]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const refreshUnread = () => {
      void refreshUnreadNotifications().catch(() => {});
    };

    refreshUnread();
    const interval = setInterval(refreshUnread, 60_000);
    return () => clearInterval(interval);
  }, [isAuthenticated, setUnreadNotifications]);

  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      void refreshUnreadNotifications().catch(() => {});
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      void markNotificationAsRead(data?.notificationId).catch(() => {});
      const appointmentId = data?.appointmentId;
      if (typeof appointmentId === 'string' && appointmentId.length > 0) {
        const inviteReview = data?.inviteReview === 'true' || data?.inviteReview === true;
        router.push(`/appointment/${appointmentId}${inviteReview ? '?review=1' : ''}` as any);
      } else {
        router.push({ pathname: '/(tabs)', params: { tab: 'notifications' } });
      }
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [setUnreadNotifications]);
}
