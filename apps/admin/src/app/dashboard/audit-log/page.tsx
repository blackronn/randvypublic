'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface AuditLog {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
  actorAdmin?: { firstName: string; lastName: string } | null;
}

export default function AuditLogPage() {
  const { data } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: async () => {
      const { data } = await api.get<ApiSuccess<AuditLog[]>>('/api/admin/audit-logs?limit=100');
      return data.data;
    },
  });

  return (
    <div>
      <Header title="Audit Log" subtitle={`${data?.length ?? 0} kayit`} />
      <div className="space-y-3">
        {data?.map((log) => (
          <div key={log.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{log.action}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {log.targetType} · {log.targetId}
                </p>
              </div>
              <div className="text-right text-xs text-slate-400">
                <p>{log.actorAdmin ? `${log.actorAdmin.firstName} ${log.actorAdmin.lastName}` : 'Sistem'}</p>
                <p>{new Date(log.createdAt).toLocaleString('tr-TR')}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
