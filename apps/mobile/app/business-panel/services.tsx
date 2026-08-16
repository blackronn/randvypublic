import { useRef, useState, useMemo } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { Feather } from '@expo/vector-icons';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { DraggableList } from '@/components/panel/DraggableList';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type {
  PanelService,
  ServiceCategory,
  ServicePresetGroup,
} from '@/types/business-panel';

/** Sıralama modundaki satır yüksekliği (satır arası boşluk dâhil). */
const REORDER_ROW_HEIGHT = 72;

export default function BusinessServicesScreen() {
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const catSheetRef = useRef<GorhomBottomSheet>(null);
  const presetSheetRef = useRef<GorhomBottomSheet>(null);
  const reorderScrollRef = useRef(null);
  const [editing, setEditing] = useState<PanelService | null>(null);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('30');
  const [price, setPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Category form
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Hazır hizmetler
  const [presetSearch, setPresetSearch] = useState('');
  const [openPresetGroup, setOpenPresetGroup] = useState<string | null>(null);
  /**
   * Hazır hizmetten gelen kategori. Kaydete basılana kadar kategori
   * oluşturulmaz — kullanıcı formu kapatırsa boş kategori kalmasın.
   */
  const [pendingCategory, setPendingCategory] = useState<{ name: string; icon: string } | null>(null);

  // Sıralama modu
  const [reordering, setReordering] = useState(false);
  const [orderDraft, setOrderDraft] = useState<Record<string, PanelService[]>>({});
  const [savingOrder, setSavingOrder] = useState(false);

  const { data: services, isLoading, refetch, isRefetching } = useApiQuery<PanelService[]>(
    ['business-services-manage', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const { data: categories, refetch: refetchCats } = useApiQuery<ServiceCategory[]>(
    ['business-service-categories', businessId],
    `/api/businesses/${businessId}/service-categories`,
    { enabled: !!businessId },
  );

  const { data: presetGroups } = useApiQuery<ServicePresetGroup[]>(
    ['service-presets'],
    '/api/service-presets',
    { staleTime: 60 * 60 * 1000 },
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDuration('30');
    setPrice('');
    setMaxPrice('');
    setDescription('');
    setSelectedCategoryId(null);
    setPendingCategory(null);
    sheetRef.current?.expand();
  };

  /**
   * Hazır hizmet seçimi: form ad ve süreyle doldurulur, kategori eşleştirilir.
   * İşletmede aynı adlı kategori yoksa kategori kaydetme anında oluşturulur.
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
    setDescription('');
    setSelectedCategoryId(existingCat?.id ?? null);
    setPendingCategory(existingCat ? null : { name: group.name, icon: group.icon });

    presetSheetRef.current?.close();
    sheetRef.current?.expand();
  };

  const openEdit = (service: PanelService) => {
    setEditing(service);
    setPendingCategory(null);
    setName(service.name);
    setDuration(String(service.durationMinutes));
    setPrice(String(service.price));
    setMaxPrice(service.maxPrice == null ? '' : String(service.maxPrice));
    setDescription(service.description ?? '');
    setSelectedCategoryId(service.categoryId ?? null);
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
    const priceNum = parseFloat(price.replace(',', '.'));
    if (isNaN(priceNum) || priceNum < 0) {
      Toast.show({ type: 'error', text1: 'Geçerli bir fiyat girin' });
      return;
    }
    const maxPriceNum = maxPrice.trim() ? parseFloat(maxPrice.replace(',', '.')) : null;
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
    try {
      // Hazır hizmet seçilip kategori işletmede yoksa burada oluşturulur.
      let categoryId = selectedCategoryId;
      if (!categoryId && pendingCategory) {
        const created = await api.post<{ data: ServiceCategory }>(
          `/api/businesses/${businessId}/service-categories`,
          { name: pendingCategory.name, icon: pendingCategory.icon },
        );
        categoryId = created.data?.data?.id ?? null;
        await refetchCats();
      }

      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || undefined,
        durationMinutes: durationNum,
        price: priceNum,
        maxPrice: maxPriceNum,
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
    try {
      await api.post(`/api/businesses/${businessId}/service-categories`, {
        name: catName.trim(),
        icon: catIcon.trim() || undefined,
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

  // Group services by category
  const sections = useMemo(() => {
    const catMap = new Map<string | null, PanelService[]>();
    catMap.set(null, []); // "Kategorisiz" at end

    (categories ?? []).forEach((c) => catMap.set(c.id, []));
    (services ?? []).forEach((s) => {
      const key = s.categoryId ?? null;
      if (!catMap.has(key)) catMap.set(key, []);
      catMap.get(key)!.push(s);
    });

    const result: { title: string; icon?: string; catId: string | null; data: PanelService[] }[] = [];

    (categories ?? []).forEach((c) => {
      const data = catMap.get(c.id) ?? [];
      if (data.length > 0 || isOwner) {
        result.push({ title: c.name, icon: c.icon ?? undefined, catId: c.id, data });
      }
    });

    const uncategorized = catMap.get(null) ?? [];
    if (uncategorized.length > 0 || result.length === 0) {
      result.push({ title: 'Diğer', icon: undefined, catId: null, data: uncategorized });
    }

    return result;
  }, [services, categories, isOwner]);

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

  /** Sıralama moduna girerken mevcut sıra taslağa kopyalanır. */
  const startReorder = () => {
    const draft: Record<string, PanelService[]> = {};
    sections.forEach((section) => {
      draft[section.catId ?? '__none__'] = [...section.data];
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
    // Bölüm sırasıyla düz bir id listesi; backend sortOrder'ı 0..n-1 yazar.
    const serviceIds = sections.flatMap((section) =>
      (orderDraft[section.catId ?? '__none__'] ?? section.data).map((s) => s.id),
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

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Hizmetler" />
      {isOwner && !reordering && (
        <>
          <View style={styles.headerRow}>
            <Button
              title="Hizmet Ekle"
              variant="outline"
              size="sm"
              onPress={openCreate}
              leftIcon={<Feather name="plus" size={14} color={colors.primary} />}
            />
            <Button
              title="Kategori Ekle"
              variant="outline"
              size="sm"
              onPress={() => {
                setCatName('');
                setCatIcon('');
                catSheetRef.current?.expand();
              }}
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
          </View>
          {(services ?? []).length > 1 && (
            <TouchableOpacity style={styles.reorderCta} onPress={startReorder}>
              <Feather name="menu" size={14} color={colors.primary} />
              <Text style={styles.reorderCtaText}>Sıralamayı düzenle</Text>
            </TouchableOpacity>
          )}
        </>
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
          {sections.map((section) => {
            const key = section.catId ?? '__none__';
            const items = orderDraft[key] ?? section.data;
            if (items.length === 0) return null;
            return (
              <View key={key}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeaderText}>
                    {section.icon ? `${section.icon} ` : ''}{section.title}
                  </Text>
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
                        {item.durationMinutes} dk · ₺{item.price.toLocaleString('tr-TR')}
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
        sections={sections}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState title="Hizmet yok" description="İlk hizmetinizi ekleyin." />
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionHeaderText}>
              {section.icon ? `${section.icon} ` : ''}{section.title}
            </Text>
            {isOwner && section.catId && (
              <TouchableOpacity onPress={() => handleDeleteCategory({ id: section.catId!, name: section.title, sortOrder: 0 })}>
                <Feather name="trash-2" size={14} color={colors.textTertiary} />
              </TouchableOpacity>
            )}
          </View>
        )}
        renderItem={({ item }) => (
          <Card padding="md" style={styles.card}>
            <View style={styles.cardRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.meta}>
                  {item.durationMinutes} dk · ₺{item.price.toLocaleString('tr-TR')}
                  {item.maxPrice != null && item.maxPrice !== item.price
                    ? ` – ₺${item.maxPrice.toLocaleString('tr-TR')}`
                    : ''}
                </Text>
              </View>
              {isOwner && (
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
            {isOwner && (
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
        )}
      />
      )}

      {/* ── Hizmet formu ── */}
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Hizmet Düzenle' : 'Yeni Hizmet'}
        snapPoints={['80%']}
        dismissKeyboardOnBlankTap
      >
        <Input label="İsim" value={name} onChangeText={setName} inputComponent={BottomSheetTextInput} />
        <Input
          label="Süre (dk)"
          value={duration}
          onChangeText={setDuration}
          keyboardType="number-pad"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Başlangıç fiyatı (₺)"
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Bitiş fiyatı (isteğe bağlı)"
          value={maxPrice}
          onChangeText={setMaxPrice}
          keyboardType="decimal-pad"
          inputComponent={BottomSheetTextInput}
        />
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
                    {pendingCategory.icon} {pendingCategory.name} (yeni)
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
                    {c.icon ? `${c.icon} ` : ''}{c.name}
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
        <Input
          label="Kategori Adı"
          value={catName}
          onChangeText={setCatName}
          placeholder="Saç Hizmetleri"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Emoji / İkon (isteğe bağlı)"
          value={catIcon}
          onChangeText={setCatIcon}
          placeholder="✂️"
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

      {/* ── Hazır hizmetler kataloğu ── */}
      <AppBottomSheet
        ref={presetSheetRef}
        title="Hazır Hizmetler"
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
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
                <Text style={styles.presetGroupTitle}>
                  {group.icon} {group.name}
                </Text>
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

  // Sıralama modu
  reorderCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing[1],
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[2],
  },
  reorderCtaText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium as any },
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
