import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import {
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { PAYMENT_METHODS } from '@/constants/payment';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import type {
  CheckoutPaymentMethod,
  CustomerPackageAction,
  CustomerPackageDetail,
  CustomerPackageStatus,
  CustomerPackageSummary,
  PackageLedgerEntry,
  PackageLedgerType,
  PackageStaffScope,
  PackageTemplate,
  PanelService,
  PanelStaff,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

// ─── Helpers ─────────────────────────────────────────────────────────────────
// Paket para alanları kuruş (bkz. docs/customer-packages-api.md) — hizmet
// fiyatlarının aksine (onlar TL). Karıştırmamak için ayrı formatter.
function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function customerLabel(pkg: Pick<CustomerPackageSummary, 'customer' | 'manualCustomer' | 'normalizedPhone'>): string {
  const person = pkg.customer ?? pkg.manualCustomer;
  if (person) return `${person.firstName} ${person.lastName ?? ''}`.trim();
  return pkg.normalizedPhone ?? 'Bilinmeyen müşteri';
}

const STATUS_META: Record<CustomerPackageStatus, { label: string; color: string }> = {
  ACTIVE: { label: 'Aktif', color: colors.success },
  EXHAUSTED: { label: 'Tükendi', color: colors.textTertiary },
  EXPIRED: { label: 'Süresi Doldu', color: colors.textTertiary },
  FROZEN: { label: 'Donduruldu', color: '#3b82f6' },
  CANCELLED: { label: 'İptal Edildi', color: colors.error },
  REFUNDED: { label: 'İade Edildi', color: colors.error },
};

const PAYMENT_LABEL: Record<CheckoutPaymentMethod, string> = {
  CASH: 'Nakit', CARD: 'Kart', TRANSFER: 'Havale', ONLINE: 'Online', OTHER: 'Diğer',
};

const LEDGER_LABEL: Record<PackageLedgerType, string> = {
  PACKAGE_SALE: 'Paket satışı',
  SESSION_RESERVED: 'Seans rezerve edildi',
  SESSION_CONSUMED: 'Seans kullanıldı',
  RESERVATION_RELEASED: 'Rezervasyon serbest bırakıldı',
  MANUAL_DEBIT: 'Manuel düşüm',
  MANUAL_CREDIT: 'Manuel iade (seans)',
  FROZEN: 'Donduruldu',
  UNFROZEN: 'Dondurma kaldırıldı',
  EXTENDED: 'Süre uzatıldı',
  CANCELLED: 'İptal edildi',
  FULL_REFUND: 'Tam iade',
  PARTIAL_REFUND: 'Kısmi iade',
};

const ACTION_META: { action: CustomerPackageAction; label: string; icon: keyof typeof Feather.glyphMap; danger?: boolean }[] = [
  { action: 'FREEZE', label: 'Dondur', icon: 'pause-circle' },
  { action: 'UNFREEZE', label: 'Dondurmayı Kaldır', icon: 'play-circle' },
  { action: 'EXTEND', label: 'Süreyi Uzat', icon: 'clock' },
  { action: 'CANCEL', label: 'İptal Et', icon: 'x-circle', danger: true },
  { action: 'FULL_REFUND', label: 'Tam İade', icon: 'rotate-ccw', danger: true },
  { action: 'PARTIAL_REFUND', label: 'Kısmi İade', icon: 'rotate-ccw', danger: true },
];

function apiErrorMessage(e: any, fallback: string): string {
  return e?.response?.data?.message ?? e?.response?.data?.error ?? e?.message ?? fallback;
}

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function PaketlerScreen() {
  const { businessId } = useOwnedBusiness();
  // Sablon TANIMLAMAK ile paket SATMAK ayri anahtarlar; ust bardaki artiya
  // hangi sekmedeysek o yetki karar veriyor.
  const perm = useMyPermissions();
  const canManageTemplates = perm.has(PERM.PACKAGES_TEMPLATES_MANAGE);
  const canSellPackages = perm.has(PERM.PACKAGES_SELL);
  const qc = useQueryClient();
  const [tab, setTab] = useState<'templates' | 'sold'>('templates');
  const [statusFilter, setStatusFilter] = useState<CustomerPackageStatus | null>(null);
  const [search, setSearch] = useState('');

  const templateSheetRef = useRef<GorhomBottomSheet>(null);
  const sellSheetRef = useRef<GorhomBottomSheet>(null);
  const [editingTemplate, setEditingTemplate] = useState<PackageTemplate | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);

  const { data: templates, isLoading: templatesLoading } = useApiQuery<PackageTemplate[]>(
    ['pkg-templates', businessId],
    `/api/businesses/${businessId}/packages/templates`,
    { enabled: !!businessId },
  );

  const soldQueryUrl = `/api/businesses/${businessId}/packages/customer-packages${statusFilter ? `?status=${statusFilter}` : ''}`;
  const { data: soldPackages, isLoading: soldLoading } = useApiQuery<CustomerPackageSummary[]>(
    ['pkg-customer-packages', businessId, statusFilter],
    soldQueryUrl,
    { enabled: !!businessId },
  );

  const filteredSold = useMemo(() => {
    const list = soldPackages ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const label = customerLabel(p).toLowerCase();
      return label.includes(q) || (p.normalizedPhone ?? '').includes(q) || p.nameSnapshot.toLowerCase().includes(q);
    });
  }, [soldPackages, search]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['pkg-templates', businessId] });
    void qc.invalidateQueries({ queryKey: ['pkg-customer-packages', businessId] });
  };

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Paketler"
        right={
          (tab === 'templates' ? canManageTemplates : canSellPackages) ? (
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => {
                if (tab === 'templates') {
                  setEditingTemplate(null);
                  templateSheetRef.current?.expand();
                } else {
                  sellSheetRef.current?.expand();
                }
              }}
            >
              <Feather name="plus" size={22} color={colors.primary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Segment */}
      <View style={s.segmentRow}>
        <TouchableOpacity
          style={[s.segment, tab === 'templates' && s.segmentActive]}
          onPress={() => setTab('templates')}
        >
          <Text style={[s.segmentText, tab === 'templates' && s.segmentTextActive]}>Şablonlar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.segment, tab === 'sold' && s.segmentActive]}
          onPress={() => setTab('sold')}
        >
          <Text style={[s.segmentText, tab === 'sold' && s.segmentTextActive]}>Satılan Paketler</Text>
        </TouchableOpacity>
      </View>

      {tab === 'templates' ? (
        templatesLoading ? <LoadingSpinner fullScreen /> : (
          <FlatList
            data={templates ?? []}
            keyExtractor={(t) => t.id}
            contentContainerStyle={s.list}
            ListEmptyComponent={
              <EmptyState
                title="Henüz paket şablonu yok"
                description="Müşterilere satabileceğin ilk seans paketini oluştur."
              />
            }
            renderItem={({ item }) => (
              <TemplateCard
                template={item}
                onPress={() => {
                  setEditingTemplate(item);
                  templateSheetRef.current?.expand();
                }}
              />
            )}
          />
        )
      ) : (
        <View style={{ flex: 1 }}>
          <View style={s.searchBox}>
            <Feather name="search" size={16} color={colors.textTertiary} style={{ marginRight: spacing[2] }} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Müşteri adı, telefon veya paket adı..."
              placeholderTextColor={colors.textTertiary}
              style={s.searchInput}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterStrip}>
            <FilterChip label="Tümü" active={!statusFilter} onPress={() => setStatusFilter(null)} />
            {(Object.keys(STATUS_META) as CustomerPackageStatus[]).map((st) => (
              <FilterChip
                key={st}
                label={STATUS_META[st].label}
                active={statusFilter === st}
                onPress={() => setStatusFilter(st)}
              />
            ))}
          </ScrollView>
          {soldLoading ? <LoadingSpinner fullScreen /> : (
            <FlatList
              data={filteredSold}
              keyExtractor={(p) => p.id}
              contentContainerStyle={s.list}
              ListEmptyComponent={
                <EmptyState
                  title="Satılan paket yok"
                  description="Bir müşteriye ilk paketini satmak için sağ üstten + butonuna bas."
                />
              }
              renderItem={({ item }) => (
                <SoldPackageCard pkg={item} onPress={() => setSelectedPackageId(item.id)} />
              )}
            />
          )}
        </View>
      )}

      <TemplateFormSheet
        ref={templateSheetRef}
        businessId={businessId}
        editing={editingTemplate}
        onSaved={refresh}
      />
      <SellPackageSheet
        ref={sellSheetRef}
        businessId={businessId}
        templates={(templates ?? []).filter((t) => t.isActive)}
        onSold={() => {
          refresh();
          setTab('sold');
        }}
      />
      <PackageDetailModal
        businessId={businessId}
        packageId={selectedPackageId}
        onClose={() => setSelectedPackageId(null)}
        onChanged={refresh}
      />
    </View>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.chip, active && s.chipActive]} onPress={onPress}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Şablon kartı ────────────────────────────────────────────────────────────
function TemplateCard({ template, onPress }: { template: PackageTemplate; onPress: () => void }) {
  const totalSessions = template.items.reduce((sum, i) => sum + i.sessionCount, 0);
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
      <Card padding="md" style={s.card}>
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{template.name}</Text>
            <Text style={s.cardMeta}>
              {template.items.length} hizmet · {totalSessions} seans · {template.validityDays} gün geçerli
            </Text>
            <View style={s.priceRow}>
              <Text style={s.price}>{money(template.salePrice)}</Text>
              {template.listPrice !== template.salePrice && (
                <Text style={s.listPrice}>{money(template.listPrice)}</Text>
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: spacing[1] }}>
            <View style={[s.badge, { backgroundColor: (template.isActive ? colors.success : colors.textTertiary) + '18' }]}>
              <Text style={[s.badgeText, { color: template.isActive ? colors.success : colors.textTertiary }]}>
                {template.isActive ? 'Aktif' : 'Pasif'}
              </Text>
            </View>
            {template.salesCount > 0 && (
              <Text style={s.salesMeta}>{template.salesCount} satış · {money(template.packageRevenue)}</Text>
            )}
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

// ─── Satılan paket kartı ─────────────────────────────────────────────────────
function SoldPackageCard({ pkg, onPress }: { pkg: CustomerPackageSummary; onPress: () => void }) {
  const meta = STATUS_META[pkg.status];
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
      <Card padding="md" style={s.card}>
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{pkg.nameSnapshot}</Text>
            <Text style={s.cardMeta}>{customerLabel(pkg)}</Text>
            <View style={{ marginTop: spacing[2], gap: 3 }}>
              {pkg.items.map((item) => {
                const remaining = item.totalSessions - item.reservedSessions - item.usedSessions;
                return (
                  <Text key={item.id} style={s.itemLine}>
                    {item.serviceName}: {remaining}/{item.totalSessions} kaldı
                  </Text>
                );
              })}
            </View>
          </View>
          <View style={[s.badge, { backgroundColor: meta.color + '18' }]}>
            <Text style={[s.badgeText, { color: meta.color }]}>{meta.label}</Text>
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

// ─── Şablon oluştur/düzenle sheet ────────────────────────────────────────────
interface TemplateFormSheetProps {
  businessId: string | null;
  editing: PackageTemplate | null;
  onSaved: () => void;
}

const TemplateFormSheet = forwardRef<GorhomBottomSheet, TemplateFormSheetProps>(
  function TemplateFormSheet({ businessId, editing, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );
    const { data: staff } = useApiQuery<PanelStaff[]>(
      ['business-staff-manage', businessId],
      `/api/businesses/${businessId}/staff/manage`,
      { enabled: !!businessId },
    );

    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [listPrice, setListPrice] = useState('');
    const [salePrice, setSalePrice] = useState('');
    const [validityDays, setValidityDays] = useState('180');
    const [isActive, setIsActive] = useState(true);
    const [isOnlinePurchasable, setIsOnlinePurchasable] = useState(false);
    const [deductOnNoShow, setDeductOnNoShow] = useState(true);
    const [isFreezable, setIsFreezable] = useState(false);
    const [isTransferable, setIsTransferable] = useState(false);
    const [staffScope, setStaffScope] = useState<PackageStaffScope>('ALL');
    const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
    const [items, setItems] = useState<{ serviceId: string; sessionCount: string }[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
      if (editing) {
        setName(editing.name);
        setDescription(editing.description ?? '');
        setListPrice(String(editing.listPrice / 100));
        setSalePrice(String(editing.salePrice / 100));
        setValidityDays(String(editing.validityDays));
        setIsActive(editing.isActive);
        setIsOnlinePurchasable(editing.isOnlinePurchasable);
        setDeductOnNoShow(editing.deductOnNoShow);
        setIsFreezable(editing.isFreezable);
        setIsTransferable(editing.isTransferable);
        setStaffScope(editing.staffScope);
        setSelectedStaffIds(editing.selectedStaff.map((l) => l.staffId));
        setItems(editing.items.map((i) => ({ serviceId: i.serviceId, sessionCount: String(i.sessionCount) })));
      } else {
        setName(''); setDescription(''); setListPrice(''); setSalePrice('');
        setValidityDays('180'); setIsActive(true); setIsOnlinePurchasable(false);
        setDeductOnNoShow(true); setIsFreezable(false); setIsTransferable(false);
        setStaffScope('ALL'); setSelectedStaffIds([]); setItems([]);
      }
    }, [editing]);

    const addItem = () => {
      const firstUnused = (services ?? []).find((sv) => !items.some((i) => i.serviceId === sv.id));
      if (!firstUnused) {
        Toast.show({ type: 'error', text1: 'Eklenecek hizmet kalmadı' });
        return;
      }
      setItems((prev) => [...prev, { serviceId: firstUnused.id, sessionCount: '10' }]);
    };
    const removeItem = (serviceId: string) => setItems((prev) => prev.filter((i) => i.serviceId !== serviceId));
    const updateItemSessions = (serviceId: string, sessionCount: string) =>
      setItems((prev) => prev.map((i) => (i.serviceId === serviceId ? { ...i, sessionCount } : i)));
    const updateItemService = (oldId: string, newId: string) =>
      setItems((prev) => prev.map((i) => (i.serviceId === oldId ? { ...i, serviceId: newId } : i)));

    const handleSave = async () => {
      if (!businessId) return;
      if (!name.trim()) { Toast.show({ type: 'error', text1: 'Paket adı gerekli' }); return; }
      const listPriceNum = Math.round(parseFloat(listPrice.replace(',', '.') || '0') * 100);
      const salePriceNum = Math.round(parseFloat(salePrice.replace(',', '.') || '0') * 100);
      if (!salePriceNum || salePriceNum < 0) { Toast.show({ type: 'error', text1: 'Geçerli bir satış fiyatı girin' }); return; }
      const validityNum = parseInt(validityDays, 10);
      if (!validityNum || validityNum < 1) { Toast.show({ type: 'error', text1: 'Geçerlilik gün sayısı gerekli' }); return; }
      if (items.length === 0) { Toast.show({ type: 'error', text1: 'En az bir hizmet ekleyin' }); return; }
      const parsedItems = items.map((i) => ({ serviceId: i.serviceId, sessionCount: parseInt(i.sessionCount, 10) || 0 }));
      if (parsedItems.some((i) => i.sessionCount < 1)) {
        Toast.show({ type: 'error', text1: 'Seans sayıları en az 1 olmalı' }); return;
      }
      if (staffScope === 'SELECTED' && selectedStaffIds.length === 0) {
        Toast.show({ type: 'error', text1: 'Seçili personel kapsamı için en az bir personel seçin' }); return;
      }
      setSaving(true);
      try {
        const body = {
          name: name.trim(),
          description: description.trim() || undefined,
          listPrice: listPriceNum || salePriceNum,
          salePrice: salePriceNum,
          validityDays: validityNum,
          isActive, isOnlinePurchasable, deductOnNoShow, isFreezable, isTransferable,
          staffScope,
          selectedStaffIds: staffScope === 'SELECTED' ? selectedStaffIds : [],
          items: parsedItems,
        };
        if (editing) {
          await api.patch(`/api/businesses/${businessId}/packages/templates/${editing.id}`, body);
          Toast.show({ type: 'success', text1: 'Şablon güncellendi' });
        } else {
          await api.post(`/api/businesses/${businessId}/packages/templates`, body);
          Toast.show({ type: 'success', text1: 'Şablon oluşturuldu' });
        }
        sheetRef.current?.close();
        onSaved();
      } catch (e: any) {
        Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: apiErrorMessage(e, 'Kayıt başarısız') });
      } finally {
        setSaving(false);
      }
    };

    const handleDelete = () => {
      if (!editing || !businessId) return;
      Alert.alert('Şablonu Sil', `"${editing.name}" silinsin mi? Satılmış paketler etkilenmez.`, [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil', style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/businesses/${businessId}/packages/templates/${editing.id}`);
              sheetRef.current?.close();
              onSaved();
            } catch (e: any) {
              Toast.show({ type: 'error', text1: 'Silinemedi', text2: apiErrorMessage(e, 'Silinemedi') });
            }
          },
        },
      ]);
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Şablonu Düzenle' : 'Yeni Paket Şablonu'}
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Input
          label="Paket adı"
          value={name}
          onChangeText={setName}
          placeholder="10 Seans Masaj"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Açıklama (isteğe bağlı)"
          value={description}
          onChangeText={setDescription}
          multiline
          inputComponent={BottomSheetTextInput}
        />
        <View style={{ flexDirection: 'row', gap: spacing[3] }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Liste fiyatı (₺, ops.)"
              value={listPrice}
              onChangeText={setListPrice}
              keyboardType="decimal-pad"
              inputComponent={BottomSheetTextInput}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Satış fiyatı (₺)"
              value={salePrice}
              onChangeText={setSalePrice}
              keyboardType="decimal-pad"
              inputComponent={BottomSheetTextInput}
            />
          </View>
        </View>
        <Input
          label="Geçerlilik (gün)"
          value={validityDays}
          onChangeText={setValidityDays}
          keyboardType="number-pad"
          inputComponent={BottomSheetTextInput}
        />

        <Text style={s.fieldLabel}>Hizmetler ve seans sayıları</Text>
        {items.map((item) => (
          <View key={item.serviceId} style={s.itemRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
              {(services ?? []).map((sv) => (
                <TouchableOpacity
                  key={sv.id}
                  style={[s.miniChip, item.serviceId === sv.id && s.miniChipActive]}
                  onPress={() => updateItemService(item.serviceId, sv.id)}
                >
                  <Text style={[s.miniChipText, item.serviceId === sv.id && s.miniChipTextActive]}>{sv.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <BottomSheetTextInput
              value={item.sessionCount}
              onChangeText={(v) => updateItemSessions(item.serviceId, v)}
              keyboardType="number-pad"
              style={s.sessionInput}
            />
            <TouchableOpacity onPress={() => removeItem(item.serviceId)} style={{ padding: spacing[1] }}>
              <Feather name="trash-2" size={16} color={colors.error} />
            </TouchableOpacity>
          </View>
        ))}
        <Button title="Hizmet Ekle" variant="outline" size="sm" onPress={addItem} leftIcon={<Feather name="plus" size={14} color={colors.primary} />} style={{ alignSelf: 'flex-start', marginTop: spacing[2] }} />

        <Text style={s.fieldLabel}>Hangi personel bu paketi kullanabilir?</Text>
        <View style={s.pillRow}>
          <TouchableOpacity style={[s.pill, staffScope === 'ALL' && s.pillActive]} onPress={() => setStaffScope('ALL')}>
            <Text style={[s.pillText, staffScope === 'ALL' && s.pillTextActive]}>Tüm personel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.pill, staffScope === 'SELECTED' && s.pillActive]} onPress={() => setStaffScope('SELECTED')}>
            <Text style={[s.pillText, staffScope === 'SELECTED' && s.pillTextActive]}>Seçili personel</Text>
          </TouchableOpacity>
        </View>
        {staffScope === 'SELECTED' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: spacing[2] }}>
            {(staff ?? []).map((st) => {
              const active = selectedStaffIds.includes(st.id);
              return (
                <TouchableOpacity
                  key={st.id}
                  style={[s.miniChip, active && s.miniChipActive]}
                  onPress={() => setSelectedStaffIds((prev) => active ? prev.filter((id) => id !== st.id) : [...prev, st.id])}
                >
                  <Text style={[s.miniChipText, active && s.miniChipTextActive]}>{st.firstName} {st.lastName}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        <ToggleRow label="Aktif (satışa açık)" value={isActive} onChange={setIsActive} />
        <ToggleRow label="Online satın alınabilir" value={isOnlinePurchasable} onChange={setIsOnlinePurchasable} />
        <ToggleRow label="Gelmeyen randevuda seans düşsün" value={deductOnNoShow} onChange={setDeductOnNoShow} />
        <ToggleRow label="Dondurulabilir" value={isFreezable} onChange={setIsFreezable} />
        <ToggleRow label="Devredilebilir" value={isTransferable} onChange={setIsTransferable} />

        <Button title="Kaydet" onPress={handleSave} loading={saving} fullWidth style={{ marginTop: spacing[4] }} />
        {editing && (
          <Button title="Şablonu Sil" variant="ghost" onPress={handleDelete} fullWidth style={{ marginTop: spacing[2] }} />
        )}
      </AppBottomSheet>
    );
  },
);

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.toggleRow}>
      <Text style={s.toggleLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primaryLight }}
        thumbColor={value ? colors.primary : colors.outline}
      />
    </View>
  );
}

// ─── Satış sheet ─────────────────────────────────────────────────────────────
interface SellPackageSheetProps {
  businessId: string | null;
  templates: PackageTemplate[];
  onSold: () => void;
}

interface ManualCustomerLite { id: string; firstName: string; lastName?: string | null; phone?: string | null }

const SellPackageSheet = forwardRef<GorhomBottomSheet, SellPackageSheetProps>(
  function SellPackageSheet({ businessId, templates, onSold }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [templateId, setTemplateId] = useState<string | null>(null);
    const [customerQuery, setCustomerQuery] = useState('');
    const [pickedCustomer, setPickedCustomer] = useState<ManualCustomerLite | null>(null);
    const [newPhone, setNewPhone] = useState('');
    const [newName, setNewName] = useState('');
    const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>('CASH');
    const [discount, setDiscount] = useState('');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    const { data: customerResults } = useApiQuery<{ customers: ManualCustomerLite[] }>(
      ['pkg-sell-customer-search', businessId, customerQuery],
      `/api/businesses/${businessId}/customers${customerQuery.trim() ? `?search=${encodeURIComponent(customerQuery.trim())}` : ''}`,
      { enabled: !!businessId && customerQuery.trim().length > 1 },
    );

    const selectedTemplate = templates.find((t) => t.id === templateId) ?? null;

    const reset = () => {
      setTemplateId(null); setCustomerQuery(''); setPickedCustomer(null);
      setNewPhone(''); setNewName(''); setPaymentMethod('CASH'); setDiscount(''); setNotes('');
    };

    const handleSell = async () => {
      if (!businessId) return;
      if (!templateId) { Toast.show({ type: 'error', text1: 'Bir paket şablonu seçin' }); return; }
      if (!pickedCustomer && !newPhone.trim()) { Toast.show({ type: 'error', text1: 'Müşteri seçin veya telefon girin' }); return; }
      if (!pickedCustomer && !newName.trim()) { Toast.show({ type: 'error', text1: 'Yeni müşteri için isim girin' }); return; }
      setSaving(true);
      try {
        const body: Record<string, unknown> = {
          templateId,
          paymentMethod,
          discount: discount.trim() ? Math.round(parseFloat(discount.replace(',', '.')) * 100) : undefined,
          notes: notes.trim() || undefined,
        };
        if (pickedCustomer) {
          body.manualCustomerId = pickedCustomer.id;
        } else {
          body.phone = newPhone.trim();
          body.customerName = newName.trim();
        }
        await api.post(`/api/businesses/${businessId}/packages/sales`, body);
        Toast.show({ type: 'success', text1: 'Paket satıldı' });
        sheetRef.current?.close();
        reset();
        onSold();
      } catch (e: any) {
        Toast.show({ type: 'error', text1: 'Satış başarısız', text2: apiErrorMessage(e, 'Satış başarısız') });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title="Yeni Paket Satışı"
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.fieldLabel}>Paket şablonu</Text>
        {templates.length === 0 ? (
          <Text style={s.hint}>Önce Şablonlar sekmesinden aktif bir paket oluştur.</Text>
        ) : (
          <View style={{ gap: spacing[2] }}>
            {templates.map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[s.templatePick, templateId === t.id && s.templatePickActive]}
                onPress={() => setTemplateId(t.id)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.templatePickTitle}>{t.name}</Text>
                  <Text style={s.templatePickMeta}>
                    {t.items.map((i) => `${i.sessionCount}x ${i.service?.name ?? ''}`).join(', ')}
                  </Text>
                </View>
                <Text style={s.templatePickPrice}>{money(t.salePrice)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text style={s.fieldLabel}>Müşteri</Text>
        {pickedCustomer ? (
          <View style={s.pickedCustomer}>
            <Text style={s.pickedCustomerText}>{pickedCustomer.firstName} {pickedCustomer.lastName ?? ''}</Text>
            <TouchableOpacity onPress={() => setPickedCustomer(null)}>
              <Feather name="x" size={16} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Input
              placeholder="Mevcut müşteri ara (isim veya telefon)"
              value={customerQuery}
              onChangeText={setCustomerQuery}
              inputComponent={BottomSheetTextInput}
            />
            {(customerResults?.customers ?? []).length > 0 && (
              <View style={s.searchResults}>
                {(customerResults?.customers ?? []).slice(0, 5).map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={s.searchResultRow}
                    onPress={() => { setPickedCustomer(c); setCustomerQuery(''); }}
                  >
                    <Text style={s.searchResultText}>{c.firstName} {c.lastName ?? ''} · {c.phone ?? '—'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <Text style={s.hintSmall}>Bulamadın mı? Yeni müşteri bilgilerini gir:</Text>
            <Input
              label="Yeni müşteri adı"
              value={newName}
              onChangeText={setNewName}
              placeholder="Ad Soyad"
              inputComponent={BottomSheetTextInput}
            />
            <Input
              label="Telefon"
              value={newPhone}
              onChangeText={setNewPhone}
              placeholder="+90 5XX XXX XX XX"
              keyboardType="phone-pad"
              inputComponent={BottomSheetTextInput}
            />
          </>
        )}

        <Text style={s.fieldLabel}>Ödeme yöntemi</Text>
        <View style={s.pillRow}>
          {PAYMENT_METHODS.map((pm) => (
            <TouchableOpacity key={pm} style={[s.pill, paymentMethod === pm && s.pillActive]} onPress={() => setPaymentMethod(pm)}>
              <Text style={[s.pillText, paymentMethod === pm && s.pillTextActive]}>{PAYMENT_LABEL[pm]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Input
          label="İndirim (₺, isteğe bağlı)"
          value={discount}
          onChangeText={setDiscount}
          keyboardType="decimal-pad"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Not (isteğe bağlı)"
          value={notes}
          onChangeText={setNotes}
          multiline
          inputComponent={BottomSheetTextInput}
        />

        {selectedTemplate && (
          <View style={s.totalRow}>
            <Text style={s.totalLabel}>Toplam</Text>
            <Text style={s.totalValue}>
              {money(Math.max(0, selectedTemplate.salePrice - (discount.trim() ? Math.round(parseFloat(discount.replace(',', '.')) * 100) : 0)))}
            </Text>
          </View>
        )}

        <Button title="Satışı Tamamla" onPress={handleSell} loading={saving} fullWidth style={{ marginTop: spacing[4] }} />
      </AppBottomSheet>
    );
  },
);

// ─── Paket detay modal ───────────────────────────────────────────────────────
function PackageDetailModal({
  businessId, packageId, onClose, onChanged,
}: {
  businessId: string | null;
  packageId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const [adjustingItemId, setAdjustingItemId] = useState<string | null>(null);
  const [actionSheetOpen, setActionSheetOpen] = useState(false);

  const { data: detail, isLoading } = useApiQuery<CustomerPackageDetail>(
    ['pkg-detail', businessId, packageId],
    `/api/businesses/${businessId}/packages/customer-packages/${packageId}`,
    { enabled: !!businessId && !!packageId },
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['pkg-detail', businessId, packageId] });
    onChanged();
  };

  if (!packageId) return null;
  const meta = detail ? STATUS_META[detail.status] : null;

  return (
    <Modal visible={!!packageId} transparent animationType="slide" onRequestClose={onClose}>
      <View style={m.overlay}>
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={m.sheet}>
          <View style={m.handleBar} />
          {isLoading || !detail ? <LoadingSpinner /> : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={m.headRow}>
                <View style={{ flex: 1 }}>
                  <Text style={m.title}>{detail.nameSnapshot}</Text>
                  <Text style={m.subtitle}>{customerLabel(detail)}</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={{ padding: spacing[1] }}>
                  <Feather name="x" size={20} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>

              <View style={[s.badge, { backgroundColor: meta!.color + '18', alignSelf: 'flex-start', marginBottom: spacing[3] }]}>
                <Text style={[s.badgeText, { color: meta!.color }]}>{meta!.label}</Text>
              </View>

              <Text style={m.metaLine}>
                {format(new Date(detail.startsAt), 'd MMM yyyy', { locale: tr })} – {format(new Date(detail.endsAt), 'd MMM yyyy', { locale: tr })}
              </Text>
              <Text style={m.metaLine}>
                {money(detail.priceSnapshot - detail.discount)} · {PAYMENT_LABEL[detail.paymentMethod]}
                {detail.soldByStaff ? ` · ${detail.soldByStaff.firstName} tarafından satıldı` : ''}
              </Text>

              <Text style={m.sectionTitle}>Seanslar</Text>
              {detail.items.map((item) => {
                const remaining = item.totalSessions - item.reservedSessions - item.usedSessions;
                return (
                  <View key={item.id} style={m.itemCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={m.itemName}>{item.serviceName}</Text>
                      <Text style={m.itemMeta}>
                        {remaining} kaldı · {item.usedSessions} kullanıldı{item.reservedSessions > 0 ? ` · ${item.reservedSessions} rezerve` : ''} / {item.totalSessions} toplam
                      </Text>
                    </View>
                    <TouchableOpacity style={m.adjustBtn} onPress={() => setAdjustingItemId(item.id)}>
                      <Text style={m.adjustBtnText}>Düzelt</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}

              <Text style={m.sectionTitle}>Hareket Geçmişi</Text>
              {detail.ledgerEntries.length === 0 ? (
                <Text style={s.hint}>Henüz hareket yok.</Text>
              ) : (
                [...detail.ledgerEntries].reverse().map((entry) => (
                  <LedgerRow key={entry.id} entry={entry} />
                ))
              )}

              <Button
                title="Aksiyonlar"
                variant="outline"
                fullWidth
                onPress={() => setActionSheetOpen(true)}
                style={{ marginTop: spacing[4], marginBottom: spacing[6] }}
                leftIcon={<Feather name="sliders" size={16} color={colors.primary} />}
              />
            </ScrollView>
          )}
        </View>
      </View>

      {detail && (
        <AdjustModal
          businessId={businessId}
          packageId={detail.id}
          item={detail.items.find((i) => i.id === adjustingItemId) ?? null}
          onClose={() => setAdjustingItemId(null)}
          onDone={refresh}
        />
      )}
      {detail && (
        <ActionModal
          businessId={businessId}
          packageId={detail.id}
          visible={actionSheetOpen}
          onClose={() => setActionSheetOpen(false)}
          onDone={() => { setActionSheetOpen(false); refresh(); }}
        />
      )}
    </Modal>
  );
}

function LedgerRow({ entry }: { entry: PackageLedgerEntry }) {
  const positive = entry.delta > 0;
  return (
    <View style={m.ledgerRow}>
      <View style={[m.ledgerDot, { backgroundColor: positive ? colors.success : entry.delta < 0 ? colors.error : colors.border }]} />
      <View style={{ flex: 1 }}>
        <Text style={m.ledgerType}>{LEDGER_LABEL[entry.type]}</Text>
        <Text style={m.ledgerMeta}>
          {format(new Date(entry.createdAt), 'd MMM yyyy HH:mm', { locale: tr })}
          {entry.actorStaff ? ` · ${entry.actorStaff.firstName} ${entry.actorStaff.lastName}` : ''}
        </Text>
        {entry.reason ? <Text style={m.ledgerReason}>{entry.reason}</Text> : null}
      </View>
      {entry.delta !== 0 && (
        <Text style={[m.ledgerDelta, { color: positive ? colors.success : colors.error }]}>
          {positive ? '+' : ''}{entry.delta}
        </Text>
      )}
    </View>
  );
}

// ─── Seans düzeltme modal ────────────────────────────────────────────────────
function AdjustModal({
  businessId, packageId, item, onClose, onDone,
}: {
  businessId: string | null;
  packageId: string;
  item: { id: string; serviceName: string } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setDirection('DEBIT'); setReason(''); }, [item?.id]);

  if (!item) return null;

  const submit = async () => {
    if (!businessId) return;
    if (!reason.trim()) { Toast.show({ type: 'error', text1: 'Bir açıklama gir' }); return; }
    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/packages/customer-packages/${packageId}/adjustments`, {
        itemId: item.id, direction, reason: reason.trim(),
      });
      Toast.show({ type: 'success', text1: 'Düzeltme kaydedildi' });
      onClose();
      onDone();
    } catch (e: any) {
      Toast.show({ type: 'error', text1: 'İşlem başarısız', text2: apiErrorMessage(e, 'İşlem başarısız') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!item} transparent animationType="fade" onRequestClose={onClose}>
      <View style={m.centerOverlay}>
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={m.centerCard}>
          <Text style={m.title}>{item.serviceName} — Seans Düzelt</Text>
          <View style={s.pillRow}>
            <TouchableOpacity style={[s.pill, direction === 'DEBIT' && s.pillActive]} onPress={() => setDirection('DEBIT')}>
              <Text style={[s.pillText, direction === 'DEBIT' && s.pillTextActive]}>1 Seans Düş</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.pill, direction === 'CREDIT' && s.pillActive]} onPress={() => setDirection('CREDIT')}>
              <Text style={[s.pillText, direction === 'CREDIT' && s.pillTextActive]}>1 Seans İade Et</Text>
            </TouchableOpacity>
          </View>
          <Input label="Açıklama" value={reason} onChangeText={setReason} placeholder="Telefonla kullanılan seans düzeltmesi" multiline />
          <View style={{ flexDirection: 'row', gap: spacing[3] }}>
            <Button title="Vazgeç" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={submit} loading={saving} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─── Aksiyon modal (dondur/uzat/iptal/iade) ──────────────────────────────────
function ActionModal({
  businessId, packageId, visible, onClose, onDone,
}: {
  businessId: string | null;
  packageId: string;
  visible: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<CustomerPackageAction | null>(null);
  const [extensionDays, setExtensionDays] = useState('30');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!visible) { setPicked(null); setReason(''); setExtensionDays('30'); } }, [visible]);

  const submit = async () => {
    if (!businessId || !picked) return;
    if (!reason.trim()) { Toast.show({ type: 'error', text1: 'Bir açıklama gir' }); return; }
    if (picked === 'EXTEND' && (!parseInt(extensionDays, 10) || parseInt(extensionDays, 10) < 1)) {
      Toast.show({ type: 'error', text1: 'Geçerli bir gün sayısı gir' }); return;
    }
    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/packages/customer-packages/${packageId}/actions`, {
        action: picked,
        reason: reason.trim(),
        extensionDays: picked === 'EXTEND' ? parseInt(extensionDays, 10) : undefined,
      });
      Toast.show({ type: 'success', text1: 'İşlem tamamlandı' });
      onDone();
    } catch (e: any) {
      Toast.show({ type: 'error', text1: 'İşlem başarısız', text2: apiErrorMessage(e, 'İşlem başarısız') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={m.centerOverlay}>
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={m.centerCard}>
          {!picked ? (
            <>
              <Text style={m.title}>Aksiyon Seç</Text>
              <View style={{ gap: spacing[2] }}>
                {ACTION_META.map((a) => (
                  <TouchableOpacity key={a.action} style={m.actionOption} onPress={() => setPicked(a.action)}>
                    <Feather name={a.icon} size={18} color={a.danger ? colors.error : colors.primary} />
                    <Text style={[m.actionOptionText, a.danger && { color: colors.error }]}>{a.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Button title="Kapat" variant="ghost" onPress={onClose} fullWidth />
            </>
          ) : (
            <>
              <Text style={m.title}>{ACTION_META.find((a) => a.action === picked)?.label}</Text>
              {picked === 'EXTEND' && (
                <Input label="Kaç gün uzatılsın?" value={extensionDays} onChangeText={setExtensionDays} keyboardType="number-pad" />
              )}
              <Input label="Açıklama" value={reason} onChangeText={setReason} placeholder="İşletme kaynaklı telafi" multiline />
              <View style={{ flexDirection: 'row', gap: spacing[3] }}>
                <Button title="Geri" variant="ghost" onPress={() => setPicked(null)} style={{ flex: 1 }} />
                <Button title="Onayla" onPress={submit} loading={saving} style={{ flex: 1 }} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  segmentRow: { flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], paddingVertical: spacing[3] },
  segment: { flex: 1, paddingVertical: 10, borderRadius: radius.full, alignItems: 'center', backgroundColor: colors.surfaceContainerLowest, borderWidth: 1, borderColor: colors.border },
  segmentActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textSecondary },
  segmentTextActive: { color: colors.white },
  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  cardMeta: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  itemLine: { fontSize: fontSize.xs, color: colors.textTertiary },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing[2], marginTop: spacing[2] },
  price: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any, color: colors.primary },
  listPrice: { fontSize: fontSize.xs, color: colors.textTertiary, textDecorationLine: 'line-through' },
  salesMeta: { fontSize: 11, color: colors.textTertiary },
  badge: { paddingHorizontal: spacing[2], paddingVertical: 3, borderRadius: radius.full },
  badgeText: { fontSize: 11, fontWeight: fontWeight.semibold as any },

  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.lg, marginHorizontal: spacing[4], paddingHorizontal: spacing[3], height: 44, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  filterStrip: { paddingHorizontal: spacing[4], marginTop: spacing[3], maxHeight: 40 },
  chip: { paddingHorizontal: spacing[3], height: 32, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, marginRight: spacing[2] },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium as any },
  chipTextActive: { color: colors.white },

  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  hint: { fontSize: fontSize.xs, color: colors.textTertiary },
  hintSmall: { fontSize: 11, color: colors.textTertiary, marginTop: spacing[2], marginBottom: spacing[1] },

  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginBottom: spacing[2] },
  miniChip: { paddingHorizontal: spacing[3], height: 34, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, marginRight: spacing[2], backgroundColor: colors.surfaceContainerLowest },
  miniChipActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  miniChipText: { fontSize: fontSize.xs, color: colors.textSecondary },
  miniChipTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },
  sessionInput: { width: 56, height: 34, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, textAlign: 'center', fontSize: fontSize.sm, color: colors.textPrimary },

  pillRow: { flexDirection: 'row', gap: spacing[2] },
  pill: { flex: 1, paddingVertical: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surfaceContainerLowest },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium as any },
  pillTextActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },

  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing[2] },
  toggleLabel: { fontSize: fontSize.sm, color: colors.textPrimary, flex: 1, marginRight: spacing[2] },

  templatePick: { flexDirection: 'row', alignItems: 'center', padding: spacing[3], borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  templatePickActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  templatePickTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  templatePickMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  templatePickPrice: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: colors.primary },

  pickedCustomer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.primaryLight + '30', borderWidth: 1, borderColor: colors.primary },
  pickedCustomerText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.primary },
  searchResults: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[1], overflow: 'hidden' },
  searchResultRow: { padding: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '60' },
  searchResultText: { fontSize: fontSize.sm, color: colors.textPrimary },

  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing[4], padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.surfaceContainerLowest },
  totalLabel: { fontSize: fontSize.sm, color: colors.textSecondary },
  totalValue: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.primary },
});

const m = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  centerOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[5] },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing[5], paddingBottom: spacing[8], maxHeight: '90%' },
  centerCard: { width: '100%', backgroundColor: colors.white, borderRadius: radius.xl, padding: spacing[5], gap: spacing[3] },
  handleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border + '88', alignSelf: 'center', marginBottom: spacing[4] },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3], marginBottom: spacing[2] },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  subtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  metaLine: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  sectionTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },

  itemCard: { flexDirection: 'row', alignItems: 'center', padding: spacing[3], borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, marginBottom: spacing[2] },
  itemName: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  itemMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  adjustBtn: { paddingHorizontal: spacing[3], paddingVertical: 7, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border },
  adjustBtnText: { fontSize: 11, fontWeight: fontWeight.semibold as any, color: colors.textSecondary },

  ledgerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2], paddingVertical: spacing[2], borderTopWidth: 1, borderTopColor: colors.border + '40' },
  ledgerDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  ledgerType: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium as any },
  ledgerMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  ledgerReason: { fontSize: 11, color: colors.textSecondary, marginTop: 2, fontStyle: 'italic' },
  ledgerDelta: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any },

  actionOption: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3], borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  actionOptionText: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textPrimary },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(PaketlerScreen, {
  any: [PERM.PACKAGES_TEMPLATES_MANAGE, PERM.PACKAGES_SELL, PERM.PACKAGES_ADJUST],
  title: 'Paketler',
});
