'use client';
import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Tag, LayoutDashboard } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { formatPriceRange, formatDuration, cn } from '@/lib/utils';
import type { BusinessSection, BusinessServiceCategory } from '@/types';

interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  isActive: boolean;
  categoryId?: string | null;
  sectionId?: string | null;
  category?: { id: string; name: string } | null;
}

interface ServiceForm {
  name: string;
  description: string;
  durationMinutes: string;
  price: string;
  maxPrice: string;
  categoryId: string | null;
  sectionId: string | null;
}

interface CategoryGroup {
  key: string;
  title: string;
  icon?: string | null;
  category: BusinessServiceCategory | null;
  data: PanelService[];
}

interface SectionGroup {
  key: string;
  title: string;
  icon?: string | null;
  section: BusinessSection | null;
  groups: CategoryGroup[];
}

const EMPTY_SVC: ServiceForm = {
  name: '', description: '', durationMinutes: '60', price: '', maxPrice: '', categoryId: null, sectionId: null,
};

/** Bugünkü davranış: kategoriler sırayla, kategorisizler en sonda "Diğer" altında. */
function buildCategoryGroups(
  cats: BusinessServiceCategory[],
  svcs: PanelService[],
  keyPrefix: string,
  forceOther: boolean,
): CategoryGroup[] {
  const map = new Map<string | null, PanelService[]>();
  map.set(null, []);
  cats.forEach((c) => map.set(c.id, []));
  svcs.forEach((s) => {
    const key = s.categoryId ?? null;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  });

  const groups: CategoryGroup[] = [];
  cats.forEach((c) => {
    groups.push({
      key: `${keyPrefix}:${c.id}`,
      title: c.name,
      icon: c.icon,
      category: c,
      data: map.get(c.id) ?? [],
    });
  });
  const uncat = map.get(null) ?? [];
  if (uncat.length > 0 || (forceOther && groups.length === 0)) {
    groups.push({ key: `${keyPrefix}:uncat`, title: 'Diğer', icon: undefined, category: null, data: uncat });
  }
  return groups;
}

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
  const [editingCat, setEditingCat] = useState<BusinessServiceCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('');
  const [catSectionId, setCatSectionId] = useState<string | null>(null);
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catError, setCatError] = useState('');
  const [deleteCatId, setDeleteCatId] = useState<string | null>(null);

  // Section form state
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<BusinessSection | null>(null);
  const [secName, setSecName] = useState('');
  const [secIcon, setSecIcon] = useState('');
  const [secSubmitting, setSecSubmitting] = useState(false);
  const [secError, setSecError] = useState('');
  const [deleteSection, setDeleteSection] = useState<BusinessSection | null>(null);
  const [secDeleteError, setSecDeleteError] = useState('');
  const [secDeleting, setSecDeleting] = useState(false);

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
        .get<{ data: BusinessServiceCategory[] }>(`/api/businesses/${business!.id}/service-categories`)
        .then(unwrap),
    enabled: !!business,
  });

  // Panel gizlenmiş bölümleri de görür, aksi halde içindeki hizmetler kaybolurdu.
  const { data: sections } = useQuery({
    queryKey: ['business-sections', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessSection[] }>(`/api/businesses/${business!.id}/sections/manage`)
        .then(unwrap),
    enabled: !!business,
  });

  const hasSections = (sections ?? []).length > 0;

  // Bölüm yokken gruplama bugünkü haliyle iki kat: Kategori -> Hizmet.
  const grouped = useMemo(
    () => buildCategoryGroups(categories ?? [], services ?? [], 'flat', true),
    [services, categories],
  );

  // Bölüm varken üç kat: Bölüm -> Kategori -> Hizmet.
  const sectionGrouped = useMemo<SectionGroup[]>(() => {
    const secs = sections ?? [];
    if (secs.length === 0) return [];
    const cats = categories ?? [];
    const svcs = services ?? [];

    const result: SectionGroup[] = secs.map((section) => ({
      key: section.id,
      title: section.name,
      icon: section.icon,
      section,
      groups: buildCategoryGroups(
        cats.filter((c) => c.sectionId === section.id),
        svcs.filter((s) => s.sectionId === section.id),
        section.id,
        false,
      ),
    }));

    const known = new Set(secs.map((s) => s.id));
    const generalGroups = buildCategoryGroups(
      cats.filter((c) => !c.sectionId || !known.has(c.sectionId)),
      svcs.filter((s) => !s.sectionId || !known.has(s.sectionId)),
      'general',
      false,
    );
    // "Genel" yalnızca içi doluyken çizilir; boş bir başlık listeyi kirletir.
    if (generalGroups.length > 0) {
      result.push({ key: 'general', title: 'Genel', icon: undefined, section: null, groups: generalGroups });
    }
    return result;
  }, [services, categories, sections]);

  const openCreate = (sectionId: string | null = null) => {
    setEditing(null);
    setForm({ ...EMPTY_SVC, sectionId });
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
      sectionId: s.sectionId ?? null,
    });
    setFormError('');
    setServiceModalOpen(true);
  };

  const set = <K extends keyof ServiceForm>(key: K, value: ServiceForm[K]) =>
    setForm((p) => ({ ...p, [key]: value }));

  const selectedCategory = (categories ?? []).find((c) => c.id === form.categoryId) ?? null;
  // Kategori seçiliyken bölüm kategoriden türer; sunucu gövdedeki sectionId'yi yok sayar.
  const sectionLocked = !!form.categoryId;
  const effectiveSectionId = sectionLocked ? selectedCategory?.sectionId ?? null : form.sectionId;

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
        ...(hasSections ? { sectionId: form.sectionId } : {}),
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

  const openCategoryCreate = (sectionId: string | null = null) => {
    setEditingCat(null);
    setCatName('');
    setCatIcon('');
    setCatSectionId(sectionId);
    setCatError('');
    setCategoryModalOpen(true);
  };

  const openCategoryEdit = (c: BusinessServiceCategory) => {
    setEditingCat(c);
    setCatName(c.name);
    setCatIcon(c.icon ?? '');
    setCatSectionId(c.sectionId ?? null);
    setCatError('');
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async () => {
    if (!business) return;
    if (!catName.trim()) { setCatError('Kategori adı gerekli.'); return; }
    setCatError('');
    setCatSubmitting(true);
    try {
      const body = {
        name: catName.trim(),
        // Düzenlemede boş ikon null gönderilir, aksi halde temizlenemez.
        icon: catIcon.trim() || (editingCat ? null : undefined),
        ...(hasSections ? { sectionId: catSectionId } : {}),
      };
      if (editingCat) {
        await api.patch(`/api/businesses/${business.id}/service-categories/${editingCat.id}`, body);
      } else {
        await api.post(`/api/businesses/${business.id}/service-categories`, body);
      }
      await qc.invalidateQueries({ queryKey: ['business-service-categories', business.id] });
      await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
      setCategoryModalOpen(false);
      setEditingCat(null);
      setCatName('');
      setCatIcon('');
      setCatSectionId(null);
    } catch (e: any) {
      setCatError(e.response?.data?.message ?? 'Kategori kaydedilemedi');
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

  const openSectionCreate = () => {
    setEditingSection(null);
    setSecName('');
    setSecIcon('');
    setSecError('');
    setSectionModalOpen(true);
  };

  const openSectionEdit = (s: BusinessSection) => {
    setEditingSection(s);
    setSecName(s.name);
    setSecIcon(s.icon ?? '');
    setSecError('');
    setSectionModalOpen(true);
  };

  const refreshSections = async () => {
    if (!business) return;
    await qc.invalidateQueries({ queryKey: ['business-sections', business.id] });
    await qc.invalidateQueries({ queryKey: ['business-service-categories', business.id] });
    await qc.invalidateQueries({ queryKey: ['business-services-manage', business.id] });
  };

  const handleSaveSection = async () => {
    if (!business) return;
    if (!secName.trim()) { setSecError('Bölüm adı gerekli.'); return; }
    setSecError('');
    setSecSubmitting(true);
    try {
      const body = { name: secName.trim(), icon: secIcon.trim() || null };
      if (editingSection) {
        await api.patch(`/api/businesses/${business.id}/sections/${editingSection.id}`, body);
      } else {
        await api.post(`/api/businesses/${business.id}/sections`, body);
      }
      await refreshSections();
      setSectionModalOpen(false);
      setEditingSection(null);
      setSecName('');
      setSecIcon('');
    } catch (e: any) {
      setSecError(e.response?.data?.message ?? 'Bölüm kaydedilemedi');
    } finally {
      setSecSubmitting(false);
    }
  };

  const handleShowSection = async (s: BusinessSection) => {
    if (!business) return;
    try {
      await api.patch(`/api/businesses/${business.id}/sections/${s.id}`, { isActive: true });
      await refreshSections();
    } catch {
      // sessiz
    }
  };

  /** Yumuşak silme: bölüm gizlenir, içindeki kategori ve hizmetlerin bağı korunur. */
  const handleHideSection = async (id: string) => {
    if (!business) return;
    setSecDeleting(true);
    setSecDeleteError('');
    try {
      await api.delete(`/api/businesses/${business.id}/sections/${id}`);
      await refreshSections();
      setDeleteSection(null);
    } catch (e: any) {
      setSecDeleteError(e?.response?.data?.message ?? 'Bölüm gizlenemedi.');
    } finally {
      setSecDeleting(false);
    }
  };

  /** Kalıcı silme: bölüme ait randevu geçmişi varsa sunucu 409 ile engeller. */
  const handleDeleteSection = async (id: string) => {
    if (!business) return;
    setSecDeleting(true);
    setSecDeleteError('');
    try {
      await api.delete(`/api/businesses/${business.id}/sections/${id}/permanent`);
      await refreshSections();
      setDeleteSection(null);
    } catch (e: any) {
      setSecDeleteError(e?.response?.data?.message ?? 'Bölüm silinemedi.');
    } finally {
      setSecDeleting(false);
    }
  };

  const renderCategoryGroup = (group: CategoryGroup) => (
    <div key={group.key}>
      <div className="flex items-center justify-between mb-2 px-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
          {group.icon ? `${group.icon} ` : ''}{group.title}
        </h3>
        {group.category && (
          <div className="flex items-center gap-3">
            {hasSections && (
              <button
                onClick={() => openCategoryEdit(group.category!)}
                className="text-xs text-ink-dim hover:text-primary flex items-center gap-1"
                title="Kategoriyi düzenle"
              >
                <Pencil size={12} /> Düzenle
              </button>
            )}
            <button
              onClick={() => setDeleteCatId(group.category!.id)}
              className="text-xs text-ink-dim hover:text-danger flex items-center gap-1"
              title="Kategoriyi sil"
            >
              <Trash2 size={12} /> Kategoriyi sil
            </button>
          </div>
        )}
      </div>
      {group.data.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-6 text-center text-sm text-ink-dim">
          Bu kategoride hizmet yok.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {group.data.map((s) => (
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
  );

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Hizmetler"
        subtitle="Hizmet ekle, düzenle ve kategorilere ayır"
        right={
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={openSectionCreate}>
              <LayoutDashboard size={14} /> Bölüm Ekle
            </Button>
            <Button size="sm" variant="outline" onClick={() => openCategoryCreate(null)}>
              <Tag size={14} /> Kategori Ekle
            </Button>
            <Button size="sm" onClick={() => openCreate(null)}>
              <Plus size={14} /> Hizmet Ekle
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : (
        <div className="space-y-6">
          {hasSections
            ? sectionGrouped.map((sec) => (
                <div key={sec.key}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-border-soft">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm font-bold truncate">
                        {sec.icon ? `${sec.icon} ` : ''}{sec.title}
                      </h2>
                      {sec.section?.isActive === false && (
                        <span className="rounded-full bg-surface-low px-2 py-0.5 text-[11px] font-medium text-ink-dim">
                          Gizli
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => openCreate(sec.section?.id ?? null)}
                        className="text-xs text-ink-dim hover:text-primary flex items-center gap-1"
                      >
                        <Plus size={12} /> Hizmet ekle
                      </button>
                      <button
                        onClick={() => openCategoryCreate(sec.section?.id ?? null)}
                        className="text-xs text-ink-dim hover:text-primary flex items-center gap-1"
                      >
                        <Tag size={12} /> Kategori ekle
                      </button>
                      {sec.section && (
                        <>
                          {sec.section.isActive === false && (
                            <button
                              onClick={() => handleShowSection(sec.section!)}
                              className="text-xs text-ink-dim hover:text-primary flex items-center gap-1"
                            >
                              Göster
                            </button>
                          )}
                          <button
                            onClick={() => openSectionEdit(sec.section!)}
                            className="text-xs text-ink-dim hover:text-primary flex items-center gap-1"
                            title="Bölümü düzenle"
                          >
                            <Pencil size={12} /> Düzenle
                          </button>
                          <button
                            onClick={() => { setSecDeleteError(''); setDeleteSection(sec.section!); }}
                            className="text-xs text-ink-dim hover:text-danger flex items-center gap-1"
                            title="Bölümü sil"
                          >
                            <Trash2 size={12} /> Sil
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {sec.groups.length === 0 ? (
                    <div className="bg-white rounded-xl border border-border-soft p-6 text-center text-sm text-ink-dim">
                      Bu bölümde hizmet yok.
                    </div>
                  ) : (
                    <div className="space-y-6">{sec.groups.map(renderCategoryGroup)}</div>
                  )}
                </div>
              ))
            : grouped.map(renderCategoryGroup)}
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
          {hasSections && (
            <div>
              <label className="block text-sm font-medium text-ink-mid mb-2">Bölüm</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sectionLocked}
                  onClick={() => set('sectionId', null)}
                  className={cn(
                    'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                    effectiveSectionId === null
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                    sectionLocked && 'opacity-60 cursor-not-allowed',
                  )}
                >
                  Genel
                </button>
                {(sections ?? []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={sectionLocked}
                    onClick={() => set('sectionId', s.id)}
                    className={cn(
                      'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                      effectiveSectionId === s.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                      sectionLocked && 'opacity-60 cursor-not-allowed',
                    )}
                  >
                    {s.icon ? `${s.icon} ` : ''}{s.name}
                  </button>
                ))}
              </div>
              {sectionLocked && (
                <p className="text-xs text-ink-dim mt-2">
                  Kategori seçili olduğu için bölüm kategoriden gelir.
                </p>
              )}
            </div>
          )}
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
        title={editingCat ? 'Kategoriyi Düzenle' : 'Yeni Kategori'}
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
          {hasSections && (
            <div>
              <label className="block text-sm font-medium text-ink-mid mb-2">Bölüm</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCatSectionId(null)}
                  className={cn(
                    'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                    catSectionId === null
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                  )}
                >
                  Genel
                </button>
                {(sections ?? []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCatSectionId(s.id)}
                    className={cn(
                      'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                      catSectionId === s.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                    )}
                  >
                    {s.icon ? `${s.icon} ` : ''}{s.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-ink-dim mt-2">
                Kategorinin bölümü değişince içindeki hizmetler de o bölüme taşınır.
              </p>
            </div>
          )}
          {catError && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{catError}</p>}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setCategoryModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSaveCategory} loading={catSubmitting} className="flex-1">Kaydet</Button>
          </div>
        </div>
      </Modal>

      {/* Bölüm Modal */}
      <Modal
        open={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? 'Bölümü Düzenle' : 'Yeni Bölüm'}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-mid">
            Bölüm, hizmet ve kategorilerin üstündeki organizasyon katıdır: Kadın Bölümü,
            Erkek Bölümü gibi. Kasa, müşteri defteri ve raporlar tek kalır.
          </p>
          <Input
            label="Bölüm Adı"
            value={secName}
            onChange={(e) => setSecName(e.target.value)}
            placeholder="Erkek Bölümü"
          />
          <Input
            label="Emoji / İkon (isteğe bağlı)"
            value={secIcon}
            onChange={(e) => setSecIcon(e.target.value)}
            placeholder="💈"
          />
          {secError && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{secError}</p>}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setSectionModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSaveSection} loading={secSubmitting} className="flex-1">Kaydet</Button>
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

      {/* Sil Onay (Bölüm) */}
      <Modal
        open={!!deleteSection}
        onClose={() => { setDeleteSection(null); setSecDeleteError(''); }}
        title="Bölümü Sil"
        size="sm"
      >
        <p className="text-sm text-ink-mid mb-2">
          Bölümü gizlersen müşteri listesinde görünmez; içindeki kategori ve hizmetler silinmez,
          Genel başlığı altında yönetmeye devam edersin.
        </p>
        <p className="text-xs text-ink-dim mb-6">
          Bölüme ait randevu geçmişi varsa kalıcı silme yapılamaz; bu durumda yalnızca
          gizlenebilir.
        </p>
        {secDeleteError && (
          <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">
            {secDeleteError}
          </p>
        )}
        <div className="flex gap-3">
          <Button
            variant="ghost"
            onClick={() => { setDeleteSection(null); setSecDeleteError(''); }}
            className="flex-1"
          >
            İptal
          </Button>
          <Button
            variant="outline"
            onClick={() => deleteSection && handleHideSection(deleteSection.id)}
            className="flex-1"
          >
            Gizle
          </Button>
          <Button
            variant="danger"
            loading={secDeleting}
            onClick={() => deleteSection && handleDeleteSection(deleteSection.id)}
            className="flex-1"
          >
            Sil
          </Button>
        </div>
      </Modal>
    </div>
  );
}
