'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Clock, Wifi, WifiOff } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { useCurrentUser } from '@/components/providers/UserContext';
import { Header } from '@/components/layout/Header';

const COLORS = ['#6C47FF','#10b981','#f59e0b','#ef4444','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f97316','#84cc16'];
const DAY_LABELS = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
const DAY_ORDER = [1,2,3,4,5,6,0];

interface WorkHour { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean; }
interface Service { id: string; name: string; durationMinutes: number; price: number; }
interface StaffMember {
  id: string; firstName: string; lastName: string;
  bio: string | null; avatarUrl: string | null; color: string | null;
  isActive: boolean; isAvailable: boolean;
  workHours: WorkHour[];
  services: Service[];
}

// ─── Staff Hours Editor ────────────────────────────────────────────────────────
function StaffHoursEditor({ businessId, staffId, initialHours, onClose }: {
  businessId: string; staffId: string; initialHours: WorkHour[]; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [hours, setHours] = useState<WorkHour[]>(() =>
    DAY_ORDER.map((day) => {
      const ex = initialHours.find((h) => h.dayOfWeek === day);
      return ex ?? { dayOfWeek: day, openTime: '09:00', closeTime: '19:00', isClosed: day === 0 };
    }),
  );
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: async () => {
      await api.put(`/api/businesses/${businessId}/staff/${staffId}/hours`, { hours });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['business-staff-all'] });
      setSaved(true);
      setTimeout(() => { setSaved(false); onClose(); }, 1200);
    },
  });

  const update = (idx: number, field: keyof WorkHour, value: string | boolean) => {
    setHours((prev) => prev.map((h, i) => i === idx ? { ...h, [field]: value } : h));
  };

  return (
    <div className="mt-3 rounded-xl border bg-slate-50 p-4">
      <p className="text-xs font-semibold text-slate-600 mb-3">Çalışma Saatleri</p>
      <div className="space-y-2">
        {hours.map((h, i) => (
          <div key={h.dayOfWeek} className="flex items-center gap-3 text-sm">
            <span className="w-20 text-xs text-slate-600 shrink-0">{DAY_LABELS[DAY_ORDER.indexOf(h.dayOfWeek)]}</span>
            <button type="button"
              onClick={() => update(i, 'isClosed', !h.isClosed)}
              className={`w-8 h-4 rounded-full transition-colors shrink-0 ${h.isClosed ? 'bg-slate-300' : 'bg-primary'}`}>
              <div className={`w-3 h-3 rounded-full bg-white shadow m-0.5 transition-transform ${h.isClosed ? '' : 'translate-x-4'}`} />
            </button>
            {!h.isClosed ? (
              <div className="flex items-center gap-1">
                <input type="time" value={h.openTime} onChange={(e) => update(i, 'openTime', e.target.value)}
                  className="rounded border px-1.5 py-0.5 text-xs focus:outline-none focus:border-primary" />
                <span className="text-slate-300">–</span>
                <input type="time" value={h.closeTime} onChange={(e) => update(i, 'closeTime', e.target.value)}
                  className="rounded border px-1.5 py-0.5 text-xs focus:outline-none focus:border-primary" />
              </div>
            ) : (
              <span className="text-xs text-slate-400">Kapalı</span>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={onClose}
          className="flex-1 rounded-lg border py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
          İptal
        </button>
        <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}
          className="flex-1 rounded-lg py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: '#6C47FF' }}>
          {saved ? '✓ Kaydedildi' : mutation.isPending ? 'Kaydediliyor...' : 'Kaydet'}
        </button>
      </div>
    </div>
  );
}

// ─── Staff Form Modal ──────────────────────────────────────────────────────────
function StaffForm({ businessId, services, existing, onClose, onSaved }: {
  businessId: string; services: Service[]; existing?: StaffMember; onClose: () => void; onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [firstName, setFirstName] = useState(existing?.firstName ?? '');
  const [lastName, setLastName] = useState(existing?.lastName ?? '');
  const [bio, setBio] = useState(existing?.bio ?? '');
  const [color, setColor] = useState(existing?.color ?? COLORS[0]);
  const [selectedServices, setSelectedServices] = useState<string[]>(existing?.services.map((s) => s.id) ?? []);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = { firstName, lastName, bio: bio || undefined, color, serviceIds: selectedServices };
      if (existing) {
        await api.put(`/api/businesses/${businessId}/staff/${existing.id}`, payload);
      } else {
        await api.post(`/api/businesses/${businessId}/staff`, payload);
      }
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['business-staff-all'] }); onSaved(); },
    onError: (err: unknown) => {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Hata');
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{existing ? 'Personeli Düzenle' : 'Personel Ekle'}</h2>
          <button type="button" onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Ad</label>
              <input value={firstName} onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Soyad</label>
              <input value={lastName} onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Bio</label>
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={2}
              className="w-full rounded-lg border px-3 py-2 text-sm focus:border-primary focus:outline-none resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Takvim rengi</label>
            <div className="flex gap-2 flex-wrap">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition ${color === c ? 'border-slate-700 scale-110' : 'border-transparent'}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Hizmetler</label>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {services.map((s) => (
                <label key={s.id} className="flex items-center gap-2 cursor-pointer rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input type="checkbox" className="accent-primary"
                    checked={selectedServices.includes(s.id)}
                    onChange={() => setSelectedServices((prev) =>
                      prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id])} />
                  <span className="text-sm">{s.name}</span>
                  <span className="ml-auto text-xs text-slate-400">{s.durationMinutes} dk</span>
                </label>
              ))}
              {services.length === 0 && <p className="text-sm text-slate-400">Önce hizmet ekleyin</p>}
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 rounded-lg border py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">İptal</button>
            <button type="button" disabled={!firstName || !lastName || mutation.isPending} onClick={() => mutation.mutate()}
              className="flex-1 rounded-lg py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: '#6C47FF' }}>
              {mutation.isPending ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Staff Card ────────────────────────────────────────────────────────────────
function StaffCard({ s, businessId, services, colorMap }: {
  s: StaffMember; businessId: string; services: Service[]; colorMap: Record<string, string>;
}) {
  const qc = useQueryClient();
  const [showHours, setShowHours] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const color = colorMap[s.id] ?? COLORS[0];

  const availMutation = useMutation({
    mutationFn: async () => { await api.patch(`/api/businesses/${businessId}/staff/${s.id}/availability`); },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-staff-all'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => { await api.delete(`/api/businesses/${businessId}/staff/${s.id}`); },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-staff-all'] }),
  });

  return (
    <>
      <div className={`rounded-xl border bg-white p-4 ${!s.isActive ? 'opacity-50' : ''}`}>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0"
              style={{ backgroundColor: color }}>
              {s.firstName[0]}{s.lastName[0]}
            </div>
            <div>
              <p className="font-semibold text-slate-800">{s.firstName} {s.lastName}</p>
              <div className="flex items-center gap-2 mt-0.5">
                <button type="button" onClick={() => availMutation.mutate()}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                    s.isAvailable ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}>
                  {s.isAvailable ? <Wifi size={9} /> : <WifiOff size={9} />}
                  {s.isAvailable ? 'Müsait' : 'Kapalı'}
                </button>
                <span className="text-[10px] text-slate-400">{s.isActive ? 'Aktif' : 'Pasif'}</span>
              </div>
            </div>
          </div>
          <div className="flex gap-1">
            <button type="button" onClick={() => setShowHours((v) => !v)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title="Çalışma saatleri">
              <Clock size={15} />
            </button>
            <button type="button" onClick={() => setShowEdit(true)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
              <Pencil size={15} />
            </button>
            <button type="button"
              onClick={() => { if (confirm(`${s.firstName} kaldırılsın mı?`)) deleteMutation.mutate(); }}
              className="rounded-lg p-1.5 text-red-400 hover:bg-red-50">
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {s.bio ? <p className="mt-2 text-xs text-slate-500 line-clamp-2">{s.bio}</p> : null}

        <div className="mt-2 flex flex-wrap gap-1">
          {s.services.slice(0, 4).map((svc) => (
            <span key={svc.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{svc.name}</span>
          ))}
          {s.services.length > 4 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-400">+{s.services.length - 4}</span>
          )}
        </div>

        {showHours && (
          <StaffHoursEditor
            businessId={businessId}
            staffId={s.id}
            initialHours={s.workHours}
            onClose={() => setShowHours(false)}
          />
        )}
      </div>

      {showEdit && (
        <StaffForm
          businessId={businessId}
          services={services}
          existing={s}
          onClose={() => setShowEdit(false)}
          onSaved={() => setShowEdit(false)}
        />
      )}
    </>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────
export default function StaffPage() {
  const { businessId, user } = useCurrentUser();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);

  const { data: staffData, isLoading } = useQuery({
    queryKey: ['business-staff-all', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<StaffMember[]>>(
        `/api/businesses/${businessId}/staff/manage`,
      );
      return res.data;
    },
    enabled: !!businessId,
  });

  const { data: servicesData } = useQuery({
    queryKey: ['business-services-all', businessId],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{ id: string; name: string; durationMinutes: number; price: number }[]>>(
        `/api/businesses/${businessId}/services/manage`,
      );
      return res.data;
    },
    enabled: !!businessId,
  });

  // Add owner as staff mutation
  const addSelfMutation = useMutation({
    mutationFn: async () => {
      await api.post(`/api/businesses/${businessId}/staff`, {
        firstName: user?.firstName ?? 'İşletme',
        lastName: 'Sahibi',
        color: '#6C47FF',
        serviceIds: servicesData?.slice(0, 1).map((s) => s.id) ?? [],
      });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['business-staff-all'] }),
  });

  const staff = staffData ?? [];
  const services = servicesData ?? [];

  const colorMap: Record<string, string> = {};
  staff.forEach((s, i) => { colorMap[s.id] = s.color ?? COLORS[i % COLORS.length]; });

  const isOwner = user?.role === 'BUSINESS_OWNER';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Header title="Personel" subtitle={`${staff.filter((s) => s.isActive).length} aktif çalışan`} />
        {isOwner && (
          <div className="flex gap-2">
            <button type="button" onClick={() => addSelfMutation.mutate()}
              disabled={addSelfMutation.isPending}
              className="rounded-lg border px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              + Kendimi ekle
            </button>
            <button type="button" onClick={() => setShowForm(true)}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: '#6C47FF' }}>
              <Plus size={16} /> Personel Ekle
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <p className="text-slate-400">Yükleniyor...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {staff.map((s) => (
            <StaffCard key={s.id} s={s} businessId={businessId!} services={services} colorMap={colorMap} />
          ))}
          {staff.length === 0 && (
            <p className="text-slate-400 col-span-full text-center py-8">Henüz personel eklenmemiş</p>
          )}
        </div>
      )}

      {showForm && businessId && (
        <StaffForm
          businessId={businessId}
          services={services}
          onClose={() => setShowForm(false)}
          onSaved={() => setShowForm(false)}
        />
      )}
    </div>
  );
}
