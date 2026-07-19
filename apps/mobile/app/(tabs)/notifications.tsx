import { useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useQueryClient } from '@tanstack/react-query';
import { ScreenShell } from '@/components/ScreenShell';
import { EmptyState } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { useApiQuery } from '@/hooks/useApi';
import { useAuthStore } from '@/stores/auth.store';
import { api, type ApiSuccessResponse } from '@/services/api';

interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  items: AppNotification[];
  total: number;
  page: number;
  limit: number;
  hasNext: boolean;
}

function notificationIcon(type: string): keyof typeof Feather.glyphMap {
  if (type.includes('APPOINTMENT')) return 'calendar';
  if (type === 'NEW_REVIEW') return 'star';
  if (type === 'ADMIN_BROADCAST') return 'volume-2';
  return 'bell';
}

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setUnreadNotifications = useAuthStore((state) => state.setUnreadNotifications);
  const query = useApiQuery<NotificationsResponse>(
    ['notifications'],
    '/api/notifications?limit=50',
    {
      refetchOnMount: true,
      refetchOnWindowFocus: true,
    },
  );
  const items = query.data?.items ?? [];
  const unreadCount = useMemo(() => items.filter((item) => !item.isRead).length, [items]);

  const refreshUnreadCount = async () => {
    try {
      const response = await api.get<{ data: { count: number } }>('/api/notifications/unread-count');
      setUnreadNotifications(response.data.data.count);
    } catch {
      setUnreadNotifications(Math.max(0, unreadCount - 1));
    }
  };

  const updateNotificationInCache = (
    id: string,
    updater: (notification: AppNotification) => AppNotification,
  ) => {
    queryClient.setQueryData<NotificationsResponse>(['notifications'], (current) => {
      if (!current) return current;
      return {
        ...current,
        items: current.items.map((notification) =>
          notification.id === id ? updater(notification) : notification,
        ),
      };
    });
  };

  const markNotificationReadLocally = (id: string) => {
    updateNotificationInCache(id, (notification) => ({
      ...notification,
      isRead: true,
      readAt: notification.readAt ?? new Date().toISOString(),
    }));
  };

  const markNotificationReadOnServer = async (id: string) => {
    const response = await api.put<ApiSuccessResponse<{ notification: AppNotification }>>(
      `/api/notifications/${id}/read`,
      {},
    );
    updateNotificationInCache(id, (notification) => ({
      ...notification,
      ...response.data.data.notification,
      isRead: true,
      readAt:
        response.data.data.notification.readAt ??
        notification.readAt ??
        new Date().toISOString(),
    }));
  };

  const openNotification = async (item: AppNotification) => {
    if (!item.isRead) {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      markNotificationReadLocally(item.id);
      setUnreadNotifications(Math.max(0, unreadCount - 1));
      try {
        await markNotificationReadOnServer(item.id);
        await refreshUnreadCount();
      } catch {
        void query.refetch();
        // Okundu işaretlenemese de kullanıcıyı hedefe götür.
      }
    }

    const appointmentId = item.data?.appointmentId;
    if (typeof appointmentId === 'string' && appointmentId.length > 0) {
      const inviteReview = item.data?.inviteReview === true || item.data?.inviteReview === 'true';
      router.push(`/appointment/${appointmentId}${inviteReview ? '?review=1' : ''}` as any);
    }
  };

  return (
    <ScreenShell title="Bildirimler">
      {query.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Feather name="bell" size={48} color={colors.primary} />}
          title="Bildirim yok"
          description="Yeni randevu, onay ve hatırlatmalar burada görünecek."
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              tintColor={colors.primary}
              onRefresh={() => void query.refetch()}
            />
          }
          renderItem={({ item }) => {
            const icon = notificationIcon(item.type);
            return (
              <TouchableOpacity
                activeOpacity={0.78}
                style={[styles.card, !item.isRead && styles.unreadCard]}
                onPress={() => void openNotification(item)}
              >
                <View style={[styles.iconWrap, !item.isRead && styles.unreadIconWrap]}>
                  <Feather name={icon} size={18} color={colors.primary} />
                </View>
                <View style={styles.content}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {!item.isRead ? <View style={styles.dot} /> : null}
                  </View>
                  <Text style={styles.body} numberOfLines={2}>
                    {item.body}
                  </Text>
                  <Text style={styles.time}>
                    {formatDistanceToNow(new Date(item.createdAt), {
                      addSuffix: true,
                      locale: tr,
                    })}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
    gap: spacing[3],
  },
  card: {
    flexDirection: 'row',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unreadCard: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainer,
  },
  unreadIconWrap: {
    backgroundColor: colors.white,
  },
  content: {
    flex: 1,
    gap: spacing[1],
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  title: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  body: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  time: {
    marginTop: spacing[1],
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
});
