import { useRef, useState, useMemo, useCallback, type ReactNode } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import {
  StyleSheet,
  Text,
  View,
  SectionList,
  Switch,
  RefreshControl,
  Alert,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { Feather } from '@expo/vector-icons';
import {
  BottomSheetTextInput,
  // Sheet içinde RN'in TouchableOpacity'si ilk dokunuşu yutuyor.
  TouchableOpacity as SheetTouchableOpacity,
} from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Badge, Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { DraggableList } from '@/components/panel/DraggableList';
import {
  DraggableServiceRow,
  SectionDragGhost,
  useSectionDragState,
  type DragPayload,
  type SectionDragState,
} from '@/components/panel/SectionDrag';
import {
  ALL_SECTION_KEY,
  GENERAL_SECTION_KEY,
  SectionStrip,
  type SectionChip,
} from '@/components/panel/SectionStrip';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type {
  BusinessSection,
  PanelService,
  SectionPreset,
  ServiceCategory,
  ServicePresetGroup,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

/** Sıralama modundaki satır yüksekliği (satır arası boşluk dâhil). */
const REORDER_ROW_HEIGHT = 72;

/** Bölüm rengi seçenekleri — tamamı tema tokenlarından. */
const SECTION_COLORS = [
  colors.primary,
  colors.tertiaryContainer,
  colors.secondary,
  colors.warning,
  colors.error,
  colors.star,
];

/** Bölüm başlığı satırının özeti. Yalnızca sentetik başlık girişlerinde dolu. */
interface SectionHeaderInfo {
  key: string;
  name: string;
  color: string | null;
  isActive: boolean;
  /** "Genel" başlığında null — ekleme kısayolları bölümsüz akışı açar. */
  sectionId: string | null;
  categoryCount: number;
  serviceCount: number;
}

interface ServiceListSection {
  /**
   * SectionList bölüm anahtarı. Sıralama taslağı da bunu kullanır: aynı
   * kategori birden fazla bölümde görünebildiği için catId tek başına
   * benzersiz değil.
   */
  key: string;
  title: string;
  catId: string | null;
  /** Grubun bağlı olduğu bölüm; null = "Genel". */
  sectionId: string | null;
  data: PanelService[];
  /** Doluysa bu giriş sentetik bir bölüm başlığıdır; data'sı her zaman boştur. */
  header?: SectionHeaderInfo;
}

function BusinessServicesScreen() {
  const queryClient = useQueryClient();
  const { businessId } = useOwnedBusiness();
  // Liste `services.view` ile aciliyor. Duzenleme yuzeyleri uc ayri
  // anahtara bagli: hizmet, bolum ve kategori.
  const perm = useMyPermissions();
  const canManageServices = perm.has(PERM.SERVICES_MANAGE);
  const canManageSections = perm.has(PERM.SECTIONS_MANAGE);
  const canManageCategories = perm.has(PERM.CATEGORIES_MANAGE);
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const catSheetRef = useRef<GorhomBottomSheet>(null);
  const presetSheetRef = useRef<GorhomBottomSheet>(null);
  const sectionSheetRef = useRef<GorhomBottomSheet>(null);
  const sectionPresetSheetRef = useRef<GorhomBottomSheet>(null);
  const reorderScrollRef = useRef(null);
  const rootRef = useRef<View>(null);
  const [editing, setEditing] = useState<PanelService | null>(null);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('30');
  const [price, setPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [priceHidden, setPriceHidden] = useState(false);
  const [description, setDescription] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Category form
  const [catName, setCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Hazır hizmetler
  const [presetSearch, setPresetSearch] = useState('');
  const [openPresetGroup, setOpenPresetGroup] = useState<string | null>(null);
  /**
   * Hazır hizmetten gelen kategori. Kaydete basılana kadar kategori
   * oluşturulmaz — kullanıcı formu kapatırsa boş kategori kalmasın.
   */
  const [pendingCategory, setPendingCategory] = useState<{ name: string } | null>(null);

  // Sıralama modu
  const [reordering, setReordering] = useState(false);
  const [orderDraft, setOrderDraft] = useState<Record<string, PanelService[]>>({});
  const [savingOrder, setSavingOrder] = useState(false);

  // Bölüm şeridi — seçili chip ekranın BAĞLAMIDIR: hizmet eklerken bölüm
  // seçilmez, kullanıcı zaten o bölümün içindedir.
  const [activeSectionKey, setActiveSectionKey] = useState<string>(ALL_SECTION_KEY);
  /** Hizmet/kategori formunun bölümü; form içinde değiştirilemez, etikettir. */
  const [formSectionId, setFormSectionId] = useState<string | null>(null);
  const [catSectionId, setCatSectionId] = useState<string | null>(null);

  // Çoklu seçim (toplu taşıma)
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);

  // Bölüm yönetimi — liste ve form aynı sheet içinde yaşar.
  const [sectionFormOpen, setSectionFormOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<BusinessSection | null>(null);
  const [sectionName, setSectionName] = useState('');
  const [sectionColor, setSectionColor] = useState<string>(SECTION_COLORS[0]);
  const [savingSection, setSavingSection] = useState(false);

  // Hazır bölüm kataloğu
  const [pickedPresets, setPickedPresets] = useState<string[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customColor, setCustomColor] = useState<string>(SECTION_COLORS[0]);
  const [savingPresets, setSavingPresets] = useState(false);

  const drag = useSectionDragState();

  const servicesKey = useMemo(() => ['business-services-manage', businessId], [businessId]);

  const { data: services, isLoading, refetch, isRefetching } = useApiQuery<PanelService[]>(
    servicesKey,
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const { data: categories, refetch: refetchCats } = useApiQuery<ServiceCategory[]>(
    ['business-service-categories', businessId],
    `/api/businesses/${businessId}/service-categories`,
    { enabled: !!businessId },
  );

  // Panel gizlenmiş bölümleri de görür (public GET yalnızca aktifleri döner),
  // aksi halde gizlenen bölüm tekrar açılamazdı.
  const { data: businessSections, refetch: refetchSections } = useApiQuery<BusinessSection[]>(
    ['business-sections', businessId],
    `/api/businesses/${businessId}/sections/manage`,
    { enabled: !!businessId },
  );

  const { data: presetGroups } = useApiQuery<ServicePresetGroup[]>(
    ['service-presets'],
    '/api/service-presets',
    { staleTime: 60 * 60 * 1000 },
  );

  // Statik katalog — oturum boyunca bir kez çekilir.
  const { data: sectionPresets } = useApiQuery<SectionPreset[]>(
    ['section-presets'],
    '/api/section-presets',
    { staleTime: 24 * 60 * 60 * 1000 },
  );

  const allSections = useMemo(() => businessSections ?? [], [businessSections]);
  const hasSections = allSections.length > 0;

  const knownSectionIds = useMemo(
    () => new Set(allSections.map((s) => s.id)),
    [allSections],
  );

  /**
   * Bayat bölüm kimliğini eler.
   *
   * Silinmiş bir bölümün kimliği form state'inde kalabiliyordu: etiket doğru
   * şekilde "Genel" gösterirken kaydetme o ölü kimliği gönderiyor ve sunucu
   * "Bölüm bu işletmeye ait değil" ile 404 dönüyordu. Gövdeye giden her bölüm
   * kimliği buradan geçer.
   */
  const normalizeSectionId = useCallback(
    (id?: string | null) => (id && knownSectionIds.has(id) ? id : null),
    [knownSectionIds],
  );

  /**
   * Şerit chipleri. Sayılar hizmetin KENDİ bölümünden gelir — kategorinin
   * bölümüne bakılmaz (sunucudaki kural bu yönde tersine döndü).
   */
  const sectionChips = useMemo<SectionChip[]>(() => {
    if (!hasSections) return [];
    const counts = new Map<string, number>();
    let generalCount = 0;
    (services ?? []).forEach((s) => {
      const id = normalizeSectionId(s.sectionId);
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      else generalCount += 1;
    });

    return [
      {
        key: ALL_SECTION_KEY,
        label: 'Tümü',
        count: (services ?? []).length,
        droppable: false,
      },
      ...allSections.map((s) => ({
        key: s.id,
        label: s.name,
        color: s.color ?? null,
        count: counts.get(s.id) ?? 0,
        droppable: true,
        hidden: !s.isActive,
      })),
      // "Genel" sayısı sıfır olsa da durur: bölümden çıkarmanın tek hedefi bu.
      {
        key: GENERAL_SECTION_KEY,
        label: 'Genel',
        count: generalCount,
        droppable: true,
      },
    ];
  }, [allSections, hasSections, services, normalizeSectionId]);

  // Bölüm silinirse seçili chip kaybolur; sessizce "Tümü"ye dön.
  const activeKey = useMemo(
    () => (sectionChips.some((c) => c.key === activeSectionKey) ? activeSectionKey : ALL_SECTION_KEY),
    [sectionChips, activeSectionKey],
  );
  /** Ekranın içinde bulunduğu bölüm. "Tümü" ve "Genel" için null. */
  const contextSectionId =
    activeKey === ALL_SECTION_KEY || activeKey === GENERAL_SECTION_KEY ? null : activeKey;
  const inSectionView = activeKey !== ALL_SECTION_KEY;

  const findSectionName = useCallback(
    (id: string | null) => (id ? allSections.find((s) => s.id === id)?.name ?? null : null),
    [allSections],
  );
  const findSection = useCallback(
    (id: string | null) => (id ? allSections.find((s) => s.id === id) ?? null : null),
    [allSections],
  );

  /** sectionId verilirse yeni hizmet o bölümün altında oluşur. */
  const openCreate = (sectionId: string | null = contextSectionId) => {
    setEditing(null);
    setName('');
    setDuration('30');
    setPrice('');
    setMaxPrice('');
    setPriceHidden(false);
    setDescription('');
    setSelectedCategoryId(null);
    setPendingCategory(null);
    setFormSectionId(sectionId);
    sheetRef.current?.expand();
  };

  const openCategoryCreate = (sectionId: string | null = contextSectionId) => {
    setCatName('');
    setCatSectionId(sectionId);
    catSheetRef.current?.expand();
  };

  /**
   * Hazır hizmet seçimi: form ad ve süreyle doldurulur, kategori eşleştirilir.
   * İşletmede aynı adlı kategori yoksa kategori kaydetme anında oluşturulur.
   *
   * Hizmet ŞERİTTE SEÇİLİ OLAN BÖLÜME düşer — eskiden bölüm null'a zorlanıyordu
   * ve "bölümün içine hazır hizmetlerden bir şey atayamıyorum" şikâyeti buradan
   * çıkıyordu.
   */
  const openFromPreset = (group: ServicePresetGroup, preset: { name: string; durationMinutes: number }) => {
    const existingCat = (categories ?? []).find(
      (c) => c.name.toLocaleLowerCase('tr') === group.name.toLocaleLowerCase('tr'),
    );

    setEditing(null);
    setName(preset.name);
    setDuration(String(preset.durationMinutes));
    setPrice('');
    setMaxPrice('');
    setPriceHidden(false);
    setDescription('');
    setSelectedCategoryId(existingCat?.id ?? null);
    setPendingCategory(existingCat ? null : { name: group.name });
    setFormSectionId(contextSectionId);

    presetSheetRef.current?.close();
    sheetRef.current?.expand();
  };

  const openEdit = (service: PanelService) => {
    setEditing(service);
    setPendingCategory(null);
    setName(service.name);
    setDuration(String(service.durationMinutes));
    setPrice(service.isPriceHidden ? '' : String(service.price));
    setMaxPrice(service.maxPrice == null ? '' : String(service.maxPrice));
    setPriceHidden(service.isPriceHidden ?? false);
    setDescription(service.description ?? '');
    setSelectedCategoryId(service.categoryId ?? null);
    // Silinmiş bölümün kimliği taşınmaz: etiket "Genel" gösterirken gövdenin
    // ölü bir kimlik göndermesi kaydetmede 404 üretiyordu.
    setFormSectionId(normalizeSectionId(service.sectionId));
    sheetRef.current?.expand();
  };

  const handleSave = async () => {
    if (!businessId) {
      Toast.show({ type: 'error', text1: 'İşletme bilgisi yüklenemedi' });
      return;
    }
    if (!name.trim()) {
      Toast.show({ type: 'error', text1: 'Hizmet adı gerekli' });
      return;
    }
    const priceNum = priceHidden ? 0 : parseFloat(price.replace(',', '.'));
    if (!priceHidden && (isNaN(priceNum) || priceNum < 0)) {
      Toast.show({ type: 'error', text1: 'Geçerli bir fiyat girin' });
      return;
    }
    const maxPriceNum = !priceHidden && maxPrice.trim() ? parseFloat(maxPrice.replace(',', '.')) : null;
    if (maxPriceNum != null && (isNaN(maxPriceNum) || maxPriceNum < priceNum)) {
      Toast.show({ type: 'error', text1: 'Bitiş fiyatı başlangıç fiyatından düşük olamaz' });
      return;
    }
    const durationNum = parseInt(duration, 10);
    if (isNaN(durationNum) || durationNum < 5 || durationNum > 480) {
      Toast.show({ type: 'error', text1: 'Süre 5-480 dakika arasında olmalı' });
      return;
    }
    setSaving(true);
    // State'te bayat (silinmiş) bir bölüm kimliği kalmış olabilir; etiket zaten
    // "Genel" gösteriyor, gövde de öyle gitmeli. Hem kategori hem hizmet
    // isteği bu tek normalize edilmiş değeri kullanır.
    const sectionId = normalizeSectionId(formSectionId);
    try {
      // Hazır hizmet seçilip kategori işletmede yoksa burada oluşturulur.
      let categoryId = selectedCategoryId;
      if (!categoryId && pendingCategory) {
        const created = await api.post<{ data: ServiceCategory }>(
          `/api/businesses/${businessId}/service-categories`,
          {
            name: pendingCategory.name,
            ...(sectionId ? { sectionId } : {}),
          },
        );
        categoryId = created.data?.data?.id ?? null;
        await refetchCats();
      }

      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || undefined,
        durationMinutes: durationNum,
        price: priceHidden ? undefined : priceNum,
        maxPrice: maxPriceNum,
        isPriceHidden: priceHidden,
        // Bölüm HER ZAMAN açıkça gönderilir (null dâhil): sunucu boş bırakılırsa
        // kategorinin bölümünü varsayılan sayıyor, o da etiketin gösterdiği
        // bölümden başka bir yere düşürebilirdi.
        sectionId,
      };
      // categoryId sadece seçildiyse gönder (null gönderme)
      if (categoryId) body.categoryId = categoryId;

      if (editing) {
        await api.put(`/api/businesses/${businessId}/services/${editing.id}`, body);
        Toast.show({ type: 'success', text1: 'Hizmet güncellendi' });
      } else {
        await api.post(`/api/businesses/${businessId}/services`, body);
        Toast.show({ type: 'success', text1: 'Hizmet eklendi' });
      }
      sheetRef.current?.close();
      void queryClient.invalidateQueries();
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ??
        e?.response?.data?.error ??
        e?.message ??
        'Kayıt başarısız';
      console.error('[services] save error:', e?.response?.status, e?.response?.data);
      Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: msg });
    } finally {
      setSaving(false);
    }
  };

  /**
   * Hizmetleri bir bölüme taşır — sürükle-bırak ve çoklu seçim aynı ucu kullanır.
   *
   * İyimser güncelleme: satır hedefe anında geçer, istek hata dönerse liste
   * eski hâline alınır ve sebep gösterilir.
   */
  const moveServices = useCallback(
    async (serviceIds: string[], sectionId: string | null) => {
      if (!businessId || serviceIds.length === 0) return false;
      const previous = queryClient.getQueryData<PanelService[]>(servicesKey);
      const targeted = new Set(serviceIds);
      queryClient.setQueryData<PanelService[]>(servicesKey, (old) =>
        (old ?? []).map((s) => (targeted.has(s.id) ? { ...s, sectionId } : s)),
      );
      setMoving(true);
      try {
        const res = await api.patch<{ data: PanelService[] }>(
          `/api/businesses/${businessId}/services/move`,
          { serviceIds, sectionId },
        );
        const fresh = res.data?.data;
        if (Array.isArray(fresh)) queryClient.setQueryData(servicesKey, fresh);
        else void queryClient.invalidateQueries({ queryKey: servicesKey });
        // Bölüm sayaçları başlıklarda görünüyor.
        void queryClient.invalidateQueries({ queryKey: ['business-sections', businessId] });
        return true;
      } catch (e: any) {
        queryClient.setQueryData(servicesKey, previous);
        const msg = e?.response?.data?.message ?? e?.message ?? 'Hizmet taşınamadı';
        Toast.show({ type: 'error', text1: 'Hizmet taşınamadı', text2: msg });
        return false;
      } finally {
        setMoving(false);
      }
    },
    [businessId, queryClient, servicesKey],
  );

  /** Şerit chip anahtarını bölüm kimliğine çevirir. */
  const zoneToSectionId = (zoneKey: string) =>
    zoneKey === GENERAL_SECTION_KEY ? null : zoneKey;

  const handleDropOnSection = useCallback(
    (serviceId: string, zoneKey: string) => {
      const target = zoneToSectionId(zoneKey);
      const service = (services ?? []).find((s) => s.id === serviceId);
      // Aynı bölüme bırakmak istek atmaya değmez.
      if (service && (service.sectionId ?? null) === target) return;
      const label = target ? findSectionName(target) ?? 'bölüm' : 'Genel';
      void moveServices([serviceId], target).then((ok) => {
        if (ok) Toast.show({ type: 'success', text1: `${label} bölümüne taşındı` });
      });
    },
    [services, moveServices, findSectionName],
  );

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
  };

  /**
   * Şeritteki chip'e dokunma. Çoklu seçimde hedef bölüm, aksi hâlde filtre.
   */
  const handleChipPress = (key: string) => {
    if (selectMode && selectedIds.length > 0 && key !== ALL_SECTION_KEY) {
      const target = zoneToSectionId(key);
      const label = target ? findSectionName(target) ?? 'bölüm' : 'Genel';
      const count = selectedIds.length;
      void moveServices(selectedIds, target).then((ok) => {
        if (!ok) return;
        Toast.show({ type: 'success', text1: `${count} hizmet ${label} bölümüne taşındı` });
        exitSelectMode();
        setActiveSectionKey(key);
      });
      return;
    }
    setActiveSectionKey(key);
  };

  const toggleActive = async (service: PanelService, isActive: boolean) => {
    if (!businessId) return;
    try {
      await api.put(`/api/businesses/${businessId}/services/${service.id}`, { isActive });
      void queryClient.invalidateQueries();
    } catch {
      Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    }
  };

  const handleDeactivate = (service: PanelService) => {
    Alert.alert('Hizmeti pasifleştir', `${service.name} pasif yapılsın mı?`, [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Pasifleştir',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/businesses/${businessId}/services/${service.id}`);
            Toast.show({ type: 'success', text1: 'Hizmet pasifleştirildi' });
            void queryClient.invalidateQueries();
          } catch (e: any) {
            const msg = e?.response?.data?.message ?? e?.message ?? 'İşlem başarısız';
            Toast.show({ type: 'error', text1: 'Pasifleştirilemedi', text2: msg });
          }
        },
      },
    ]);
  };

  /**
   * Kalıcı silme. Randevu geçmişi veya paket kaydı olan hizmetler backend'de
   * korunuyor; o durumda kullanıcıya pasifleştirme önerilir.
   */
  const handleDelete = (service: PanelService) => {
    Alert.alert(
      'Hizmeti sil',
      `${service.name} kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(
                `/api/businesses/${businessId}/services/${service.id}/permanent`,
              );
              Toast.show({ type: 'success', text1: 'Hizmet silindi' });
              void queryClient.invalidateQueries();
            } catch (e: any) {
              const status = e?.response?.status;
              const msg =
                e?.response?.data?.message ?? e?.message ?? 'Hizmet silinemedi';
              if (status === 409) {
                // Silinemiyorsa dogrudan pasiflestirme teklif et.
                Alert.alert('Hizmet silinemedi', msg, [
                  { text: 'Vazgeç', style: 'cancel' },
                  {
                    text: 'Pasifleştir',
                    onPress: () => toggleActive(service, false),
                  },
                ]);
                return;
              }
              Toast.show({ type: 'error', text1: 'Hizmet silinemedi', text2: msg });
            }
          },
        },
      ],
    );
  };

  const handleSaveCategory = async () => {
    if (!businessId) {
      Toast.show({ type: 'error', text1: 'İşletme bilgisi yüklenemedi' });
      return;
    }
    if (!catName.trim()) {
      Toast.show({ type: 'error', text1: 'Kategori adı gerekli' });
      return;
    }
    setSavingCat(true);
    const sectionId = normalizeSectionId(catSectionId);
    try {
      await api.post(`/api/businesses/${businessId}/service-categories`, {
        name: catName.trim(),
        ...(sectionId ? { sectionId } : {}),
      });
      Toast.show({ type: 'success', text1: 'Kategori eklendi' });
      catSheetRef.current?.close();
      void refetchCats();
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ??
        e?.response?.data?.error ??
        e?.message ??
        'Kategori eklenemedi';
      console.error('[categories] save error:', e?.response?.status, e?.response?.data);
      Toast.show({ type: 'error', text1: 'Kategori eklenemedi', text2: msg });
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = (cat: ServiceCategory) => {
    Alert.alert('Kategori Sil', `"${cat.name}" silinsin mi? Hizmetler kategorisiz kalır.`, [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/businesses/${businessId}/service-categories/${cat.id}`);
          void queryClient.invalidateQueries();
        },
      },
    ]);
  };

  const openSectionManager = () => {
    setSectionFormOpen(false);
    setEditingSection(null);
    sectionSheetRef.current?.expand();
  };

  /** Hazır bölüm kataloğu — şeritteki "+" ve boş durum daveti buraya gider. */
  const openSectionPresets = () => {
    setPickedPresets([]);
    setCustomOpen(false);
    setCustomName('');
    setCustomColor(SECTION_COLORS[0]);
    sectionPresetSheetRef.current?.expand();
  };

  const openSectionForm = (section: BusinessSection | null) => {
    setEditingSection(section);
    setSectionName(section?.name ?? '');
    setSectionColor(section?.color ?? SECTION_COLORS[0]);
    setSectionFormOpen(true);
  };

  const handleSaveSection = async () => {
    if (!businessId) {
      Toast.show({ type: 'error', text1: 'İşletme bilgisi yüklenemedi' });
      return;
    }
    if (!sectionName.trim()) {
      Toast.show({ type: 'error', text1: 'Bölüm adı gerekli' });
      return;
    }
    setSavingSection(true);
    try {
      const body = {
        name: sectionName.trim(),
        color: sectionColor,
      };
      if (editingSection) {
        await api.patch(`/api/businesses/${businessId}/sections/${editingSection.id}`, body);
        Toast.show({ type: 'success', text1: 'Bölüm güncellendi' });
      } else {
        await api.post(`/api/businesses/${businessId}/sections`, body);
        Toast.show({ type: 'success', text1: 'Bölüm eklendi' });
      }
      setSectionFormOpen(false);
      setEditingSection(null);
      void refetchSections();
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ??
        e?.response?.data?.error ??
        e?.message ??
        'Bölüm kaydedilemedi';
      Toast.show({ type: 'error', text1: 'Bölüm kaydedilemedi', text2: msg });
    } finally {
      setSavingSection(false);
    }
  };

  /**
   * Katalogdan toplu kurulum. Seçilen hazırlar TEK istekle (from-presets),
   * özel bölüm ayrıca POST sections ile oluşur.
   */
  const handleSavePresetSections = async () => {
    if (!businessId) {
      Toast.show({ type: 'error', text1: 'İşletme bilgisi yüklenemedi' });
      return;
    }
    const custom = customOpen && customName.trim() ? customName.trim() : null;
    if (pickedPresets.length === 0 && !custom) {
      Toast.show({ type: 'error', text1: 'En az bir bölüm seçin' });
      return;
    }
    setSavingPresets(true);
    try {
      if (pickedPresets.length > 0) {
        await api.post(`/api/businesses/${businessId}/sections/from-presets`, {
          names: pickedPresets,
        });
      }
      if (custom) {
        await api.post(`/api/businesses/${businessId}/sections`, {
          name: custom,
          color: customColor,
        });
      }
      Toast.show({ type: 'success', text1: 'Bölümler eklendi' });
      sectionPresetSheetRef.current?.close();
      await refetchSections();
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ??
        e?.response?.data?.error ??
        e?.message ??
        'Bölümler eklenemedi';
      Toast.show({ type: 'error', text1: 'Bölümler eklenemedi', text2: msg });
    } finally {
      setSavingPresets(false);
    }
  };

  /**
   * Yumuşak silme: bölüm müşteri tarafında görünmez olur, kategori ve
   * hizmetlerin bağı korunur. Panelde "Gizli" etiketiyle listede kalır.
   */
  const hideSection = async (section: BusinessSection) => {
    if (!businessId) return;
    try {
      await api.delete(`/api/businesses/${businessId}/sections/${section.id}`);
      Toast.show({ type: 'success', text1: 'Bölüm gizlendi' });
      void refetchSections();
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'Bölüm gizlenemedi';
      Toast.show({ type: 'error', text1: 'Bölüm gizlenemedi', text2: msg });
    }
  };

  const showSection = async (section: BusinessSection) => {
    if (!businessId) return;
    try {
      await api.patch(`/api/businesses/${businessId}/sections/${section.id}`, { isActive: true });
      Toast.show({ type: 'success', text1: 'Bölüm tekrar gösteriliyor' });
      void refetchSections();
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'İşlem başarısız';
      Toast.show({ type: 'error', text1: 'İşlem başarısız', text2: msg });
    }
  };

  const confirmHideSection = (section: BusinessSection) => {
    Alert.alert(
      'Bölümü gizle',
      `"${section.name}" müşteri listesinde görünmez. Panelde "Gizli" etiketiyle kalır, kategori ve hizmetleri silinmez.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Gizle', onPress: () => { void hideSection(section); } },
      ],
    );
  };

  /**
   * Kalıcı silme. Geçmiş randevusu olan bölüm sunucuda korunuyor (409);
   * o durumda kullanıcıya gizleme önerilir.
   */
  const handleDeleteSection = (section: BusinessSection) => {
    Alert.alert(
      'Bölümü sil',
      `"${section.name}" kalıcı olarak silinsin mi? Kategori ve hizmetleri "Genel" altına taşınır.`,
      [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/sections/${section.id}/permanent`);
              Toast.show({ type: 'success', text1: 'Bölüm silindi' });
              void refetchSections();
              void queryClient.invalidateQueries();
            } catch (e: any) {
              const status = e?.response?.status;
              const msg = e?.response?.data?.message ?? e?.message ?? 'Bölüm silinemedi';
              if (status === 409) {
                Alert.alert('Bölüm silinemedi', msg, [
                  { text: 'Vazgeç', style: 'cancel' },
                  {
                    text: 'Gizle',
                    onPress: () => {
                      if (section.isActive) void hideSection(section);
                    },
                  },
                ]);
                return;
              }
              Toast.show({ type: 'error', text1: 'Bölüm silinemedi', text2: msg });
            }
          },
        },
      ],
    );
  };

  /**
   * Kategori grupları — bölüm sırasına göre, en sonda bölümsüz ("Genel") olanlar.
   * Sıralama modu bu listeyi kullanır: şeritte hangi bölüm seçili olursa olsun
   * eksiksizdir.
   *
   * BÖLÜM = service.sectionId. Kategorinin sectionId'si yalnızca boş kategori
   * başlığının hangi bölümde görüneceğini belirler; hizmetin yerini belirlemez.
   * Bu yüzden aynı kategori birden fazla bölümde görünebilir (bir hizmeti başka
   * bölüme taşımak kategoriyi taşımaz) ve grup anahtarı bölümü de içerir.
   */
  const categoryGroups = useMemo<ServiceListSection[]>(() => {
    const cats = categories ?? [];
    const knownCatIds = new Set(cats.map((c) => c.id));
    /** Silinmiş/bilinmeyen bölüm kimliği "Genel"e düşer. */
    const sectionOf = normalizeSectionId;

    const result: ServiceListSection[] = [];
    const order: (string | null)[] = [...allSections.map((s) => s.id), null];

    order.forEach((sectionId) => {
      const sectionKey = sectionId ?? GENERAL_SECTION_KEY;
      const inSection = (services ?? []).filter((s) => sectionOf(s.sectionId) === sectionId);

      cats.forEach((c) => {
        const data = inSection.filter((s) => s.categoryId === c.id);
        // Boş kategori başlığı yalnızca kendi bölümünde gösterilir; aksi hâlde
        // her bölümde bütün kategoriler boş boş tekrarlanırdı.
        const showEmpty = canManageServices && sectionOf(c.sectionId) === sectionId;
        if (data.length > 0 || showEmpty) {
          result.push({
            key: `cat:${sectionKey}:${c.id}`,
            title: c.name,
            catId: c.id,
            sectionId,
            data,
          });
        }
      });

      const loose = inSection.filter((s) => !s.categoryId || !knownCatIds.has(s.categoryId));
      // Hiç grup yokken boş "Diğer" başlığı bölümsüz düzenin mevcut davranışı.
      const legacyEmptyFallback =
        sectionId === null && result.length === 0 && knownSectionIds.size === 0;
      if (loose.length > 0 || legacyEmptyFallback) {
        result.push({
          key: `loose:${sectionKey}`,
          title: 'Diğer',
          catId: null,
          sectionId,
          data: loose,
        });
      }
    });

    return result;
  }, [services, categories, allSections, canManageServices, knownSectionIds, normalizeSectionId]);

  /**
   * Ekrana basılan liste. Bölüm yoksa kategori gruplarının kendisidir.
   * "Tümü" seçiliyken bölüm başlıkları görünür; bir bölümün içindeyken başlık
   * tekrar edilmez, kategoriler doğrudan listelenir.
   */
  const listSections = useMemo<ServiceListSection[]>(() => {
    if (!hasSections) return categoryGroups;

    if (inSectionView) {
      const target = contextSectionId;
      return categoryGroups.filter((g) => g.sectionId === target);
    }

    const headers = allSections.map((s) => ({
      key: s.id,
      name: s.name,
      color: s.color ?? null,
      isActive: s.isActive,
      sectionId: s.id as string | null,
    }));

    // "Genel" yalnızca içinde HİZMET varken çizilir. Grup sayısına bakmak
    // hizmeti olmayan boş bir kategoriyi de başlık açmaya yetiyordu; web
    // hizmet sayısına bakıyor, iki istemci aynı kuralda buluşuyor.
    const generalServiceCount = categoryGroups
      .filter((g) => g.sectionId === null)
      .reduce((sum, g) => sum + g.data.length, 0);
    if (generalServiceCount > 0) {
      headers.push({
        key: GENERAL_SECTION_KEY,
        name: 'Genel',
        color: null,
        isActive: true,
        sectionId: null,
      });
    }

    const result: ServiceListSection[] = [];
    headers.forEach((header) => {
      const groups = categoryGroups.filter((g) => g.sectionId === header.sectionId);
      // data boş: SectionList boş bölümün başlığını yine de render eder.
      result.push({
        key: `head:${header.key}`,
        title: header.name,
        catId: null,
        sectionId: header.sectionId,
        data: [],
        header: {
          ...header,
          categoryCount: groups.filter((g) => g.catId !== null).length,
          serviceCount: groups.reduce((sum, g) => sum + g.data.length, 0),
        },
      });
      result.push(...groups);
    });

    return result;
  }, [categoryGroups, allSections, hasSections, inSectionView, contextSectionId]);

  const presetSections = useMemo(() => {
    const query = presetSearch.trim().toLocaleLowerCase('tr');
    if (!query) return presetGroups ?? [];
    return (presetGroups ?? [])
      .map((group) => ({
        ...group,
        services: group.services.filter((s) =>
          s.name.toLocaleLowerCase('tr').includes(query),
        ),
      }))
      .filter((group) => group.services.length > 0);
  }, [presetGroups, presetSearch]);

  /** İşletmede zaten var olan hazır bölüm adları — kart "eklendi" gösterir. */
  const takenPresetNames = useMemo(() => {
    return new Set(allSections.map((s) => s.name.trim().toLocaleLowerCase('tr')));
  }, [allSections]);

  /**
   * Sıralama moduna girerken mevcut sıra taslağa kopyalanır.
   *
   * Kaynak ekrandaki liste değil categoryGroups: şeritte hangi bölüm seçili
   * olursa olsun bütün hizmetler sıralamaya girmeli, yoksa kaydederken
   * listeden düşerlerdi.
   */
  const startReorder = () => {
    const draft: Record<string, PanelService[]> = {};
    categoryGroups.forEach((group) => {
      draft[group.key] = [...group.data];
    });
    setOrderDraft(draft);
    setReordering(true);
  };

  const cancelReorder = () => {
    setOrderDraft({});
    setReordering(false);
  };

  const handleSaveOrder = async () => {
    if (!businessId) return;
    // Grup sırasıyla düz bir id listesi; backend sortOrder'ı 0..n-1 yazar.
    const serviceIds = categoryGroups.flatMap((group) =>
      (orderDraft[group.key] ?? group.data).map((s) => s.id),
    );
    if (serviceIds.length === 0) {
      cancelReorder();
      return;
    }
    setSavingOrder(true);
    try {
      await api.patch(`/api/businesses/${businessId}/services/reorder`, { serviceIds });
      Toast.show({ type: 'success', text1: 'Sıralama kaydedildi' });
      cancelReorder();
      void queryClient.invalidateQueries();
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? 'Sıralama kaydedilemedi';
      Toast.show({ type: 'error', text1: 'Sıralama kaydedilemedi', text2: msg });
    } finally {
      setSavingOrder(false);
    }
  };

  /**
   * Sıralama modunda şerit yok; aynı adlı ("Diğer") gruplar ayrışsın diye
   * başlığa bölüm adı eklenir. Bölüm yokken başlık aynen kalır.
   */
  const reorderGroupTitle = (group: ServiceListSection) => {
    const sectionName = findSectionName(group.sectionId);
    return sectionName ? `${sectionName} · ${group.title}` : group.title;
  };

  const formSection = findSection(formSectionId);
  // Ayırt edicilik etiketin solundaki renk noktasında; ad düz metin.
  const formSectionLabel = formSection?.name ?? 'Genel';
  const catSectionName = findSectionName(catSectionId);

  const dragging = drag.payload != null;
  const canDrag = canManageServices && hasSections && !reordering && !selectMode;

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View
      ref={rootRef}
      style={styles.container}
      // Hayalet satır bu kökün içinde mutlak konumlanıyor; parmak koordinatları
      // pencere uzayında geldiği için kökün ofseti çıkarılmalı.
      onLayout={() => {
        rootRef.current?.measureInWindow((x, y) => drag.setOrigin(x, y));
      }}
    >
      <ScreenHeader title="Hizmetler" />

      {!reordering && hasSections && (
        <SectionStrip
          chips={sectionChips}
          activeKey={activeKey}
          onSelect={handleChipPress}
          onAdd={canManageSections ? openSectionPresets : undefined}
          drag={drag}
          moveMode={selectMode && selectedIds.length > 0}
        />
      )}

      {canManageSections && !reordering && !hasSections && (
        <TouchableOpacity style={styles.sectionInvite} onPress={openSectionPresets} activeOpacity={0.8}>
          <View style={styles.sectionInviteIcon}>
            <Feather name="layers" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionInviteTitle}>Bölüm ekle</Text>
            <Text style={styles.sectionInviteText}>
              Hizmetlerinizi “Erkek” / “Kadın” gibi bölümlere ayırın. Hazır katalogdan
              iki dokunuşta kurulur.
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      )}

      {canManageServices && !reordering && !selectMode && (
        <>
          <View style={styles.headerRow}>
            <Button
              // Bolum adi butonun yanina yazilir: kullanici hizmeti NEREYE
              // ekledigini formu acmadan gorur. Uzun adlar butonu tasirmasin.
              title={
                inSectionView
                  ? `Hizmet Ekle · ${clip(formatChipLabel(sectionChips, activeKey))}`
                  : 'Hizmet Ekle'
              }
              variant="outline"
              size="sm"
              onPress={() => openCreate()}
              leftIcon={<Feather name="plus" size={14} color={colors.primary} />}
            />
            <Button
              title="Kategori Ekle"
              variant="outline"
              size="sm"
              onPress={() => openCategoryCreate()}
              leftIcon={<Feather name="tag" size={14} color={colors.primary} />}
            />
            <Button
              title="Hazır Hizmetler"
              variant="outline"
              size="sm"
              onPress={() => {
                setPresetSearch('');
                setOpenPresetGroup(null);
                presetSheetRef.current?.expand();
              }}
              leftIcon={<Feather name="list" size={14} color={colors.primary} />}
            />
            <Button
              title="Bölümler"
              variant="outline"
              size="sm"
              onPress={openSectionManager}
              leftIcon={<Feather name="layers" size={14} color={colors.primary} />}
            />
          </View>
          <View style={styles.ctaRow}>
            {(services ?? []).length > 1 && (
              <TouchableOpacity style={styles.inlineCta} onPress={startReorder}>
                <Feather name="menu" size={14} color={colors.primary} />
                <Text style={styles.inlineCtaText}>Sıralamayı düzenle</Text>
              </TouchableOpacity>
            )}
            {hasSections && (services ?? []).length > 0 && (
              <TouchableOpacity
                style={styles.inlineCta}
                onPress={() => {
                  setSelectedIds([]);
                  setSelectMode(true);
                }}
              >
                <Feather name="check-square" size={14} color={colors.primary} />
                <Text style={styles.inlineCtaText}>Seç ve taşı</Text>
              </TouchableOpacity>
            )}
          </View>
          {hasSections && (services ?? []).length > 0 && (
            <Text style={styles.dragHint}>
              İpucu: bir hizmete basılı tutup yukarıdaki bölüme sürükleyin.
            </Text>
          )}
        </>
      )}

      {selectMode && (
        <View style={styles.selectBar}>
          <Text style={styles.selectBarText}>
            {selectedIds.length === 0
              ? 'Taşınacak hizmetleri seçin'
              : `${selectedIds.length} hizmet seçildi · üstten bir bölüme dokunun`}
          </Text>
          <Button title="Vazgeç" variant="ghost" size="sm" onPress={exitSelectMode} />
        </View>
      )}

      {reordering && (
        <View style={styles.reorderBar}>
          <Text style={styles.reorderBarText}>
            Tutamaktan sürükleyerek sırala
          </Text>
          <View style={styles.reorderBarActions}>
            <Button title="Vazgeç" variant="ghost" size="sm" onPress={cancelReorder} />
            <Button title="Kaydet" size="sm" onPress={handleSaveOrder} loading={savingOrder} />
          </View>
        </View>
      )}

      {reordering ? (
        <GestureScrollView ref={reorderScrollRef} contentContainerStyle={styles.list}>
          {categoryGroups.map((section) => {
            const key = section.key;
            const items = orderDraft[key] ?? section.data;
            if (items.length === 0) return null;
            return (
              <View key={key}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderText}>{reorderGroupTitle(section)}</Text>
                </View>
                <DraggableList
                  data={items}
                  rowHeight={REORDER_ROW_HEIGHT}
                  scrollRef={reorderScrollRef}
                  onReorder={(next) => setOrderDraft((prev) => ({ ...prev, [key]: next }))}
                  renderItem={(item) => (
                    <View>
                      <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.meta}>
                        {item.durationMinutes} dk
                        {item.isPriceHidden ? ' · Fiyat gizli' : ` · ₺${item.price.toLocaleString('tr-TR')}`}
                        {item.isActive ? '' : ' · pasif'}
                      </Text>
                    </View>
                  )}
                />
              </View>
            );
          })}
        </GestureScrollView>
      ) : (
      <SectionList
        sections={listSections}
        keyExtractor={(item) => item.id}
        // Sürükleme sırasında liste kaymamalı; parmak satırı taşıyor.
        scrollEnabled={!dragging}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          inSectionView ? (
            <EmptyState
              title="Bu bölüm boş"
              description="Hizmet ekleyin ya da başka bir bölümdeki hizmete basılı tutup buraya sürükleyin."
            />
          ) : (
            <EmptyState title="Hizmet yok" description="İlk hizmetinizi ekleyin." />
          )
        }
        renderSectionHeader={({ section }) => {
          const header = section.header;
          if (header) {
            return (
              <View style={styles.bolumHeader}>
                <View style={styles.bolumHeaderRow}>
                  <View
                    style={[styles.bolumDot, { backgroundColor: header.color ?? colors.primary }]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bolumTitle} numberOfLines={1}>
                      {header.name}
                    </Text>
                    <Text style={styles.bolumMeta}>
                      {header.categoryCount} kategori · {header.serviceCount} hizmet
                    </Text>
                  </View>
                  {!header.isActive && <Badge label="Gizli" variant="neutral" />}
                  {canManageServices && !selectMode && (
                    <TouchableOpacity
                      style={styles.bolumOpen}
                      onPress={() => setActiveSectionKey(header.key)}
                      hitSlop={8}
                    >
                      <Text style={styles.bolumOpenText}>Aç</Text>
                      <Feather name="chevron-right" size={14} color={colors.primary} />
                    </TouchableOpacity>
                  )}
                </View>

                {canManageServices && !selectMode && (
                  <View style={styles.bolumActions}>
                    <TouchableOpacity
                      style={styles.bolumAction}
                      onPress={() => openCreate(header.sectionId)}
                      hitSlop={6}
                    >
                      <Feather name="plus" size={13} color={colors.primary} />
                      <Text style={styles.bolumActionText}>Hizmet</Text>
                    </TouchableOpacity>
                    {canManageCategories && (
                      <TouchableOpacity
                        style={styles.bolumAction}
                        onPress={() => openCategoryCreate(header.sectionId)}
                        hitSlop={6}
                      >
                        <Feather name="tag" size={13} color={colors.primary} />
                        <Text style={styles.bolumActionText}>Kategori</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          }

          return (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderText}>{section.title}</Text>
              {canManageCategories && !selectMode && section.catId && (
                <TouchableOpacity onPress={() => handleDeleteCategory({ id: section.catId!, name: section.title, sortOrder: 0 })}>
                  <Feather name="trash-2" size={14} color={colors.textTertiary} />
                </TouchableOpacity>
              )}
            </View>
          );
        }}
        renderItem={({ item }) => {
          const card = (
            <Card padding="md" style={styles.card}>
              <View style={styles.cardRow}>
                {selectMode && (
                  <Feather
                    name={selectedIds.includes(item.id) ? 'check-square' : 'square'}
                    size={20}
                    color={selectedIds.includes(item.id) ? colors.primary : colors.textTertiary}
                    style={{ marginRight: spacing[3] }}
                  />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.meta}>
                    {item.durationMinutes} dk
                    {item.isPriceHidden
                      ? ' · Fiyat gizli'
                      : ` · ₺${item.price.toLocaleString('tr-TR')}${
                          item.maxPrice != null && item.maxPrice !== item.price
                            ? ` – ₺${item.maxPrice.toLocaleString('tr-TR')}`
                            : ''
                        }`}
                  </Text>
                </View>
                {canManageServices && !selectMode && (
                  <>
                    <Switch
                      value={item.isActive}
                      onValueChange={(v) => toggleActive(item, v)}
                      trackColor={{ false: colors.border, true: colors.primaryLight }}
                      thumbColor={item.isActive ? colors.primary : colors.outline}
                    />
                    <TouchableOpacity onPress={() => openEdit(item)} style={{ marginLeft: spacing[2] }}>
                      <Feather name="edit-2" size={20} color={colors.primary} />
                    </TouchableOpacity>
                  </>
                )}
              </View>
              {canManageServices && !selectMode && (
                <View style={styles.cardActions}>
                  {item.isActive && (
                    <Button
                      title="Pasifleştir"
                      variant="ghost"
                      size="sm"
                      onPress={() => handleDeactivate(item)}
                    />
                  )}
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => handleDelete(item)}
                    hitSlop={8}
                  >
                    <Feather name="trash-2" size={14} color={colors.error} />
                    <Text style={styles.deleteBtnText}>Sil</Text>
                  </TouchableOpacity>
                </View>
              )}
            </Card>
          );

          if (selectMode) {
            return (
              <TouchableOpacity activeOpacity={0.8} onPress={() => toggleSelected(item.id)}>
                {card}
              </TouchableOpacity>
            );
          }

          if (!canDrag) return card;

          return (
            <ServiceDragRow
              drag={drag}
              service={item}
              enabled={!moving}
              onDrop={handleDropOnSection}
            >
              {card}
            </ServiceDragRow>
          );
        }}
      />
      )}

      <SectionDragGhost drag={drag} />

      {/* ── Hizmet formu ── */}
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Hizmet Düzenle' : 'Yeni Hizmet'}
        snapPoints={['80%']}
        dismissKeyboardOnBlankTap
      >
        {/* Bölüm bir SEÇİCİ değil, sabit etiket: kullanıcı zaten o bölümün
            içinde. Değiştirmenin yolu sürükleme/taşıma. */}
        {hasSections && (
          <View style={styles.formSectionTag}>
            <View
              style={[
                styles.bolumDot,
                { backgroundColor: formSection?.color ?? colors.outline },
              ]}
            />
            <Text style={styles.formSectionTagText} numberOfLines={1}>
              {formSectionLabel}
            </Text>
          </View>
        )}
        {hasSections && (
          <Text style={styles.formSectionHint}>
            Bölüm burada değişmez. Taşımak için listede hizmete basılı tutup bölüm
            şeridine sürükleyin.
          </Text>
        )}
        <Input label="İsim" value={name} onChangeText={setName} inputComponent={BottomSheetTextInput} />
        <Input
          label="Süre (dk)"
          value={duration}
          onChangeText={setDuration}
          keyboardType="number-pad"
          inputComponent={BottomSheetTextInput}
        />
        {!priceHidden && (
          <Input
            label="Başlangıç fiyatı (₺)"
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            inputComponent={BottomSheetTextInput}
          />
        )}
        {!priceHidden && (
          <Input
            label="Bitiş fiyatı (isteğe bağlı)"
            value={maxPrice}
            onChangeText={setMaxPrice}
            keyboardType="decimal-pad"
            inputComponent={BottomSheetTextInput}
          />
        )}
        <View style={styles.priceHiddenRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.priceHiddenTitle}>Fiyat belirtmek istemiyorum</Text>
            <Text style={styles.priceHiddenHint}>
              Müşteri bu hizmette fiyat görmez; randevu özetinde toplam yerine
              "Fiyat işletmede belirlenecek" yazar.
            </Text>
          </View>
          <Switch
            value={priceHidden}
            onValueChange={setPriceHidden}
            trackColor={{ false: colors.border, true: colors.primaryLight }}
            thumbColor={priceHidden ? colors.primary : colors.outline}
          />
        </View>
        <Input
          label="Açıklama"
          value={description}
          onChangeText={setDescription}
          multiline
          inputComponent={BottomSheetTextInput}
        />

        {/* Category picker */}
        {((categories ?? []).length > 0 || pendingCategory) && (
          <>
            <Text style={styles.fieldLabel}>Kategori</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catStrip}>
              <TouchableOpacity
                style={[styles.catChip, !selectedCategoryId && !pendingCategory && styles.catChipActive]}
                onPress={() => {
                  // Elle kategori secimi hazir hizmetten gelen kategoriyi iptal eder.
                  setSelectedCategoryId(null);
                  setPendingCategory(null);
                }}
              >
                <Text
                  style={[
                    styles.catChipText,
                    !selectedCategoryId && !pendingCategory && styles.catChipTextActive,
                  ]}
                >
                  Kategorisiz
                </Text>
              </TouchableOpacity>
              {pendingCategory && (
                <View style={[styles.catChip, styles.catChipActive]}>
                  <Text style={[styles.catChipText, styles.catChipTextActive]}>
                    {pendingCategory.name} (yeni)
                  </Text>
                </View>
              )}
              {(categories ?? []).map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.catChip, selectedCategoryId === c.id && styles.catChipActive]}
                  onPress={() => {
                    setSelectedCategoryId(c.id);
                    setPendingCategory(null);
                  }}
                >
                  <Text style={[styles.catChipText, selectedCategoryId === c.id && styles.catChipTextActive]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}

        <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth style={{ marginTop: spacing[4] }} />
      </AppBottomSheet>

      {/* ── Kategori formu ── */}
      <AppBottomSheet
        ref={catSheetRef}
        title="Yeni Kategori"
        snapPoints={['65%']}
        keyboardBehavior="extend"
        dismissKeyboardOnBlankTap
      >
        {catSectionName && (
          <Text style={styles.sheetHint}>Bölüm: {catSectionName}</Text>
        )}
        <Input
          label="Kategori Adı"
          value={catName}
          onChangeText={setCatName}
          placeholder="Saç Hizmetleri"
          inputComponent={BottomSheetTextInput}
        />
        <Button
          title="Kaydet"
          onPress={handleSaveCategory}
          loading={savingCat}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>

      {/* ── Hazır bölüm kataloğu ── */}
      <AppBottomSheet
        ref={sectionPresetSheetRef}
        title="Bölüm Ekle"
        snapPoints={['85%']}
        keyboardBehavior="extend"
        dismissKeyboardOnBlankTap
      >
        <Text style={styles.sectionIntro}>
          Bölüm, hizmetlerinizi “Kadın” / “Erkek” gibi gruplara ayırır. Birden fazla
          seçebilirsiniz.
        </Text>

        <View style={styles.presetGrid}>
          {(sectionPresets ?? []).map((preset) => {
            const taken = takenPresetNames.has(preset.name.trim().toLocaleLowerCase('tr'));
            const picked = pickedPresets.includes(preset.name);
            return (
              <SheetTouchableOpacity
                key={preset.name}
                disabled={taken}
                style={[
                  styles.presetCard,
                  picked && styles.presetCardPicked,
                  taken && styles.presetCardTaken,
                ]}
                onPress={() =>
                  setPickedPresets((prev) =>
                    prev.includes(preset.name)
                      ? prev.filter((n) => n !== preset.name)
                      : [...prev, preset.name],
                  )
                }
              >
                {/* Ayırt edicilik yalnızca renkte: kartın solundaki şerit. */}
                <View style={[styles.presetCardBar, { backgroundColor: preset.color }]} />
                <Text style={styles.presetCardName} numberOfLines={2}>
                  {preset.name}
                </Text>
                {taken ? (
                  <Text style={styles.presetCardTag}>Eklendi</Text>
                ) : (
                  <Feather
                    name={picked ? 'check-circle' : 'circle'}
                    size={16}
                    color={picked ? colors.primary : colors.outlineVariant}
                  />
                )}
              </SheetTouchableOpacity>
            );
          })}
        </View>

        <SheetTouchableOpacity
          style={styles.customToggle}
          onPress={() => setCustomOpen((v) => !v)}
        >
          <Feather name={customOpen ? 'minus' : 'plus'} size={16} color={colors.primary} />
          <Text style={styles.customToggleText}>Kendi bölümüm</Text>
        </SheetTouchableOpacity>

        {customOpen && (
          <>
            <Input
              label="Bölüm Adı"
              value={customName}
              onChangeText={setCustomName}
              placeholder="Gelin Odası"
              inputComponent={BottomSheetTextInput}
            />
            <Text style={styles.fieldLabel}>Renk</Text>
            <View style={styles.colorRow}>
              {SECTION_COLORS.map((c) => (
                <SheetTouchableOpacity
                  key={c}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: c },
                    customColor === c && styles.colorSwatchActive,
                  ]}
                  onPress={() => setCustomColor(c)}
                />
              ))}
            </View>
          </>
        )}

        <Button
          title="Kaydet"
          onPress={handleSavePresetSections}
          loading={savingPresets}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>

      {/* ── Bölüm yönetimi ── */}
      <AppBottomSheet
        ref={sectionSheetRef}
        title={sectionFormOpen ? (editingSection ? 'Bölümü Düzenle' : 'Yeni Bölüm') : 'Bölümler'}
        snapPoints={['75%']}
        keyboardBehavior="extend"
        dismissKeyboardOnBlankTap
      >
        {sectionFormOpen ? (
          <>
            <Input
              label="Bölüm Adı"
              value={sectionName}
              onChangeText={setSectionName}
              placeholder="Kadın Bölümü"
              inputComponent={BottomSheetTextInput}
            />
            <Text style={styles.fieldLabel}>Renk</Text>
            <View style={styles.colorRow}>
              {SECTION_COLORS.map((c) => (
                <SheetTouchableOpacity
                  key={c}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: c },
                    sectionColor === c && styles.colorSwatchActive,
                  ]}
                  onPress={() => setSectionColor(c)}
                />
              ))}
            </View>
            <Button
              title="Kaydet"
              onPress={handleSaveSection}
              loading={savingSection}
              fullWidth
              style={{ marginTop: spacing[4] }}
            />
            <Button
              title="Vazgeç"
              variant="ghost"
              onPress={() => setSectionFormOpen(false)}
              fullWidth
              style={{ marginTop: spacing[2] }}
            />
          </>
        ) : (
          <>
            <Text style={styles.sectionIntro}>
              Bölüm, hizmetlerinizi “Kadın” / “Erkek” gibi gruplara ayırır. Bölüm
              tanımlamazsanız hizmet listesi bugünkü gibi kalır.
            </Text>

            {allSections.length === 0 && (
              <Text style={styles.presetEmpty}>Henüz bölüm eklemediniz.</Text>
            )}

            {allSections.map((s) => (
              <View key={s.id} style={styles.sectionRow}>
                <View style={[styles.bolumDot, { backgroundColor: s.color ?? colors.primary }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text style={styles.meta}>
                    {s._count?.categories ?? 0} kategori · {s._count?.services ?? 0} hizmet
                  </Text>
                </View>
                {!s.isActive && <Badge label="Gizli" variant="neutral" />}
                <SheetTouchableOpacity
                  style={styles.sectionRowAction}
                  onPress={() => openSectionForm(s)}
                  hitSlop={8}
                >
                  <Feather name="edit-2" size={18} color={colors.primary} />
                </SheetTouchableOpacity>
                <SheetTouchableOpacity
                  style={styles.sectionRowAction}
                  onPress={() => (s.isActive ? confirmHideSection(s) : void showSection(s))}
                  hitSlop={8}
                >
                  <Feather
                    name={s.isActive ? 'eye-off' : 'eye'}
                    size={18}
                    color={colors.textTertiary}
                  />
                </SheetTouchableOpacity>
                <SheetTouchableOpacity
                  style={styles.sectionRowAction}
                  onPress={() => handleDeleteSection(s)}
                  hitSlop={8}
                >
                  <Feather name="trash-2" size={18} color={colors.error} />
                </SheetTouchableOpacity>
              </View>
            ))}

            <Button
              title="Hazır Bölümler"
              variant="outline"
              onPress={() => {
                sectionSheetRef.current?.close();
                openSectionPresets();
              }}
              fullWidth
              leftIcon={<Feather name="grid" size={16} color={colors.primary} />}
              style={{ marginTop: spacing[3] }}
            />
            <Button
              title="Yeni Bölüm"
              variant="outline"
              onPress={() => openSectionForm(null)}
              fullWidth
              leftIcon={<Feather name="plus" size={16} color={colors.primary} />}
              style={{ marginTop: spacing[2] }}
            />
          </>
        )}
      </AppBottomSheet>

      {/* ── Hazır hizmetler kataloğu ── */}
      <AppBottomSheet
        ref={presetSheetRef}
        title="Hazır Hizmetler"
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
        {hasSections && (
          <Text style={styles.sheetHint}>
            Seçtiğiniz hizmetler {formatChipLabel(sectionChips, activeKey, 'Genel')} bölümüne eklenir.
          </Text>
        )}
        <Input
          value={presetSearch}
          onChangeText={setPresetSearch}
          placeholder="Hizmet ara"
          inputComponent={BottomSheetTextInput}
        />

        <TouchableOpacity style={styles.presetCustom} onPress={() => {
          presetSheetRef.current?.close();
          openCreate();
        }}>
          <Feather name="plus" size={18} color={colors.primary} />
          <Text style={styles.presetCustomText}>Kendi hizmetinizi ekleyin</Text>
        </TouchableOpacity>

        {presetSections.length === 0 && (
          <Text style={styles.presetEmpty}>
            Aramanıza uygun hazır hizmet bulunamadı. Kendi hizmetinizi ekleyebilirsiniz.
          </Text>
        )}

        {presetSections.map((group) => {
          // Arama yapılırken gruplar açık gelir, aksi halde akordeon.
          const expanded = presetSearch.trim().length > 0 || openPresetGroup === group.name;
          return (
            <View key={group.name} style={styles.presetGroup}>
              <TouchableOpacity
                style={styles.presetGroupHeader}
                onPress={() => setOpenPresetGroup(expanded ? null : group.name)}
              >
                <Text style={styles.presetGroupTitle}>{group.name}</Text>
                <View style={styles.presetGroupRight}>
                  <Text style={styles.presetGroupCount}>{group.services.length}</Text>
                  <Feather
                    name={expanded ? 'chevron-down' : 'chevron-right'}
                    size={18}
                    color={colors.textTertiary}
                  />
                </View>
              </TouchableOpacity>

              {expanded &&
                group.services.map((preset) => (
                  <TouchableOpacity
                    key={preset.name}
                    style={styles.presetRow}
                    onPress={() => openFromPreset(group, preset)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetName}>{preset.name}</Text>
                      <Text style={styles.presetMeta}>{preset.durationMinutes} dk</Text>
                    </View>
                    <Feather name="chevron-right" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
                ))}
            </View>
          );
        })}
      </AppBottomSheet>
    </View>
  );
}

/**
 * Sürüklenebilir hizmet satırı.
 *
 * Ayrı bir bileşen olmasının tek sebebi payload'ı SABİTLEMEK: nesne satır
 * içinde kurulduğunda her renderda kimliği değişiyor, bu da altındaki jest
 * nesnelerini baştan yaratıyordu. Sürükleme sırasında ekran her karede render
 * olduğu için maliyet listedeki bütün satırlarla çarpılıyordu.
 */
function ServiceDragRow({
  drag,
  service,
  enabled,
  onDrop,
  children,
}: {
  drag: SectionDragState;
  service: PanelService;
  enabled: boolean;
  onDrop: (serviceId: string, zoneKey: string) => void;
  children: ReactNode;
}) {
  const payload = useMemo<DragPayload>(
    () => ({ id: service.id, title: service.name, subtitle: 'Bir bölüme bırakın' }),
    [service.id, service.name],
  );

  return (
    <DraggableServiceRow drag={drag} payload={payload} enabled={enabled} onDrop={onDrop}>
      {children}
    </DraggableServiceRow>
  );
}

/** Uzun bölüm adı buton/etiket genişliğini bozmasın. */
function clip(text: string, max = 18) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Şeritteki chip'in adı; "Tümü" seçiliyken yedek etiket döner. */
function formatChipLabel(chips: SectionChip[], key: string, fallback = 'Genel') {
  const chip = chips.find((c) => c.key === key);
  if (!chip || chip.key === ALL_SECTION_KEY) return fallback;
  return chip.label;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  // Üç buton dar ekranda alt satıra sarar; yatay ScrollView kullanılmıyor
  // çünkü ScrollView bulunduğu kolonda dikey olarak da büyüyüp altındaki
  // "Sıralamayı düzenle" bağlantısının üstüne biniyordu.
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    padding: spacing[4],
    paddingBottom: spacing[2],
    gap: spacing[2],
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    paddingHorizontal: spacing[4],
  },
  inlineCta: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  inlineCtaText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.medium as any,
  },
  dragHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[1],
    paddingBottom: spacing[2],
  },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[1],
    marginTop: spacing[2],
  },
  sectionHeaderText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold as any,
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  // Bölüm daveti (hiç bölüm yokken)
  sectionInvite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginHorizontal: spacing[4],
    marginTop: spacing[3],
    padding: spacing[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight + '20',
  },
  sectionInviteIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
  },
  sectionInviteTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  sectionInviteText: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

  // "Tümü" görünümündeki bölüm başlıkları
  bolumHeader: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    marginTop: spacing[3],
    marginBottom: spacing[1],
  },
  bolumHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  bolumDot: { width: 10, height: 10, borderRadius: 5 },
  bolumTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  bolumMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  bolumOpen: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bolumOpenText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.medium as any,
  },
  bolumActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    paddingTop: spacing[2],
    paddingLeft: spacing[4],
  },
  bolumAction: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  bolumActionText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: fontWeight.medium,
  },

  // Bölüm yönetimi sheet'i
  sectionIntro: { fontSize: fontSize.sm, color: colors.textSecondary },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sectionRowAction: { paddingHorizontal: spacing[1] },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  colorSwatchActive: { borderWidth: 2.5, borderColor: colors.textPrimary },
  sheetHint: { fontSize: fontSize.sm, color: colors.textSecondary },

  // Hazır bölüm kataloğu
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  presetCard: {
    // `width: '48%'` TEK BASINA GUVENILMEZ: cihazda yuzde beklendigi gibi
    // cozulmeyip kartlar icerige gore buzuluyordu — satira 4 kart siginiyor,
    // bolum adi harf harf alt alta sariyor, kart uzuyor ve `alignSelf: 'stretch'`
    // olan renk seridi boyunca uzayarak karti renkli bir cubuga cevriyordu.
    // `minWidth` yuzdeden BAGIMSIZ bir taban verir: satira en fazla iki kart
    // sigar (360dp'de ~160, 320dp'de ~140) ve metin her durumda yer bulur.
    minWidth: 140,
    flexBasis: '48%',
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    paddingRight: spacing[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  presetCardPicked: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '40' },
  presetCardTaken: { opacity: 0.6 },
  presetCardBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  presetCardName: { flex: 1, flexShrink: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  // Kart daralsa bile "Eklendi" tek satır kalsın; sarınca kartı uzatıyordu.
  presetCardTag: { flexShrink: 0, fontSize: fontSize.xs, color: colors.textTertiary },
  customToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    marginTop: spacing[1],
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  customToggleText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold as any,
    color: colors.primary,
  },

  // Hizmet formundaki sabit bölüm etiketi
  formSectionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
  },
  formSectionTagText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  formSectionHint: { fontSize: fontSize.xs, color: colors.textTertiary },

  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[2],
  },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  deleteBtnText: {
    fontSize: fontSize.sm,
    color: colors.error,
    fontWeight: fontWeight.medium as any,
  },
  name: { fontSize: fontSize.md, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  meta: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  priceHiddenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[3],
  },
  priceHiddenTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium as any,
    color: colors.textPrimary,
  },
  priceHiddenHint: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium as any,
    color: colors.textPrimary,
    marginTop: spacing[3],
    marginBottom: spacing[2],
  },
  catStrip: { maxHeight: 44 },
  catChip: {
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginRight: spacing[2],
  },
  catChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  catChipText: { fontSize: fontSize.sm, color: colors.textSecondary },
  catChipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },

  // Çoklu seçim
  selectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: colors.primaryLight + '30',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  selectBarText: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary },

  // Sıralama modu
  reorderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: colors.primaryLight + '30',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  reorderBarText: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary },
  reorderBarActions: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },

  // Hazır hizmetler
  presetCustom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  presetCustomText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold as any,
    color: colors.primary,
  },
  presetEmpty: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    paddingVertical: spacing[4],
  },
  presetGroup: { borderBottomWidth: 1, borderBottomColor: colors.border },
  presetGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[3],
  },
  presetGroupTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold as any,
    color: colors.textPrimary,
  },
  presetGroupRight: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  presetGroupCount: { fontSize: fontSize.xs, color: colors.textTertiary },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing[3],
    paddingLeft: spacing[3],
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  presetName: { fontSize: fontSize.md, color: colors.textPrimary },
  presetMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(BusinessServicesScreen, {
  any: [PERM.SERVICES_VIEW],
  title: 'Hizmetler',
});
