'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Umbrella, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import type { BusinessStaff } from '@/types';

interface TimeOff {
  id: string;
  startDate: string;
  endDate: string;
  reason?: string;
  staffId?: string;
  staff?: { firstName: string; lastName: string };
}

interface TimeOffForm {
  startDate: string;
  endDate: string;
  staffId: string;
  reason: string;
}

const today = new Date().toISOString().slice(0, 10);
const EMPTY: TimeOffForm = { startDate: today, endDate: today, staffId: '', reason: '' };

export default function TimeOffPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<TimeOffForm>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['time-off', business?.id],
    queryFn: () =>
      api.get<{ data: TimeOff[] }>(`/api/businesses/${business!.id}/time-off`).then(unwrap),
    enabled: !!business,
  });

  const { data: staffList } = useQuery({
    queryKey: ['staff', business?.id],
    queryFn: () =>
      api.get<{ data: BusinessStaff[] }>(`/api/businesses/${business!.id}/staff`).then(unwrap),
    enabled: !!business && modalOpen,
  });

  const set = (key: keyof TimeOffForm, value: string) =>
    setForm((p) => ({ ...p, [key]: value }));

  const openModal = () => {
    setForm({ ...EMPTY, startDate: today, endDate: today });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    if (!business) return;
    if (!form.startDate || !form.endDate) {
      setFormError('Başlangıç ve bitiş tarihi zorunludur.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await api.post(`/api/businesses/${business.id}/time-off`, {
        startDate: form.startDate,
        endDate: form.endDate,
        staffId: form.staffId || undefined,
        reason: form.reason.trim() || undefined,
      });
      await qc.invalidateQueries({ queryKey: ['time-off', business.id] });
      setModalOpen(false);
    } catch (e: any) {
      setFormError(e.response?.data?.message ?? e.response?.data?.error ?? 'İşlem başarısız');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!business) return;
    try {
      await api.delete(`/api/businesses/${business.id}/time-off/${id}`);
      await qc.invalidateQueries({ queryKey: ['time-off', business.id] });
    } catch {
      // silently ignore
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-3xl">
      <PanelHeader
        title="İzinler ve Tatiller"
        subtitle="Tatil günlerini işaretle, randevu alınmasını engelle"
        right={
          <Button size="sm" onClick={openModal}>
            <Plus size={14} /> İzin Ekle
          </Button>
        }
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : (data ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Umbrella size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">Aktif izin yok.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {data!.map((t) => (
            <div key={t.id} className="p-4 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm">
                  {new Date(t.startDate).toLocaleDateString('tr-TR')} -{' '}
                  {new Date(t.endDate).toLocaleDateString('tr-TR')}
                </p>
                {t.staff && (
                  <p className="text-xs text-ink-dim mt-0.5">
                    {t.staff.firstName} {t.staff.lastName}
                  </p>
                )}
                {t.reason && <p className="text-xs text-ink-dim mt-0.5">{t.reason}</p>}
              </div>
              <button
                onClick={() => setDeleteId(t.id)}
                className="p-2 rounded-lg hover:bg-red-50 text-ink-dim hover:text-danger shrink-0"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="İzin Ekle" size="sm">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Başlangıç"
              type="date"
              value={form.startDate}
              onChange={(e) => set('startDate', e.target.value)}
            />
            <Input
              label="Bitiş"
              type="date"
              value={form.endDate}
              onChange={(e) => set('endDate', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">
              Personel <span className="font-normal text-ink-dim">(isteğe bağlı, boş bırakırsan tüm işletme)</span>
            </label>
            <select
              value={form.staffId}
              onChange={(e) => set('staffId', e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Tüm işletme</option>
              {(staffList ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Neden (isteğe bağlı)"
            value={form.reason}
            onChange={(e) => set('reason', e.target.value)}
            placeholder="Bayram tatili, izin..."
          />
          {formError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{formError}</p>
          )}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSubmit} loading={submitting} className="flex-1">Ekle</Button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirm */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="İzni Sil" size="sm">
        <p className="text-sm text-ink-mid mb-6">Bu izni silmek istediğinize emin misiniz?</p>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={() => setDeleteId(null)} className="flex-1">İptal</Button>
          <Button variant="danger" onClick={() => deleteId && handleDelete(deleteId)} className="flex-1">Sil</Button>
        </div>
      </Modal>
    </div>
  );
}
