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
import { Feather } from '@expo/vector-icons';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type { PanelService, ServiceCategory } from '@/types/business-panel';

export default function BusinessServicesScreen() {
  const queryClient = useQueryClient();
  const { businessId, isOwner } = useOwnedBusiness();
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<GorhomBottomSheet>(null);
  const catSheetRef = useRef<GorhomBottomSheet>(null);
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

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDuration('30');
    setPrice('');
    setMaxPrice('');
    setDescription('');
    setSelectedCategoryId(null);
    sheetRef.current?.expand();
  };

  const openEdit = (service: PanelService) => {
    setEditing(service);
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
      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim() || undefined,
        durationMinutes: durationNum,
        price: priceNum,
        maxPrice: maxPriceNum,
      };
      // categoryId sadece seçildiyse gönder (null gönderme)
      if (selectedCategoryId) body.categoryId = selectedCategoryId;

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

  const handleDelete = (service: PanelService) => {
    Alert.alert('Hizmeti pasifleştir', `${service.name} pasif yapılsın mı?`, [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Pasifleştir',
        style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/businesses/${businessId}/services/${service.id}`);
          Toast.show({ type: 'success', text1: 'Hizmet pasifleştirildi' });
          void queryClient.invalidateQueries();
        },
      },
    ]);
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

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Hizmetler"
        right={isOwner ? (
          <TouchableOpacity onPress={openCreate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="plus" size={22} color={colors.primary} />
          </TouchableOpacity>
        ) : undefined}
      />
      {isOwner && (
        <View style={styles.headerRow}>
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
        </View>
      )}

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
              <Button
                title="Pasifleştir"
                variant="ghost"
                size="sm"
                onPress={() => handleDelete(item)}
                style={{ alignSelf: 'flex-start', marginTop: spacing[2] }}
              />
            )}
          </Card>
        )}
      />

      {/* ── Hizmet formu ── */}
      <AppBottomSheet ref={sheetRef} title={editing ? 'Hizmet Düzenle' : 'Yeni Hizmet'} snapPoints={['80%']}>
        <Input label="İsim" value={name} onChangeText={setName} />
        <Input label="Süre (dk)" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
        <Input label="Başlangıç fiyatı (₺)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
        <Input
          label="Bitiş fiyatı (isteğe bağlı)"
          value={maxPrice}
          onChangeText={setMaxPrice}
          keyboardType="decimal-pad"
        />
        <Input label="Açıklama" value={description} onChangeText={setDescription} multiline />

        {/* Category picker */}
        {(categories ?? []).length > 0 && (
          <>
            <Text style={styles.fieldLabel}>Kategori</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catStrip}>
              <TouchableOpacity
                style={[styles.catChip, !selectedCategoryId && styles.catChipActive]}
                onPress={() => setSelectedCategoryId(null)}
              >
                <Text style={[styles.catChipText, !selectedCategoryId && styles.catChipTextActive]}>
                  Kategorisiz
                </Text>
              </TouchableOpacity>
              {(categories ?? []).map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.catChip, selectedCategoryId === c.id && styles.catChipActive]}
                  onPress={() => setSelectedCategoryId(c.id)}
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
        snapPoints={['40%']}
        keyboardBehavior="fillParent"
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: { flexDirection: 'row', padding: spacing[4], paddingBottom: spacing[2], gap: spacing[2] },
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
});
