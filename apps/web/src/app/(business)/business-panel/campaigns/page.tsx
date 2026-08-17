'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { cn } from '@/lib/utils';

type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';
type Campaign = {
  id: string;
  name: string;
  description?: string | null;
  discountType: DiscountType;
  discountValue: number;
  appliesToAllServices: boolean;
  serviceIds: string[];
  startAt: string;
  endAt: string;
  isActive: boolean;
};
type Service = { id: string; name: string; isActive: boolean };
type Form = {
  name: string;
  description: string;
  discountType: DiscountType;
  discountValue: string;
  appliesToAllServices: boolean;
  serviceIds: string[];
  startDate: string;
  endDate: string;
};

const dateValue = (date = new Date()) => date.toISOString().slice(0, 10);
const newForm = (): Form => {
  const end = new Date();
  end.setDate(end.getDate() + 7);
  return {
    name: '', description: '', discountType: 'PERCENTAGE', discountValue: '',
    appliesToAllServices: true, serviceIds: [], startDate: dateValue(), endDate: dateValue(end),
  };
};

export default function CampaignsPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<Form>(newForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { data: campaigns, isLoading } = useQuery({
    queryKey: ['business-campaigns', business?.id],
    queryFn: () => api.get<{ data: Campaign[] }>(`/api/businesses/${business!.id}/campaigns`).then(unwrap),
    enabled: !!business,
  });
  const { data: services } = useQuery({
    queryKey: ['business-services-manage', business?.id],
    queryFn: () => api.get<{ data: Service[] }>(`/api/businesses/${business!.id}/services/manage`).then(unwrap),
    enabled: !!business,
  });
  const activeServices = useMemo(() => (services ?? []).filter((item) => item.isActive), [services]);

  const openCreate = () => { setEditing(null); setForm(newForm()); setError(''); setOpen(true); };
  const openEdit = (item: Campaign) => {
    setEditing(item);
    setForm({
      name: item.name,
      description: item.description ?? '',
      discountType: item.discountType,
      discountValue: String(item.discountValue),
      appliesToAllServices: item.appliesToAllServices,
      serviceIds: item.serviceIds ?? [],
      startDate: item.startAt.slice(0, 10),
      endDate: item.endAt.slice(0, 10),
    });
    setError('');
    setOpen(true);
  };
  const update = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const toggleService = (id: string) => update('serviceIds', form.serviceIds.includes(id) ? form.serviceIds.filter((item) => item !== id) : [...form.serviceIds, id]);

  const save = async () => {
    if (!business) return;
    const value = Number(form.discountValue.replace(',', '.'));
    if (!form.name.trim() || !(value > 0) || (form.discountType === 'PERCENTAGE' && value > 100)) {
      setError('Kampanya adı ve geçerli bir indirim değeri girin.'); return;
    }
    if (!form.appliesToAllServices && form.serviceIds.length === 0) {
      setError('En az bir hizmet seçin.'); return;
    }
    setSaving(true); setError('');
    try {
      const payload = {
        name: form.name.trim(), description: form.description.trim() || undefined,
        discountType: form.discountType, discountValue: value,
        appliesToAllServices: form.appliesToAllServices,
        serviceIds: form.appliesToAllServices ? [] : form.serviceIds,
        startAt: new Date(`${form.startDate}T00:00:00+03:00`).toISOString(),
        endAt: new Date(`${form.endDate}T23:59:59+03:00`).toISOString(),
      };
      if (editing) await api.put(`/api/businesses/${business.id}/campaigns/${editing.id}`, payload);
      else await api.post(`/api/businesses/${business.id}/campaigns`, payload);
      await qc.invalidateQueries({ queryKey: ['business-campaigns', business.id] });
      setOpen(false);
    } catch (e: any) {
      setError(e.response?.data?.message ?? 'Kampanya kaydedilemedi.');
    } finally { setSaving(false); }
  };

  const deactivate = async (id: string) => {
    if (!business) return;
    await api.delete(`/api/businesses/${business.id}/campaigns/${id}`);
    await qc.invalidateQueries({ queryKey: ['business-campaigns', business.id] });
  };

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader title="Kampanyalar" subtitle="Hizmetlerin için süreli indirimler oluştur" right={<Button size="sm" onClick={openCreate}><Plus size={14} /> Kampanya Ekle</Button>} />
      {isLoading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        : (campaigns ?? []).length === 0 ? (
          <div className="rounded-xl border border-border-soft bg-white p-12 text-center"><Tag size={34} className="mx-auto mb-3 text-ink-dim" /><p className="text-sm text-ink-dim">Henüz kampanya oluşturulmadı.</p></div>
        ) : <div className="grid gap-3 sm:grid-cols-2">{campaigns!.map((item) => {
          const now = Date.now();
          const live = item.isActive && Date.parse(item.startAt) <= now && Date.parse(item.endAt) >= now;
          return <button key={item.id} onClick={() => openEdit(item)} className="rounded-xl border border-border-soft bg-white p-5 text-left hover:border-primary transition-colors">
            <div className="flex items-center justify-between gap-3"><span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600">{item.discountType === 'PERCENTAGE' ? `%${item.discountValue}` : `${item.discountValue} TL`} İNDİRİM</span><span className={cn('text-xs font-semibold', live ? 'text-emerald-600' : 'text-ink-dim')}>{live ? 'Yayında' : item.isActive ? 'Planlandı / Bitti' : 'Kapalı'}</span></div>
            <h2 className="mt-3 font-semibold text-ink">{item.name}</h2>
            <p className="mt-1 text-xs text-ink-dim">{item.appliesToAllServices ? 'Tüm hizmetler' : `${item.serviceIds.length} hizmet`} · {new Date(item.startAt).toLocaleDateString('tr-TR')}–{new Date(item.endAt).toLocaleDateString('tr-TR')}</p>
            {item.isActive && <span role="button" onClick={(event) => { event.stopPropagation(); void deactivate(item.id); }} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-danger"><Trash2 size={13} /> Kampanyayı kapat</span>}
          </button>;
        })}</div>}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Kampanyayı Düzenle' : 'Yeni Kampanya'} size="md">
        <div className="space-y-4">
          <Input label="Kampanya adı" value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="Yaz indirimi" />
          <Input label="Açıklama (isteğe bağlı)" value={form.description} onChange={(e) => update('description', e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <div><label className="mb-1.5 block text-sm font-medium text-ink-mid">İndirim türü</label><select className="h-11 w-full rounded-lg border border-border-soft bg-white px-3 text-sm" value={form.discountType} onChange={(e) => update('discountType', e.target.value as DiscountType)}><option value="PERCENTAGE">Yüzde (%)</option><option value="FIXED_AMOUNT">Sabit tutar (TL)</option></select></div>
            <Input label="İndirim değeri" type="number" min="0" value={form.discountValue} onChange={(e) => update('discountValue', e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-ink"><input type="checkbox" checked={form.appliesToAllServices} onChange={(e) => update('appliesToAllServices', e.target.checked)} /> Tüm hizmetlerde geçerli</label>
          {!form.appliesToAllServices && <div className="max-h-44 overflow-y-auto rounded-lg border border-border-soft divide-y divide-border-soft">{activeServices.map((service) => <label key={service.id} className="flex items-center gap-2 p-3 text-sm"><input type="checkbox" checked={form.serviceIds.includes(service.id)} onChange={() => toggleService(service.id)} /> {service.name}</label>)}</div>}
          <div className="grid grid-cols-2 gap-3"><DateField label="Başlangıç" value={form.startDate} onChange={(e) => update('startDate', e.target.value)} /><DateField label="Bitiş" value={form.endDate} onChange={(e) => update('endDate', e.target.value)} /></div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="flex gap-3 pt-1"><Button variant="ghost" onClick={() => setOpen(false)} className="flex-1">İptal</Button><Button onClick={() => void save()} loading={saving} className="flex-1">Kaydet</Button></div>
        </div>
      </Modal>
    </div>
  );
}
