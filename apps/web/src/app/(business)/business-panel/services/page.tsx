'use client';
import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Tag, Check, X, GripVertical } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import {
  SectionRail,
  ALL_KEY,
  GENERAL_KEY,
  withAlpha,
  type RailItem,
} from '@/components/business/services/SectionRail';
import {
  SectionPresetPicker,
  type CustomSectionInput,
} from '@/components/business/services/SectionPresetPicker';
import { formatPriceRange, formatDuration, cn } from '@/lib/utils';
import type { BusinessSection, BusinessServiceCategory, SectionPreset } from '@/types';

interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  isPriceHidden?: boolean;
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
  isPriceHidden: boolean;
  categoryId: string | null;
  sectionId: string | null;
}

interface CategoryGroup {
  key: string;
  title: string;
  category: BusinessServiceCategory | null;
  data: PanelService[];
}

interface SectionView {
  key: string;
  title: string;
  /** Bolumu ayirt eden tek gorsel isaret; emoji/ikon cizilmez. */
  color?: string | null;
  section: BusinessSection | null;
  groups: CategoryGroup[];
  total: number;
}

const EMPTY_SVC: ServiceForm = {
  name: '', description: '', durationMinutes: '60', price: '', maxPrice: '', isPriceHidden: false, categoryId: null, sectionId: null,
};

/** Bölüm düzenleme modalındaki hazır renkler. */
const SECTION_COLORS = ['#2F6FB0', '#C0568C', '#E08A2E', '#8E6BC4', '#D2555F', '#2E8B72', '#B8863B', '#4A93A8'];

/**
 * Bir bolum baglamindaki hizmetleri kategorilere ayirir.
 *
 * Kategorinin bolumu ARTIK hizmetin yerini belirlemez (bkz. sunucudaki
 * resolveServiceSection): hizmet hangi bolumdeyse orada gorunur. Bu yuzden
 * kategori listesi, o baglamda gercekten hizmeti olan kategorilerden turer.
 * Bolume varsayilan olarak bagli bos kategoriler de gosterilir, boylece yeni
 * acilan bir kategori ekranda kaybolmaz.
 *
 * Silinmis/bilinmeyen kategoriye bakan hizmet "Diger"e dusurulur — eski kod
 * bu durumda hizmeti hic cizmiyordu.
 *
 * `includeEmpty` false iken bos kategoriler hic cizilmez. "Tumu" gorunumunde
 * gerekir: bir bolume bagli bos kategori, hizmetleri baska bolumdeyse hem
 * kendi bolumunun altinda bos hem de hizmetin bulundugu bolumun altinda dolu
 * gorunur, yani ayni kategori iki kez cizilirdi.
 */
function buildCategoryGroups(
  cats: BusinessServiceCategory[],
  svcs: PanelService[],
  keyPrefix: string,
  ownCategoryIds: Set<string>,
  includeEmpty: boolean,
): CategoryGroup[] {
  const known = new Set(cats.map((c) => c.id));
  const byCategory = new Map<string | null, PanelService[]>();
  svcs.forEach((s) => {
    const key = s.categoryId && known.has(s.categoryId) ? s.categoryId : null;
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key)!.push(s);
  });

  const groups: CategoryGroup[] = [];
  cats.forEach((c) => {
    const data = byCategory.get(c.id) ?? [];
    if (data.length === 0 && (!includeEmpty || !ownCategoryIds.has(c.id))) return;
    groups.push({ key: `${keyPrefix}:${c.id}`, title: c.name, category: c, data });
  });

  const uncategorized = byCategory.get(null) ?? [];
  if (uncategorized.length > 0) {
    groups.push({ key: `${keyPrefix}:uncat`, title: 'Diğer', category: null, data: uncategorized });
  }
  return groups;
}

export default function ServicesPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  // Hizmet, kategori ve bolum ayri anahtarlar: liste herkese acilir, duzenleme degil.
  const canManageServices = can(PERMISSIONS.SERVICES_MANAGE);
  const canManageCategories = can(PERMISSIONS.CATEGORIES_MANAGE);
  const canManageSections = can(PERMISSIONS.SECTIONS_MANAGE);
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
  const [catSectionId, setCatSectionId] = useState<string | null>(null);
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catError, setCatError] = useState('');
  const [deleteCatId, setDeleteCatId] = useState<string | null>(null);

  // Section form state
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<BusinessSection | null>(null);
  const [secName, setSecName] = useState('');
  const [secColor, setSecColor] = useState<string | null>(null);
  const [secSubmitting, setSecSubmitting] = useState(false);
  const [secError, setSecError] = useState('');
  const [deleteSection, setDeleteSection] = useState<BusinessSection | null>(null);
  const [secDeleteError, setSecDeleteError] = useState('');
  const [secDeleting, setSecDeleting] = useState(false);

  // Hazir bolum katalogu
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetSaving, setPresetSaving] = useState(false);
  const [presetError, setPresetError] = useState('');

  // Serit / tasima durumu
  const [rawKey, setRawKey] = useState<string>(ALL_KEY);
  const [dragIds, setDragIds] = useState<string[]>([]);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveError, setMoveError] = useState('');
  /** Tasima sonucu geri bildirimi — mobildeki basari bildirimi ile ayni rol. */
  const [moveNotice, setMoveNotice] = useState('');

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

  // Statik katalog: kimlik doğrulama yok, işletmeden bağımsız, uzun süre taze.
  const { data: sectionPresets } = useQuery({
    queryKey: ['section-presets'],
    queryFn: () => api.get<{ data: SectionPreset[] }>('/api/section-presets').then(unwrap),
    staleTime: 60 * 60 * 1000,
  });

  const sectionList = useMemo(() => sections ?? [], [sections]);
  const categoryList = useMemo(() => categories ?? [], [categories]);
  const serviceList = useMemo(() => services ?? [], [services]);
  const hasSections = sectionList.length > 0;

  const knownSectionIds = useMemo(
    () => new Set(sectionList.map((s) => s.id)),
    [sectionList],
  );

  /**
   * Bir hizmetin YERI: yalnizca service.sectionId. Kategorinin bolumune
   * bakilmaz. Bilinmeyen bir bolume bakan hizmet "Genel"e dusurulur ki
   * hicbir hizmet ekrandan kaybolmasin.
   */
  const sectionKeyOf = useMemo(
    () => (s: PanelService) =>
      s.sectionId && knownSectionIds.has(s.sectionId) ? s.sectionId : GENERAL_KEY,
    [knownSectionIds],
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    serviceList.forEach((s) => {
      const key = sectionKeyOf(s);
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [serviceList, sectionKeyOf]);

  // Silinen/gizlenen bir bölüm seçiliyken ekran boşta kalmasın.
  const activeKey = useMemo(() => {
    if (rawKey === ALL_KEY || rawKey === GENERAL_KEY) return rawKey;
    return knownSectionIds.has(rawKey) ? rawKey : ALL_KEY;
  }, [rawKey, knownSectionIds]);

  const activeSection = useMemo(
    () => sectionList.find((s) => s.id === activeKey) ?? null,
    [sectionList, activeKey],
  );

  /** Yeni hizmet/kategori hangi bölüme düşecek: seritte açık olan bağlam. */
  const contextSectionId = activeSection?.id ?? null;

  const railItems = useMemo<RailItem[]>(() => {
    const items: RailItem[] = [
      {
        key: ALL_KEY,
        label: 'Tümü',
        count: serviceList.length,
        section: null,
        droppable: false,
      },
    ];
    sectionList.forEach((s) => {
      items.push({
        key: s.id,
        label: s.name,
        color: s.color,
        count: counts.get(s.id) ?? 0,
        section: s,
        droppable: true,
        hidden: s.isActive === false,
      });
    });
    items.push({
      key: GENERAL_KEY,
      label: 'Genel',
      count: counts.get(GENERAL_KEY) ?? 0,
      section: null,
      droppable: true,
    });
    return items;
  }, [sectionList, serviceList, counts]);

  /**
   * Bos kategoriler yalnizca bolumun KENDI gorunumunde cizilir. "Tumu"
   * gorunumunde tum bolumler alt alta oldugu icin bos kart, hizmetlerinin
   * bulundugu bolumdeki dolu kartla birlikte ayni kategoriyi iki kez gosterir.
   * Bolum yokken tek gorunum vardir, cakisma olmaz: bos kategori orada kalir.
   */
  const showEmptyCategories = !hasSections || activeKey !== ALL_KEY;

  const sectionViews = useMemo<SectionView[]>(() => {
    const build = (
      key: string,
      title: string,
      section: BusinessSection | null,
      ownCategoryIds: Set<string>,
    ): SectionView => {
      const own = serviceList.filter((s) => sectionKeyOf(s) === key);
      return {
        key,
        title,
        color: section?.color,
        section,
        groups: buildCategoryGroups(categoryList, own, key, ownCategoryIds, showEmptyCategories),
        total: own.length,
      };
    };

    const views = sectionList.map((section) =>
      build(
        section.id,
        section.name,
        section,
        new Set(categoryList.filter((c) => c.sectionId === section.id).map((c) => c.id)),
      ),
    );

    views.push(
      build(
        GENERAL_KEY,
        'Genel',
        null,
        new Set(
          categoryList
            .filter((c) => !c.sectionId || !knownSectionIds.has(c.sectionId))
            .map((c) => c.id),
        ),
      ),
    );
    return views;
  }, [sectionList, categoryList, serviceList, sectionKeyOf, knownSectionIds, showEmptyCategories]);

  const activeView = useMemo(
    () => sectionViews.find((v) => v.key === activeKey) ?? null,
    [sectionViews, activeKey],
  );

  // ─── Hizmeti bölüme taşıma (sürükleme + çoklu seçim aynı ucu kullanır) ───

  /** Serit anahtarinin insan tarafindan okunur adi — geri bildirim metni icin. */
  const sectionLabelOf = (key: string) =>
    key === GENERAL_KEY ? 'Genel' : sectionList.find((s) => s.id === key)?.name ?? 'bölüm';

  /**
   * PATCH services/move. Iyimser guncelleme: satirlar aninda yeni bolumune
   * gecer, istek hata donerse liste SUNUCUDAN tazelenir.
   *
   * Bilerek geri alma (snapshot yazma) yapilmaz: ust uste iki tasimada her
   * cagri kendi anlik goruntusunu tutar, birincinin hatasi ikincinin
   * degisikligini icermeyen goruntuyu geri yazip ekrani sunucudan sessizce
   * ayirirdi.
   *
   * Secim iyimser olarak temizlenir; hata yolunda geri yazilir, boylece 12
   * hizmet secen kullanici hepsini bastan isaretlemez.
   */
  const moveServices = async (ids: string[], sectionId: string | null): Promise<boolean> => {
    if (!business || ids.length === 0) return false;
    const queryKey = ['business-services-manage', business.id];
    const previous = qc.getQueryData<PanelService[]>(queryKey);

    // Zaten hedefteyse istek atma — secim de bozulmaz, aksi halde "tikladim,
    // bir sey olmadi, secimim de gitti" olurdu.
    const current = new Map((previous ?? []).map((s) => [s.id, s.sectionId ?? null]));
    if (ids.every((id) => current.get(id) === sectionId)) {
      setMoveError('');
      setMoveNotice(
        ids.length === 1
          ? 'Hizmet zaten bu bölümde.'
          : 'Seçilen hizmetler zaten bu bölümde.',
      );
      return false;
    }

    const idSet = new Set(ids);
    qc.setQueryData<PanelService[]>(queryKey, (old) =>
      (old ?? []).map((s) => (idSet.has(s.id) ? { ...s, sectionId } : s)),
    );
    const prevSelectedIds = selectedIds;
    const prevSelectMode = selectMode;
    setMoveError('');
    setMoveNotice('');
    setSelectedIds([]);
    setSelectMode(false);

    try {
      const res = await api.patch<{ data: PanelService[] }>(
        `/api/businesses/${business.id}/services/move`,
        { serviceIds: ids, sectionId },
      );
      qc.setQueryData(queryKey, unwrap(res));
      await qc.invalidateQueries({ queryKey: ['business-sections', business.id] });
      return true;
    } catch (e: any) {
      await qc.invalidateQueries({ queryKey });
      setSelectedIds(prevSelectedIds);
      setSelectMode(prevSelectMode);
      setMoveError(e?.response?.data?.message ?? 'Hizmet taşınamadı.');
      return false;
    }
  };

  const handleDropOnSection = (key: string) => {
    const ids = dragIds;
    setDragIds([]);
    setDropKey(null);
    if (ids.length === 0) return;
    const label = sectionLabelOf(key);
    const count = ids.length;
    void moveServices(ids, key === GENERAL_KEY ? null : key).then((ok) => {
      if (!ok) return;
      setMoveNotice(
        count === 1
          ? `${label} bölümüne taşındı.`
          : `${count} hizmet ${label} bölümüne taşındı.`,
      );
    });
  };

  const handleRailSelect = (key: string) => {
    // Secim modunda cipe dokunmak "seçilenleri buraya taşı" demektir.
    if (selectMode && selectedIds.length > 0 && key !== ALL_KEY) {
      const label = sectionLabelOf(key);
      const count = selectedIds.length;
      void moveServices(selectedIds, key === GENERAL_KEY ? null : key).then((ok) => {
        if (!ok) return;
        // Mobil ile ayni davranis: moddan cik, hedef bolume gec, sonucu soyle.
        setMoveNotice(`${count} hizmet ${label} bölümüne taşındı.`);
        setRawKey(key);
      });
      return;
    }
    setRawKey(key);
  };

  const toggleSelected = (id: string) =>
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const visibleServiceIds = useMemo(() => {
    const views = activeKey === ALL_KEY ? sectionViews : activeView ? [activeView] : [];
    return views.flatMap((v) => v.groups.flatMap((g) => g.data.map((s) => s.id)));
  }, [activeKey, sectionViews, activeView]);

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
  };

  // ─── Hizmet formu ───

  const openCreate = (sectionId: string | null = contextSectionId) => {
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
      price: s.isPriceHidden ? '' : String(s.price),
      maxPrice: s.maxPrice == null ? '' : String(s.maxPrice),
      isPriceHidden: s.isPriceHidden ?? false,
      categoryId: s.categoryId ?? null,
      sectionId: s.sectionId && knownSectionIds.has(s.sectionId) ? s.sectionId : null,
    });
    setFormError('');
    setServiceModalOpen(true);
  };

  const set = <K extends keyof ServiceForm>(key: K, value: ServiceForm[K]) =>
    setForm((p) => ({ ...p, [key]: value }));

  /** Formdaki bölüm ETİKETİ — dokunulabilir bir seçici değil. */
  const formSection = useMemo(
    () => sectionList.find((s) => s.id === form.sectionId) ?? null,
    [sectionList, form.sectionId],
  );

  const handleSubmit = async () => {
    if (!business) return;
    if (!form.name.trim()) { setFormError('Hizmet adı zorunludur.'); return; }
    if (!form.durationMinutes || Number(form.durationMinutes) < 5) { setFormError('Süre en az 5 dakika olmalıdır.'); return; }
    if (!form.isPriceHidden) {
      if (!form.price || Number(form.price) < 0) { setFormError('Geçerli bir fiyat girin.'); return; }
      if (form.maxPrice && Number(form.maxPrice) < Number(form.price)) {
        setFormError('Maksimum fiyat, başlangıç fiyatından düşük olamaz.');
        return;
      }
    }

    setFormError('');
    setSubmitting(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        durationMinutes: Number(form.durationMinutes),
        price: form.isPriceHidden ? undefined : Number(form.price),
        maxPrice: form.isPriceHidden ? null : form.maxPrice ? Number(form.maxPrice) : null,
        isPriceHidden: form.isPriceHidden,
        categoryId: form.categoryId,
        // Bolum formda secilmez ama etiket ne diyorsa o gonderilir: sunucu
        // acikca gelen sectionId'ye oncelik verir, kategori bunu ezmez.
        sectionId: form.sectionId,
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

  // ─── Kategori ───

  const openCategoryCreate = (sectionId: string | null = contextSectionId) => {
    setEditingCat(null);
    setCatName('');
    setCatSectionId(sectionId);
    setCatError('');
    setCategoryModalOpen(true);
  };

  const openCategoryEdit = (c: BusinessServiceCategory) => {
    setEditingCat(c);
    setCatName(c.name);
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

  // ─── Bölüm ───

  const openSectionEdit = (s: BusinessSection) => {
    setEditingSection(s);
    setSecName(s.name);
    setSecColor(s.color ?? null);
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
    if (!business || !editingSection) return;
    if (!secName.trim()) { setSecError('Bölüm adı gerekli.'); return; }
    setSecError('');
    setSecSubmitting(true);
    try {
      await api.patch(`/api/businesses/${business.id}/sections/${editingSection.id}`, {
        name: secName.trim(),
        color: secColor,
      });
      await refreshSections();
      setSectionModalOpen(false);
      setEditingSection(null);
      setSecName('');
      setSecColor(null);
    } catch (e: any) {
      setSecError(e.response?.data?.message ?? 'Bölüm kaydedilemedi');
    } finally {
      setSecSubmitting(false);
    }
  };

  /**
   * Katalogdan toplu ekleme + isteğe bağlı tek özel bölüm.
   *
   * Iki AYRI istek gider; ikincisi (benzersizlik / bolum limiti 409) hata
   * dondugunde birincisi coktan basarmis olabilir. Bu yuzden tazeleme
   * `finally` icinde: kismi basarida da serit gercek durumu gosterir, hata
   * metni de "bir kismi eklendi"yi soyler.
   */
  const handleCreateSections = async (names: string[], custom: CustomSectionInput | null) => {
    if (!business) return;
    setPresetSaving(true);
    setPresetError('');
    let presetsCreated = false;
    try {
      if (names.length > 0) {
        await api.post(`/api/businesses/${business.id}/sections/from-presets`, { names });
        presetsCreated = true;
      }
      if (custom) {
        await api.post(`/api/businesses/${business.id}/sections`, {
          name: custom.name,
          color: custom.color || null,
        });
      }
      setPresetOpen(false);
    } catch (e: any) {
      const reason = e?.response?.data?.message ?? 'Bölüm eklenemedi.';
      setPresetError(
        presetsCreated
          ? `Hazır bölümler eklendi, "${custom?.name ?? 'özel bölüm'}" eklenemedi: ${reason}`
          : reason,
      );
    } finally {
      await refreshSections();
      setPresetSaving(false);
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

  // ─── Render yardımcıları ───

  const renderService = (s: PanelService) => {
    const checked = selectedIds.includes(s.id);
    return (
      <div
        key={s.id}
        draggable
        onDragStart={(e) => {
          // Secili satir suruklenirse tum secim birlikte tasinir.
          const ids = checked && selectedIds.length > 0 ? selectedIds : [s.id];
          setDragIds(ids);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', ids.join(','));
        }}
        onDragEnd={() => { setDragIds([]); setDropKey(null); }}
        onClick={selectMode ? () => toggleSelected(s.id) : undefined}
        className={cn(
          'flex items-center gap-3 p-4 transition-colors',
          selectMode && 'cursor-pointer select-none',
          checked && 'bg-primary/5',
          dragIds.includes(s.id) && 'opacity-40',
        )}
      >
        {selectMode ? (
          <span
            className={cn(
              'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
              checked ? 'border-primary bg-primary text-white' : 'border-border-soft bg-white',
            )}
          >
            {checked && <Check size={12} />}
          </span>
        ) : (
          // Suruklenebilirlik isareti yalnizca tutamakta: satirin tamami
          // "tut ve tasi" gorunumunde olunca duzenle/sil butonlari da oyle sanilir.
          <GripVertical size={14} className="shrink-0 cursor-grab text-ink-dim/60 active:cursor-grabbing" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{s.name}</p>
          <p className="mt-0.5 text-xs text-ink-dim">
            {formatDuration(s.durationMinutes)}
            {!s.isActive && ' · Pasif'}
          </p>
        </div>
        {s.isPriceHidden ? (
          <p className="shrink-0 text-xs text-ink-dim">Fiyat gizli</p>
        ) : (
          <p className="shrink-0 font-semibold text-primary">{formatPriceRange(s.price, s.maxPrice)}</p>
        )}
        {!selectMode && canManageServices && (
          // draggable={false}: Firefox'ta butona basip birkac piksel kaydirmak
          // satir suruklemesini baslatiyor, kullanici duzenlemek isterken
          // hizmeti baska bolume tasiyordu.
          <>
            <button
              draggable={false}
              onClick={() => openEdit(s)}
              className="rounded-lg p-2 text-ink-dim hover:bg-surface-low"
              title="Düzenle"
            >
              <Pencil size={14} />
            </button>
            <button
              draggable={false}
              onClick={() => setDeleteId(s.id)}
              className="rounded-lg p-2 text-ink-dim hover:bg-red-50 hover:text-danger"
              title="Sil"
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
    );
  };

  const renderCategoryGroup = (group: CategoryGroup) => (
    <div key={group.key}>
      <div className="mb-2 flex items-center justify-between px-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
          {group.title}
          {group.data.length > 0 && <span className="ml-1.5 font-normal">({group.data.length})</span>}
        </h3>
        {group.category && canManageCategories && (
          <div className="flex items-center gap-3">
            <button
              onClick={() => openCategoryEdit(group.category!)}
              className="flex items-center gap-1 text-xs text-ink-dim hover:text-primary"
              title="Kategoriyi düzenle"
            >
              <Pencil size={12} /> Düzenle
            </button>
            <button
              onClick={() => setDeleteCatId(group.category!.id)}
              className="flex items-center gap-1 text-xs text-ink-dim hover:text-danger"
              title="Kategoriyi sil"
            >
              <Trash2 size={12} /> Kategoriyi sil
            </button>
          </div>
        )}
      </div>
      {group.data.length === 0 ? (
        <div className="rounded-xl border border-border-soft bg-white p-6 text-center text-sm text-ink-dim">
          Bu kategoride hizmet yok.
        </div>
      ) : (
        <div className="divide-y divide-border-soft rounded-xl border border-border-soft bg-white">
          {group.data.map(renderService)}
        </div>
      )}
    </div>
  );

  /** Bölüm başlığındaki eylemler; "Genel"in düzenleme/silme hakkı yoktur. */
  const renderSectionActions = (view: SectionView) => (
    <div className="flex flex-wrap items-center gap-3">
      {canManageServices && (
        <button
          onClick={() => openCreate(view.section?.id ?? null)}
          className="flex items-center gap-1 text-xs text-ink-dim hover:text-primary"
        >
          <Plus size={12} /> Hizmet ekle
        </button>
      )}
      {canManageCategories && (
        <button
          onClick={() => openCategoryCreate(view.section?.id ?? null)}
          className="flex items-center gap-1 text-xs text-ink-dim hover:text-primary"
        >
          <Tag size={12} /> Kategori ekle
        </button>
      )}
      {view.section && canManageSections && (
        <>
          {view.section.isActive === false && (
            <button
              onClick={() => handleShowSection(view.section!)}
              className="flex items-center gap-1 text-xs text-ink-dim hover:text-primary"
            >
              Göster
            </button>
          )}
          <button
            onClick={() => openSectionEdit(view.section!)}
            className="flex items-center gap-1 text-xs text-ink-dim hover:text-primary"
            title="Bölümü düzenle"
          >
            <Pencil size={12} /> Düzenle
          </button>
          <button
            onClick={() => { setSecDeleteError(''); setDeleteSection(view.section!); }}
            className="flex items-center gap-1 text-xs text-ink-dim hover:text-danger"
            title="Bölümü sil"
          >
            <Trash2 size={12} /> Sil
          </button>
        </>
      )}
    </div>
  );

  const renderViewBody = (view: SectionView) =>
    view.groups.length === 0 ? (
      <div className="rounded-xl border border-dashed border-border-soft bg-white p-6 text-center text-sm text-ink-dim">
        Bu bölümde hizmet yok. Hizmet ekle ya da başka bir bölümden buraya sürükle.
      </div>
    ) : (
      <div className="space-y-6">{view.groups.map(renderCategoryGroup)}</div>
    );

  const existingSectionNames = useMemo(() => sectionList.map((s) => s.name), [sectionList]);

  // Hiçbir şey yokken tek bir davet gösterilir; boş kategori kutuları eklenmez.
  const isEmpty = serviceList.length === 0 && categoryList.length === 0;

  const emptyCard = (
    <div className="rounded-xl border border-border-soft bg-white p-12 text-center text-ink-dim">
      Henüz hizmet yok. &quot;Hizmet Ekle&quot; ile başla.
    </div>
  );

  return (
    <div className="max-w-6xl p-6 sm:p-8">
      <PanelHeader
        title="Hizmetler"
        subtitle="Bölüm seç, içinde çalış; hizmetleri sürükleyerek taşı"
        right={
          canManageServices || canManageCategories ? (
            <div className="flex gap-2">
              {canManageCategories && (
                <Button size="sm" variant="outline" onClick={() => openCategoryCreate()}>
                  <Tag size={14} /> Kategori Ekle
                </Button>
              )}
              {canManageServices && (
                <Button size="sm" onClick={() => openCreate()}>
                  <Plus size={14} /> Hizmet Ekle
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {moveError && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">
          <span>{moveError}</span>
          <button onClick={() => setMoveError('')} className="shrink-0 text-danger/70 hover:text-danger">
            <X size={14} />
          </button>
        </div>
      )}

      {moveNotice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <span>{moveNotice}</span>
          <button
            onClick={() => setMoveNotice('')}
            className="shrink-0 text-emerald-600/70 hover:text-emerald-700"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : !hasSections ? (
        // Hiç bölüm yokken serit yerine tek bir davet: iki tıklık kurulum.
        <div className="space-y-6">
          {canManageSections && (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border-soft bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">Bölüm ekle</p>
              <p className="mt-1 text-xs text-ink-dim">
                Erkek Bölümü, Kadın Bölümü gibi alanlar oluştur; hizmetleri sürükleyerek dağıt.
              </p>
            </div>
            <Button size="sm" onClick={() => { setPresetError(''); setPresetOpen(true); }}>
              <Plus size={14} /> Bölüm ekle
            </Button>
          </div>
          )}
          {isEmpty ? emptyCard : sectionViews[0] ? renderViewBody(sectionViews[0]) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="lg:sticky lg:top-6 lg:w-60 lg:shrink-0">
            <SectionRail
              items={railItems}
              activeKey={activeKey}
              dropKey={dropKey}
              dragging={dragIds.length > 0}
              moveMode={selectMode && selectedIds.length > 0}
              onSelect={handleRailSelect}
              onAdd={
                canManageSections
                  ? () => { setPresetError(''); setPresetOpen(true); }
                  : undefined
              }
              onHoverTarget={setDropKey}
              onDropServices={handleDropOnSection}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {selectMode ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-medium">{selectedIds.length} hizmet seçildi</span>
                  <button
                    onClick={() => setSelectedIds(visibleServiceIds)}
                    className="text-xs text-ink-dim hover:text-primary"
                  >
                    Tümünü seç
                  </button>
                  <button onClick={exitSelectMode} className="text-xs text-ink-dim hover:text-primary">
                    Vazgeç
                  </button>
                </div>
              ) : canManageServices ? (
                <button
                  onClick={() => setSelectMode(true)}
                  disabled={visibleServiceIds.length === 0}
                  className="flex items-center gap-1.5 rounded-lg border border-border-soft bg-white px-3 h-8 text-xs font-medium text-ink-mid hover:border-primary/40 disabled:opacity-50"
                >
                  <Check size={12} /> Seç
                </button>
              ) : (
                <span />
              )}
              {activeView && renderSectionActions(activeView)}
            </div>

            {isEmpty ? (
              emptyCard
            ) : activeKey === ALL_KEY ? (
              <div className="space-y-6">
                {sectionViews
                  // "Genel" yalnızca içi doluyken çizilir; boş başlık listeyi kirletir.
                  .filter((v) => v.key !== GENERAL_KEY || v.total > 0)
                  .map((view) => (
                    <div key={view.key}>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-soft pb-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {view.color && (
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: view.color }}
                            />
                          )}
                          <h2 className="truncate text-sm font-bold">{view.title}</h2>
                          <span className="text-xs text-ink-dim">{view.total}</span>
                          {view.section?.isActive === false && (
                            <span className="rounded-full bg-surface-low px-2 py-0.5 text-[11px] font-medium text-ink-dim">
                              Gizli
                            </span>
                          )}
                        </div>
                        {renderSectionActions(view)}
                      </div>
                      {renderViewBody(view)}
                    </div>
                  ))}
              </div>
            ) : activeView ? (
              // Bölümün içindeyiz: başlık tekrar edilmez, kategoriler doğrudan listelenir.
              renderViewBody(activeView)
            ) : null}
          </div>
        </div>
      )}

      {/* Hazır Bölüm Katalogu */}
      <SectionPresetPicker
        open={presetOpen}
        presets={sectionPresets ?? []}
        existingNames={existingSectionNames}
        saving={presetSaving}
        error={presetError}
        onClose={() => setPresetOpen(false)}
        onSave={handleCreateSections}
      />

      {/* Hizmet Modal */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title={editing ? 'Hizmeti Düzenle' : 'Yeni Hizmet'}
        size="sm"
      >
        <div className="space-y-4">
          {hasSections && (
            // Bölüm bir SEÇİCİ değil, sabit etiket: hizmet zaten bir bölümün içinde.
            <div>
              <div
                className="flex items-center gap-2 rounded-lg border border-border-soft px-3 py-2"
                style={
                  formSection?.color
                    ? { backgroundColor: withAlpha(formSection.color, 0.1), borderColor: formSection.color }
                    : undefined
                }
              >
                <span className="text-xs font-medium uppercase tracking-wider text-ink-dim">Bölüm</span>
                <span className="text-sm font-semibold">{formSection?.name ?? 'Genel'}</span>
              </div>
              <p className="mt-1.5 text-xs text-ink-dim">
                Bölümü değiştirmek için hizmeti listeden bölüm şeridine sürükle ya da
                &quot;Seç&quot; modunu kullan.
              </p>
            </div>
          )}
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
              disabled={form.isPriceHidden}
            />
            <Input
              label="Bitiş (isteğe bağlı)"
              type="number"
              min={0}
              step="0.01"
              value={form.maxPrice}
              onChange={(e) => set('maxPrice', e.target.value)}
              placeholder="400"
              disabled={form.isPriceHidden}
            />
          </div>
          <label className="flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.isPriceHidden}
              onChange={(e) => set('isPriceHidden', e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="text-sm text-ink-mid">
              Fiyat belirtmek istemiyorum
              <span className="block text-xs text-ink-dim">
                Müşteri bu hizmette fiyat görmez; randevu özetinde toplam yerine
                &quot;Fiyat işletmede belirlenecek&quot; yazar.
              </span>
            </span>
          </label>
          {categoryList.length > 0 && (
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
                {categoryList.map((c) => (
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
                    {c.name}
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
          {hasSections && (
            <div>
              <label className="block text-sm font-medium text-ink-mid mb-2">Varsayılan bölüm</label>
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
                {sectionList.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCatSectionId(s.id)}
                    className={cn(
                      'flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium border transition-colors',
                      catSectionId === s.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
                    )}
                  >
                    {/* Bolumu ayirt eden isaret rengidir; emoji cizilmez. */}
                    {s.color && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: s.color }}
                        aria-hidden
                      />
                    )}
                    {s.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-ink-dim mt-2">
                Bu yalnızca bir varsayılandır: kategori boş bir bölümde de görünsün diye kullanılır.
                Hizmetin bölümünü kendi bölümü belirler; kategoriyi değiştirmek mevcut hizmetleri taşımaz.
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

      {/* Bölüm Düzenle Modal */}
      <Modal
        open={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title="Bölümü Düzenle"
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Bölüm Adı"
            value={secName}
            onChange={(e) => setSecName(e.target.value)}
            placeholder="Erkek Bölümü"
          />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink-mid">Renk</label>
            <div className="flex flex-wrap gap-2">
              {SECTION_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setSecColor(color)}
                  aria-label={`Renk ${color}`}
                  className={cn(
                    'h-7 w-7 rounded-full border-2 transition-transform',
                    secColor === color ? 'scale-110 border-ink' : 'border-transparent',
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
              <button
                type="button"
                onClick={() => setSecColor(null)}
                className={cn(
                  'h-7 rounded-full border px-2 text-[11px] text-ink-dim',
                  secColor === null ? 'border-ink' : 'border-border-soft',
                )}
              >
                Yok
              </button>
            </div>
          </div>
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
        <p className="text-sm text-ink-mid mb-6">
          Kategorideki hizmetler &quot;Diğer&quot; altına taşınır; bölümleri değişmez.
        </p>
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
