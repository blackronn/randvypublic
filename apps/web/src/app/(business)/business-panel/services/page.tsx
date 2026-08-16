'use client';
import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Tag } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { formatPriceRange, formatDuration, cn } from '@/lib/utils';

interface ServiceCategory {
  id: string;
  name: string;
  icon?: string | null;
  sortOrder: number;
}

interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  isActive: boolean;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
}

interface ServiceForm {
  name: string;
  description: string;
  durationMinutes: string;
  price: string;
  maxPrice: string;
  categoryId: string | null;
}

const EMPTY_SVC: ServiceForm = { name: '', description: '', durationMinutes: '60', price: '', maxPrice: '', categoryId: null };

export default function ServicesPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();

  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editing, setEditing] = useState<PanelService | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_SVC);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Category form state
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('');
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catError, setCatError] = useState('');
  const [deleteCatId, setDeleteCatId] = useState<string | null>(null);

  const { data: services, isLoading } = useQuery({
    queryKey: ['business-services-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: PanelService[] }>(`/api/businesses/${business!.id}/services/manage`)
        .then(unwrap),
    enabled: !!business,
  });

  const { data: categories } = useQuery({
    queryKey: ['business-service-categories', business?.id],
    queryFn: () =>
      api
        .get<{ data: ServiceCategory[] }>(`/api/businesses/${business!.id}/service-categories`)
        .then(unwrap),
    enabled: !!business,
  });

  // Group services by category
  const grouped = useMemo(() => {
    const cats = categories ?? [];
    const svcs = services ?? [];
    const map = new Map<string | null, PanelService[]>();
    map.set(null, []);
    cats.forEach((c) => map.set(c.id, []));
    svcs.forEach((s) => {
      const key = s.categoryId ?? null;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    });

    const sections: { title: string; icon?: string; catId: string | null; data: PanelService[] }[] = [];
    cats.forEach((c) => {
      sections.push({ title: c.name, icon: c.icon ?? undefined, catId: c.id, data: map.get(c.id) ?? [] });
    });
    const uncat = map.get(null) ?? [];
    if (uncat.length > 0 || sections.length === 0) {
      sections.push({ title: 'Diğer', icon: undefined, catId: null, data: uncat });
    }
    return sections;
  }, [services, categories]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_SVC);
    setFormError('');
    setServiceModalOpen(true);
  };

  const openEdit = (s: PanelService) => {
    setEditing(s);
    setForm({
      name: s.name,
      description: s.description ?? '',
      durationMinutes: String(s.durationMinutes),
      price: String(s.price),
      maxPrice: s.maxPrice == null ? '' : String(s.maxPrice),
      categoryId: s.categoryId ?? null,
    });
    setFormError('');
    setServiceModalOpen(true);
  };

  const set = <K extends keyof ServiceForm>(key: K, value: ServiceForm[K]) =>
    setForm((p) => ({ ...p, [key]: value }));

  const handleSubmit = async () => {
    if (!business) return;
    if (!form.name.trim()) { setFormError('Hizmet adı zorunludur.'); return; }
    if (!form.durationMinutes || Number(form.durationMinutes) < 5) { setFormError('Süre en az 5 dakika olmalıdır.'); return; }
    if (!form.price || Number(form.price) < 0) { setFormError('Geçerli bir fiyat girin.'); return; }
    if (form.maxPrice && Number(form.maxPrice) < Number(form.price)) {
      setFormError('Maksimum fiyat, başlangıç fiyatından düşük olamaz.');
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        durationMinutes: Number(form.durationMinutes),
        price: Number(form.price),
        maxPrice: form.maxPrice ? Number(form.maxPrice) : null,
        categoryId: form.categoryId,
      };
      if (editing) {
        await api.put(`/api/businesses/${business.id}/services/${editing.id}`, body);
      } else {
        await api.post(`/api/businesses/${business.id}/services`, body);
      }
      await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
      setServiceModalOpen(false);
    } catch (e: any) {
      setFormError(e.response?.data?.message ?? e.response?.data?.error ?? 'İşlem başarısız');
    } finally {
      setSubmitting(false);
    }
  };

  /** Pasifleştirme — hizmet listede kalır, müşteriye görünmez. */
  const handleDeactivate = async (id: string) => {
    if (!business) return;
    try {
      await api.delete(`/api/businesses/${business.id}/services/${id}`);
      await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
      setDeleteId(null);
      setDeleteError('');
    } catch (e: any) {
      setDeleteError(e?.response?.data?.message ?? 'İşlem başarısız.');
    }
  };

  /**
   * Kalıcı silme. Randevu geçmişi veya paket kaydı olan hizmetleri backend
   * korur (409); o durumda kullanıcı pasifleştirmeye yönlendirilir.
   */
  const handleDelete = async (id: string) => {
    if (!business) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/api/businesses/${business.id}/services/${id}/permanent`);
      await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
      setDeleteId(null);
    } catch (e: any) {
      setDeleteError(e?.response?.data?.message ?? 'Hizmet silinemedi.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveCategory = async () => {
    if (!business) return;
    if (!catName.trim()) { setCatError('Kategori adı gerekli.'); return; }
    setCatError('');
    setCatSubmitting(true);
    try {
      await api.post(`/api/businesses/${business.id}/service-categories`, {
        name: catName.trim(),
        icon: catIcon.trim() || undefined,
      });
      await qc.invalidateQueries({ queryKey: ['business-service-categories', business.id] });
      setCategoryModalOpen(false);
      setCatName('');
      setCatIcon('');
    } catch (e: any) {
      setCatError(e.response?.data?.message ?? 'Kategori eklenemedi');
    } finally {
      setCatSubmitting(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!business) return;
    try {
      await api.delete(`/api/businesses/${business.id}/service-categories/${id}`);
      await qc.invalidateQueries({ queryKey: ['business-service-categories', business.id] });
      await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
    } catch {
      // sessiz
    } finally {
      setDeleteCatId(null);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Hizmetler"
        subtitle="Hizmet ekle, düzenle ve kategorilere ayır"
        right={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => { setCatName(''); setCatIcon(''); setCatError(''); setCategoryModalOpen(true); }}>
              <Tag size={14} /> Kategori Ekle
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus size={14} /> Hizmet Ekle
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (
        <div className="space-y-6">
          {grouped.map((section) => (
            <div key={section.catId ?? 'uncat'}>
              <div className="flex items-center justify-between mb-2 px-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
                  {section.icon ? `${section.icon} ` : ''}{section.title}
                </h3>
                {section.catId && (
                  <button
                    onClick={() => setDeleteCatId(section.catId)}
                    className="text-xs text-ink-dim hover:text-danger flex items-center gap-1"
                    title="Kategoriyi sil"
                  >
                    <Trash2 size={12} /> Kategoriyi sil
                  </button>
                )}
              </div>
              {section.data.length === 0 ? (
                <div className="bg-white rounded-xl border border-border-soft p-6 text-center text-sm text-ink-dim">
                  Bu kategoride hizmet yok.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
                  {section.data.map((s) => (
                    <div key={s.id} className="p-4 flex items-center gap-4">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium">{s.name}</p>
                        <p className="text-xs text-ink-dim mt-0.5">
                          {formatDuration(s.durationMinutes)}
                          {!s.isActive && ' · Pasif'}
                        </p>
                      </div>
                      <p className="font-semibold text-primary shrink-0">{formatPriceRange(s.price, s.maxPrice)}</p>
                      <button
                        onClick={() => openEdit(s)}
                        className="p-2 rounded-lg hover:bg-surface-low text-ink-dim"
                        title="Düzenle"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => setDeleteId(s.id)}
                        className="p-2 rounded-lg hover:bg-red-50 text-ink-dim hover:text-danger"
                        title="Sil"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {(services ?? []).length === 0 && (
            <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
              Henüz hizmet yok. "Hizmet Ekle" ile başla.
            </div>
          )}
        </div>
      )}

      {/* Hizmet Modal */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title={editing ? 'Hizmeti Düzenle' : 'Yeni Hizmet'}
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Hizmet Adı"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Saç Kesimi"
          />
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Açıklama (isteğe bağlı)</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none resize-none"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Süre (dakika)"
              type="number"
              min={5}
              max={480}
              value={form.durationMinutes}
              onChange={(e) => set('durationMinutes', e.target.value)}
            />
            <Input
              label="Başlangıç (₺)"
              type="number"
              min={0}
              step="0.01"
              value={form.price}
              onChange={(e) => set('price', e.target.value)}
              placeholder="250"
            />
            <Input
              label="Bitiş (isteğe bağlı)"
              type="number"
              min={0}
              step="0.01"
              value={form.maxPrice}
              onChange={(e) => set('maxPrice', e.target.value)}
              placeholder="400"
            />
          </div>
          {(categories ?? []).length > 0 && (
            <div>
              <label className="block text-sm font-medium text-ink-mid mb-2">Kategori</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => set('categoryId', null)}
                  className={cn(
                    'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                    form.categoryId === null
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                  )}
                >
                  Kategorisiz
                </button>
                {(categories ?? []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set('categoryId', c.id)}
                    className={cn(
                      'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                      form.categoryId === c.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                    )}
                  >
                    {c.icon ? `${c.icon} ` : ''}{c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {formError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{formError}</p>
          )}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setServiceModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSubmit} loading={submitting} className="flex-1">
              {editing ? 'Güncelle' : 'Oluştur'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Kategori Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Yeni Kategori"
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Kategori Adı"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="Saç Hizmetleri"
          />
          <Input
            label="Emoji / İkon (isteğe bağlı)"
            value={catIcon}
            onChange={(e) => setCatIcon(e.target.value)}
            placeholder="✂️"
          />
          {catError && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{catError}</p>}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setCategoryModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSaveCategory} loading={catSubmitting} className="flex-1">Kaydet</Button>
          </div>
        </div>
      </Modal>

      {/* Sil Onay (Hizmet) */}
      <Modal
        open={!!deleteId}
        onClose={() => { setDeleteId(null); setDeleteError(''); }}
        title="Hizmeti Sil"
        size="sm"
      >
        <p className="text-sm text-ink-mid mb-2">
          Hizmeti kalıcı olarak silebilir veya listede tutup müşteriye kapatmak için
          pasifleştirebilirsin.
        </p>
        <p className="text-xs text-ink-dim mb-6">
          Randevu geçmişi veya paket kaydı olan hizmetler silinemez; bu durumda yalnızca
          pasifleştirilebilir.
        </p>
        {deleteError && (
          <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">
            {deleteError}
          </p>
        )}
        <div className="flex gap-3">
          <Button
            variant="ghost"
            onClick={() => { setDeleteId(null); setDeleteError(''); }}
            className="flex-1"
          >
            İptal
          </Button>
          <Button
            variant="outline"
            onClick={() => deleteId && handleDeactivate(deleteId)}
            className="flex-1"
          >
            Pasifleştir
          </Button>
          <Button
            variant="danger"
            loading={deleting}
            onClick={() => deleteId && handleDelete(deleteId)}
            className="flex-1"
          >
            Sil
          </Button>
        </div>
      </Modal>

      {/* Sil Onay (Kategori) */}
      <Modal open={!!deleteCatId} onClose={() => setDeleteCatId(null)} title="Kategoriyi Sil" size="sm">
        <p className="text-sm text-ink-mid mb-6">Kategorideki hizmetler "Diğer" altına taşınır.</p>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={() => setDeleteCatId(null)} className="flex-1">İptal</Button>
          <Button variant="danger" onClick={() => deleteCatId && handleDeleteCategory(deleteCatId)} className="flex-1">Sil</Button>
        </div>
      </Modal>
    </div>
  );
}
