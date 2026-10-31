'use client';
import { useQuery } from '@tanstack/react-query';
import { Bell } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { Skeleton } from '@/components/ui/Skeleton';

interface Notification {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage(): React.JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      api
        .get('/api/notifications')
        .then((r) => {
          // API {items,...} ya da düz dizi dönebilir → her zaman diziye normalize et (yoksa .map patlar)
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as Notification[];
        })
        .catch(() => [] as Notification[]),
  });

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Bildirimler</h1>

      {isLoading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Bell size={32} className="mx-auto text-ink-dim mb-3" />
          <h3 className="font-semibold">Henüz bildirim yok</h3>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {data!.map((n) => (
            <div key={n.id} className={`p-4 ${!n.isRead ? 'bg-primary-100/30' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-sm">{n.title}</p>
                  <p className="text-sm text-ink-dim mt-0.5">{n.body}</p>
                </div>
                <span className="text-xs text-ink-dim">
                  {new Date(n.createdAt).toLocaleDateString('tr-TR')}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
