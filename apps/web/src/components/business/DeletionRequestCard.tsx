'use client';
import { useState, type ReactElement } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

/**
 * ISLETME SILME TALEBI KARTI (ayarlar sayfasi, yalnizca sahip).
 *
 * Isletme dogrudan silinmez: talep admin onayina gider, sahip bu arada paneli
 * kullanmaya devam eder. Bekleyen talep varsa kart "inceleniyor" durumunu ve
 * iptal dugmesini gosterir; son karar (red/onay notu) da burada okunur.
 */

type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

interface DeletionRequest {
  id: string;
  status: RequestStatus;
  reason: string | null;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export function DeletionRequestCard({ businessId }: { businessId: string }): ReactElement | null {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isOwner = user?.role === 'BUSINESS_OWNER';
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const queryKey = ['business-deletion-request', businessId];
  const { data: request } = useQuery({
    queryKey,
    queryFn: () =>
      api
        .get<{ data: DeletionRequest | null }>(`/api/businesses/${businessId}/deletion-request`)
        .then(unwrap),
    enabled: isOwner,
  });

  // Personel isletmeyi silemez; kart hic cizilmez.
  if (!isOwner) return null;

  const pending = request?.status === 'PENDING' ? request : null;

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post(`/api/businesses/${businessId}/deletion-request`, {
        reason: reason.trim() || null,
      });
      setOpen(false);
      setReason('');
      setMsg({ ok: true, text: 'Talebiniz alındı. İnceleme sonucunu bildirimle ileteceğiz.' });
      void qc.invalidateQueries({ queryKey });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setMsg({ ok: false, text: err.response?.data?.message ?? 'Talep gönderilemedi' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm('Bekleyen silme talebiniz geri çekilecek. Devam edilsin mi?')) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.delete(`/api/businesses/${businessId}/deletion-request`);
      setMsg({ ok: true, text: 'Silme talebiniz iptal edildi.' });
      void qc.invalidateQueries({ queryKey });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setMsg({ ok: false, text: err.response?.data?.message ?? 'İptal edilemedi' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-8 rounded-xl border border-danger/30 bg-white p-5">
      <h2 className="font-semibold text-danger">İşletmeyi Sil</h2>
      <p className="mt-1 text-sm text-gray-600">
        Talebiniz onaylandığında işletme hesabınız ve verileriniz (randevular, adisyonlar,
        müşteriler, masraflar ve tüm geçmiş) kalıcı olarak silinir; bu işlem geri alınamaz.
        İnceleme tamamlanana kadar paneli kullanmaya devam edebilirsiniz.
      </p>

      {pending ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-amber-800">Silme talebi inceleniyor</p>
            <p className="text-xs text-amber-700">
              Gönderildi: {new Date(pending.createdAt).toLocaleString('tr-TR')}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={cancel} loading={busy}>
            Talebi İptal Et
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="danger" onClick={() => setOpen(true)}>
            Silme Talebi Oluştur
          </Button>
          {request?.status === 'REJECTED' && (
            <span className="text-xs text-gray-500">
              Son talebiniz reddedildi{request.adminNote ? `: ${request.adminNote}` : '.'}
            </span>
          )}
        </div>
      )}

      {msg && (
        <p className={msg.ok ? 'mt-3 text-sm font-medium text-success' : 'mt-3 text-sm font-medium text-danger'}>
          {msg.text}
        </p>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="İşletme Silme Talebi" size="sm">
        <p className="text-sm text-gray-600">
          Talebiniz admin tarafından incelenecek. Onaylandığında işletmeniz ve verileriniz
          kalıcı olarak silinir; bu işlem geri alınamaz.
        </p>
        <label className="mt-4 block text-sm font-medium">Sebep (isteğe bağlı)</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="İşletmemi kapatıyorum"
          className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Vazgeç
          </Button>
          <Button variant="danger" onClick={submit} loading={busy}>
            Talebi Gönder
          </Button>
        </div>
      </Modal>
    </div>
  );
}
