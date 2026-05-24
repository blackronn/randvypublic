'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Clock, BadgeDollarSign } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { useCurrentUser } from '@/components/providers/UserContext';
import { Header } from '@/components/layout/Header';

interface Service {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  currency: string;
  isActive: boolean;
}

interface ServiceFormProps {
  businessId: string;
  existing?: Service;
  onClose: () => void;
  onSaved: () => void;
}

function ServiceForm({ businessId, existing, onClose, onSaved }: ServiceFormProps) {
  const qc = useQueryClient();
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [duration, setDuration] = useState(String(existing?.durationMinutes ?? 30));
  const [price, setPrice] = useState(String(existing?.price ?? ''));
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name,
        description: description || undefined,
        durationMinutes: Number(duration),
        price: Number(price),
      };
      if (existing) {
        await api.put(`/api/businesses/${businessId}/services/${existing.id}`, payload);
      } else {
        await api.post(`/api/businesses/${businessId}/services`, payload);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['business-services-all'] });
      onSaved();
    },
    onError: (err: unknown) => {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Hata');
    },
  });

  const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{existing ? 'Hizmeti Düzenle' : 'Hizmet Ekle'}</h2>
          <button type="button" onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Hizmet adı</label>
            <input value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Saç Kesimi"
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Açıklama</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none resize-none" />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Süre (dakika)</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDuration(String(d))}
                  className={`rounded-lg px-3 py-1 text-xs font-medium border transition ${
                    duration === String(d) ? 'bg-primary text-white border-primary' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {d} dk
                </button>
              ))}
            </div>
            <input
              type="number"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              min={5}
              max={480}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Fiyat (₺)</label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              min={0}
              step={10}
              placeholder="150"
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 rounded-lg border py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              İptal
            </button>
            <button
              type="button"
              disabled={!name || !duration || !price || mutation.isPending}
              onClick={() => mutation.mutate()}
              className="flex-1 rounded-lg py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: '#6C47FF' }}
            >
              {mutation.isPending ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ServicesPage() {
  const { businessId } = useCurrentUser();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Service | undefined>();

  const { data, isLoading } = useQuery({
    queryKey: ['business-services-all', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Service[]>>(
        `/api/businesses/${businessId}/services/manage`,
      );
      return res.data;
    },
    enabled: !!businessId,
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      await api.put(`/api/businesses/${businessId}/services/${id}`, { isActive });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-services-all'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/businesses/${businessId}/services/${id}`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-services-all'] }),
  });

  const services = data ?? [];
  const active = services.filter((s) => s.isActive);
  const inactive = services.filter((s) => !s.isActive);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Header
          title="Hizmetler"
          subtitle={`${active.length} aktif hizmet`}
        />
        <button
          type="button"
          onClick={() => { setEditTarget(undefined); setShowForm(true); }}
          className="flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white"
          style={{ backgroundColor: '#6C47FF' }}
        >
          <Plus size={16} />
          Hizmet Ekle
        </button>
      </div>

      {isLoading ? (
        <p className="text-slate-400">Yükleniyor...</p>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-500 text-xs">
                <tr>
                  <th className="px-4 py-3">Hizmet</th>
                  <th className="px-4 py-3"><Clock size={13} className="inline" /> Süre</th>
                  <th className="px-4 py-3"><BadgeDollarSign size={13} className="inline" /> Fiyat</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.id} className={`border-t ${!s.isActive ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{s.name}</p>
                      {s.description ? <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{s.description}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{s.durationMinutes} dk</td>
                    <td className="px-4 py-3 text-slate-600 font-medium">₺{s.price.toLocaleString('tr-TR')}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleActiveMutation.mutate({ id: s.id, isActive: !s.isActive })}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          s.isActive ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.isActive ? 'Aktif' : 'Pasif'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          type="button"
                          onClick={() => { setEditTarget(s); setShowForm(true); }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`"${s.name}" silinsin mi?`)) {
                              deleteMutation.mutate(s.id);
                            }
                          }}
                          className="rounded-lg p-1.5 text-red-400 hover:bg-red-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {services.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      Henüz hizmet eklenmemiş
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {inactive.length > 0 ? (
            <p className="mt-3 text-xs text-slate-400">{inactive.length} pasif hizmet gizlendi (durumdan aktif edebilirsiniz)</p>
          ) : null}
        </>
      )}

      {showForm && businessId ? (
        <ServiceForm
          businessId={businessId}
          existing={editTarget}
          onClose={() => setShowForm(false)}
          onSaved={() => setShowForm(false)}
        />
      ) : null}
    </div>
  );
}
