'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

/**
 * ISLETME SILME TALEPLERI
 *
 * Isletme sahibi uygulamadan "isletmemi sil" dediginde veri silinmez; talep
 * buraya duser. Onay → mevcut anonimlestirme akisi calisir (GERI ALINAMAZ),
 * red → sahibe notla bildirim gider. Her iki karar AdminAuditLog'a yazilir.
 */

type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

interface DeletionRequest {
  id: string;
  status: RequestStatus;
  reason: string | null;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  business: { id: string; name: string; slug: string; isActive: boolean } | null;
  requestedBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  } | null;
  resolvedByAdmin: { id: string; firstName: string; lastName: string } | null;
}

interface ListResult {
  items: DeletionRequest[];
  total: number;
}

const STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: 'Bekliyor',
  APPROVED: 'Onaylandi',
  REJECTED: 'Reddedildi',
  CANCELLED: 'Iptal edildi',
};

const STATUS_CLASS: Record<RequestStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-700',
  APPROVED: 'bg-red-50 text-red-700',
  REJECTED: 'bg-slate-100 text-slate-600',
  CANCELLED: 'bg-slate-100 text-slate-500',
};

function formatDate(value: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
}

export default function DeletionRequestsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RequestStatus | ''>('PENDING');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, refetch, isLoading } = useQuery({
    queryKey: ['admin-deletion-requests', status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      params.set('limit', '100');
      const { data } = await api.get<ApiSuccess<ListResult>>(`/api/admin/deletion-requests?${params}`);
      return data.data;
    },
  });

  const resolve = async (request: DeletionRequest, action: 'approve' | 'reject') => {
    const bizName = request.business?.name ?? 'Isletme';
    let note: string | null = null;

    if (action === 'approve') {
      // Onay geri alinamaz; admin ne yaptigini acikca gorsun.
      const ok = window.confirm(
        `"${bizName}" icin silme talebini ONAYLIYORSUNUZ.\n\nBu islem GERI ALINAMAZ, isletme verileri silinecek (profil, personel, musteriler, galeri). Randevu ve tahsilat kayitlari muhasebe izi olarak anonim kalir.\n\nDevam edilsin mi?`,
      );
      if (!ok) return;
      note = window.prompt('Onay notu (istege bagli, sahibe bildirimde gider):', '') ?? null;
    } else {
      // Red gerekcesi zorunlu: sahip "neden?" sorusunu bildirimde okuyacak.
      const input = window.prompt(`"${bizName}" icin RED gerekcesi (sahibe iletilecek):`, '');
      if (input === null) return;
      if (!input.trim()) {
        setError('Red gerekcesi bos olamaz');
        return;
      }
      note = input.trim();
    }

    setBusyId(request.id);
    setError(null);
    try {
      await api.patch(`/api/admin/deletion-requests/${request.id}`, {
        action,
        note: note && note.trim() ? note.trim() : null,
      });
      void refetch();
      // Sidebar rozeti ayni sorguyu kullaniyor; hemen dussun.
      void qc.invalidateQueries({ queryKey: ['admin-deletion-requests-pending-count'] });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setError(err.response?.data?.message ?? 'Islem basarisiz');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Header title="Silme Talepleri" subtitle={`${data?.total ?? 0} talep`} />

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Isletme Silme Talepleri</h2>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as RequestStatus | '')}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="PENDING">Bekleyenler</option>
            <option value="APPROVED">Onaylananlar</option>
            <option value="REJECTED">Reddedilenler</option>
            <option value="CANCELLED">Iptal edilenler</option>
            <option value="">Tumu</option>
          </select>
        </div>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div className="space-y-3">
          {isLoading && <p className="text-sm text-slate-400">Yukleniyor...</p>}
          {!isLoading && (data?.items.length ?? 0) === 0 && (
            <p className="text-sm text-slate-400">Bu durumda talep yok.</p>
          )}
          {data?.items.map((request) => {
            const owner = request.requestedBy;
            const busy = busyId === request.id;
            return (
              <div key={request.id} className="rounded-lg border border-slate-100 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-slate-900">{request.business?.name ?? 'Silinmis isletme'}</p>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[request.status]}`}>
                        {STATUS_LABEL[request.status]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Sahip: {owner ? `${owner.firstName} ${owner.lastName} · ${owner.email}${owner.phone ? ` · ${owner.phone}` : ''}` : 'Bilinmiyor'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Talep: {formatDate(request.createdAt)}
                      {request.resolvedAt && ` · Karar: ${formatDate(request.resolvedAt)}`}
                      {request.resolvedByAdmin && ` (${request.resolvedByAdmin.firstName} ${request.resolvedByAdmin.lastName})`}
                    </p>
                    <p className="mt-2 text-sm text-slate-700">
                      <span className="text-slate-400">Sebep:</span> {request.reason?.trim() || 'Belirtilmemis'}
                    </p>
                    {request.adminNote && (
                      <p className="mt-1 text-sm text-slate-700">
                        <span className="text-slate-400">Admin notu:</span> {request.adminNote}
                      </p>
                    )}
                  </div>

                  {request.status === 'PENDING' && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void resolve(request, 'reject')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Reddet
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void resolve(request, 'approve')}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {busy ? 'Isleniyor...' : 'Onayla ve Sil'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
