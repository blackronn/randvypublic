'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Umbrella, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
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

interface TimeOffConflictDetails {
  type: 'TIME_OFF_APPOINTMENT_CONFLICT';
  count: number;
  appointments: Array<{
    id: string;
    startTime: string;
    customerName: string;
    staffName: string;
    serviceName: string;
  }>;
}

const today = new Date().toISOString().slice(0, 10);
const EMPTY: TimeOffForm = { startDate: today, endDate: today, staffId: '', reason: '' };

export default function TimeOffPage() {
  const router = useRouter();
  const { data: business, staffId: myStaffId } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();

  // Kendine izin yazmak ile isletme geneline izin yazmak ayri anahtarlar.
  const canManageOwn = can(PERMISSIONS.TIMEOFF_MANAGE_OWN);
  const canManageAll = can(PERMISSIONS.TIMEOFF_MANAGE_ALL);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<TimeOffForm>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [conflict, setConflict] = useState<TimeOffConflictDetails | null>(null);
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
    setConflict(null);
    setModalOpen(true);
  };

  const handleSubmit = async (cancelConflictingAppointments = false) => {
    if (!business) return;
    if (!form.startDate || !form.endDate) {
      setFormError('Başlangıç ve bitiş tarihi zorunludur.');
      return;
    }
    setFormError('');
    setConflict(null);
    setSubmitting(true);
    try {
      await api.post(`/api/businesses/${business.id}/time-off`, {
        startDate: form.startDate,
        endDate: form.endDate,
        // Genis yetki yoksa izin kendi kaydina yazilir; sunucu da bunu zorluyor.
        staffId: canManageAll ? form.staffId || undefined : myStaffId ?? undefined,
        reason: form.reason.trim() || undefined,
        cancelConflictingAppointments,
      });
      await qc.invalidateQueries({ queryKey: ['time-off', business.id] });
      setModalOpen(false);
    } catch (error: unknown) {
      const response = (error as {
        response?: {
          status?: number;
          data?: { message?: string; error?: string; details?: TimeOffConflictDetails };
        };
      }).response;
      if (
        response?.status === 409
        && response.data?.details?.type === 'TIME_OFF_APPOINTMENT_CONFLICT'
      ) {
        setConflict(response.data.details);
      } else {
        setFormError(response?.data?.message ?? response?.data?.error ?? 'İşlem başarısız');
      }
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
          canManageOwn ? (
            <Button size="sm" onClick={openModal}>
              <Plus size={14} /> İzin Ekle
            </Button>
          ) : undefined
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
              {/* Baskasinin ya da isletme geneli iznini kaldirmak genis yetki ister. */}
              {(canManageAll || (canManageOwn && t.staffId === myStaffId)) && (
                <button
                  onClick={() => setDeleteId(t.id)}
                  className="p-2 rounded-lg hover:bg-red-50 text-ink-dim hover:text-danger shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setConflict(null); }}
        title={conflict ? 'Çakışan Randevular' : 'İzin Ekle'}
        size="sm"
      >
        {conflict ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="font-semibold text-amber-900">
                Seçilen tarihlerde {conflict.count} aktif randevu var.
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-800">
                Takvimden inceleyip yeniden planlayabilir veya tümünü işletme iptali olarak iptal edip izni oluşturabilirsiniz.
              </p>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {conflict.appointments.map((appointment) => (
                <div key={appointment.id} className="rounded-lg border border-border-soft p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{appointment.customerName}</p>
                      <p className="truncate text-xs text-ink-dim">
                        {appointment.serviceName} · {appointment.staffName}
                      </p>
                    </div>
                    <span className="shrink-0 text-right text-xs font-medium text-ink-mid">
                      {new Date(appointment.startTime).toLocaleString('tr-TR', {
                        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="grid gap-2 pt-1">
              <Button
                variant="ghost"
                onClick={() => router.push('/business-panel/calendar')}
                fullWidth
              >
                Takvimde İncele
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleSubmit(true)}
                loading={submitting}
                fullWidth
              >
                {conflict.count} Randevuyu İptal Et ve İzni Ekle
              </Button>
              <Button variant="ghost" onClick={() => setConflict(null)} fullWidth>Vazgeç</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <DateField
                label="Başlangıç"
                value={form.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
              <DateField
                label="Bitiş"
                value={form.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            </div>
            {canManageAll ? (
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
            ) : (
              // Dar yetki: izin yalnızca kendi takvimine yazılır, seçim sunulmaz.
              <p className="rounded-lg bg-surface-low px-3 py-2 text-xs text-ink-dim">
                İzin kendi takviminize eklenecek.
              </p>
            )}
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
              <Button onClick={() => void handleSubmit(false)} loading={submitting} className="flex-1">Ekle</Button>
            </div>
          </div>
        )}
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
