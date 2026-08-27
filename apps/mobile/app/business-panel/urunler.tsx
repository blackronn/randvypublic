import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type GorhomBottomSheet from '@gorhom/bottom-sheet';
import { BottomSheetTextInput, TouchableOpacity as SheetTouchable } from '@gorhom/bottom-sheet';
import {
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { getDateFnsLocale } from '@/i18n';
import { api } from '@/services/api';
import { Button, Card, EmptyState, Input, LoadingSpinner, ScreenHeader } from '@/components/ui';
import { AppBottomSheet } from '@/components/ui/BottomSheet';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { getApiError } from '@/utils/api-error';
import type {
  ManualStockMovementType,
  PanelProduct,
  PanelService,
  PanelStockMovement,
  ProductReport,
  ServiceProductUsage,
  StockMovementType,
} from '@/types/business-panel';
import { withPermission } from '@/components/PermissionGate';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';

// ─── Para ────────────────────────────────────────────────────────────────────
// Sunucu ürün tutarlarını KURUŞ tutar. Ekranda TL gösterilir, gönderirken
// 100 ile çarpılır. İki yön de tek yerden geçsin diye ayrı yardımcılar.

function money(kurus: number): string {
  return `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/** Ekrandaki TL metnini sunucunun beklediği kuruşa çevirir. */
function tlToKurus(input: string): number {
  const parsed = parseFloat(input.replace(',', '.'));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

/** Kuruşu forma yazılabilir TL metnine çevirir. */
function kurusToTl(kurus: number): string {
  return kurus ? String(kurus / 100) : '';
}

const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  PURCHASE: 'Alım',
  SALE: 'Satış',
  SALE_RETURN: 'Satış iadesi',
  ADJUSTMENT: 'Sayım düzeltmesi',
  WASTE: 'Fire',
  CONSUMPTION: 'Tüketim',
};

// Satış hareketleri adisyondan doğar; kullanıcıya seçenek olarak gösterilmez.
const MANUAL_MOVEMENTS: { type: ManualStockMovementType; label: string; hint: string }[] = [
  { type: 'PURCHASE', label: 'Alım', hint: 'Stoğa giriş yapar. Miktar her zaman artı yazılır.' },
  { type: 'ADJUSTMENT', label: 'Sayım düzeltmesi', hint: 'Fiziki sayım farkı. Eksiltmek için başına - koy.' },
  { type: 'WASTE', label: 'Fire', hint: 'Bozulan/kırılan ürün. Stoktan düşer.' },
  { type: 'CONSUMPTION', label: 'Tüketim', hint: 'Hizmet dışı kullanım. Stoktan düşer.' },
];

type Tab = 'products' | 'movements' | 'report';

function isCritical(product: PanelProduct): boolean {
  return product.stockQuantity <= product.criticalLevel;
}

/**
 * Süzülmemiş ürün listesi. Ana liste "kritik" filtresiyle daralabildiği için
 * hareket filtresi ve sarf reçetesi kendi tam listesini okur; aynı anahtar
 * kullanıldığından filtre kapalıyken ek istek atılmaz.
 */
function useAllProducts(businessId: string | null) {
  return useApiQuery<PanelProduct[]>(
    ['products', businessId, false],
    `/api/businesses/${businessId}/products`,
    { enabled: !!businessId },
  );
}

// ─── Ana ekran ───────────────────────────────────────────────────────────────
function UrunlerScreen() {
  const { businessId } = useOwnedBusiness();
  // Urun LISTESI `products.view` ile aciliyor; urun eklemek ayri anahtar.
  const canManageProducts = useMyPermissions().has(PERM.PRODUCTS_MANAGE);
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('products');
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [search, setSearch] = useState('');

  const productSheetRef = useRef<GorhomBottomSheet>(null);
  const movementSheetRef = useRef<GorhomBottomSheet>(null);
  const recipeSheetRef = useRef<GorhomBottomSheet>(null);
  const [editingProduct, setEditingProduct] = useState<PanelProduct | null>(null);
  const [movementProduct, setMovementProduct] = useState<PanelProduct | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  /** Okutulan kod kayitli DEGILSE yeni urun formuna tasinir. */
  const [prefillBarcode, setPrefillBarcode] = useState<string | null>(null);

  /**
   * Listeden okutma akisi: kod kayitliysa urun DUZENLEMEDE acilir (bilgiler
   * otomatik yuklenir), degilse barkod alani dolu YENI urun formu acilir.
   * Kaynak by-barcode ucu — liste filtreli olabilir, sunucu tam gercek.
   */
  const handleScreenScan = async (code: string) => {
    setScannerOpen(false);
    if (!businessId) return;
    try {
      const { data } = await api.get(
        `/api/businesses/${businessId}/products/by-barcode/${encodeURIComponent(code)}`,
      );
      const found = data?.data as PanelProduct | null;
      if (found) {
        Toast.show({ type: 'success', text1: found.name, text2: 'Ürün bulundu, düzenlemeye açıldı' });
        setPrefillBarcode(null);
        setEditingProduct(found);
        productSheetRef.current?.expand();
        return;
      }
      if (!canManageProducts) {
        Toast.show({ type: 'info', text1: 'Barkod kayıtlı değil', text2: code });
        return;
      }
      Toast.show({ type: 'info', text1: 'Barkod kayıtlı değil', text2: 'Yeni ürün olarak ekleyebilirsin' });
      setEditingProduct(null);
      setPrefillBarcode(code);
      productSheetRef.current?.expand();
    } catch (error) {
      Toast.show({ type: 'error', text1: 'Barkod sorgulanamadı', text2: getApiError(error).message });
    }
  };

  const { data: products, isLoading } = useApiQuery<PanelProduct[]>(
    ['products', businessId, onlyCritical],
    `/api/businesses/${businessId}/products${onlyCritical ? '?critical=true' : ''}`,
    { enabled: !!businessId },
  );

  const filtered = useMemo(() => {
    const list = products ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').toLowerCase().includes(q),
    );
  }, [products, search]);

  const criticalCount = useMemo(
    () => (products ?? []).filter(isCritical).length,
    [products],
  );

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['products', businessId] });
    void qc.invalidateQueries({ queryKey: ['stock-movements', businessId] });
  };

  return (
    <View style={s.root}>
      <ScreenHeader
        title="Ürünler ve Stok"
        right={
          <View style={{ flexDirection: 'row', gap: spacing[4] }}>
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => setScannerOpen(true)}
            >
              <Feather name="camera" size={21} color={colors.primary} />
            </TouchableOpacity>
            {canManageProducts && (
              <TouchableOpacity
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => {
                  setEditingProduct(null);
                  setPrefillBarcode(null);
                  productSheetRef.current?.expand();
                }}
              >
                <Feather name="plus" size={22} color={colors.primary} />
              </TouchableOpacity>
            )}
          </View>
        }
      />

      <View style={s.segmentRow}>
        <SegmentButton label="Ürünler" active={tab === 'products'} onPress={() => setTab('products')} />
        <SegmentButton label="Hareketler" active={tab === 'movements'} onPress={() => setTab('movements')} />
        <SegmentButton label="Rapor" active={tab === 'report'} onPress={() => setTab('report')} />
      </View>

      {tab === 'products' && (
        <View style={{ flex: 1 }}>
          <View style={s.searchBox}>
            <Feather name="search" size={16} color={colors.textTertiary} style={{ marginRight: spacing[2] }} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Ürün adı veya barkod..."
              placeholderTextColor={colors.textTertiary}
              style={s.searchInput}
            />
          </View>

          <View style={s.filterStrip}>
            <FilterChip label="Tümü" active={!onlyCritical} onPress={() => setOnlyCritical(false)} />
            <FilterChip
              label={criticalCount > 0 && !onlyCritical ? `Kritik (${criticalCount})` : 'Kritik seviyede'}
              active={onlyCritical}
              onPress={() => setOnlyCritical(true)}
            />
            <TouchableOpacity style={s.recipeBtn} onPress={() => recipeSheetRef.current?.expand()}>
              <Feather name="clipboard" size={14} color={colors.primary} />
              <Text style={s.recipeBtnText}>Sarf Reçetesi</Text>
            </TouchableOpacity>
          </View>

          {isLoading ? (
            <LoadingSpinner fullScreen />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(p) => p.id}
              contentContainerStyle={s.list}
              ListEmptyComponent={
                <EmptyState
                  title={onlyCritical ? 'Kritik seviyede ürün yok' : 'Henüz ürün yok'}
                  description={
                    onlyCritical
                      ? 'Stoğu kritik seviyenin altına düşen ürün bulunmuyor.'
                      : 'Sattığın ürünleri ve hizmette kullandığın sarf malzemeleri ekle.'
                  }
                />
              }
              renderItem={({ item }) => (
                <ProductCard
                  product={item}
                  onEdit={() => {
                    setEditingProduct(item);
                    productSheetRef.current?.expand();
                  }}
                  onMovement={() => {
                    setMovementProduct(item);
                    movementSheetRef.current?.expand();
                  }}
                />
              )}
            />
          )}
        </View>
      )}

      {tab === 'movements' && <MovementsTab businessId={businessId} />}
      {tab === 'report' && <ReportTab businessId={businessId} />}

      <ProductFormSheet
        ref={productSheetRef}
        businessId={businessId}
        editing={editingProduct}
        initialBarcode={prefillBarcode}
        onFoundExisting={(product) => {
          setPrefillBarcode(null);
          setEditingProduct(product);
        }}
        onSaved={refresh}
      />
      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(code) => void handleScreenScan(code)}
      />
      <MovementFormSheet
        ref={movementSheetRef}
        businessId={businessId}
        product={movementProduct}
        onSaved={refresh}
      />
      <ServiceUsageSheet ref={recipeSheetRef} businessId={businessId} />
    </View>
  );
}

function SegmentButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.segment, active && s.segmentActive]} onPress={onPress}>
      <Text style={[s.segmentText, active && s.segmentTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.chip, active && s.chipActive]} onPress={onPress}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Ürün kartı ──────────────────────────────────────────────────────────────
function ProductCard({
  product, onEdit, onMovement,
}: {
  product: PanelProduct;
  onEdit: () => void;
  onMovement: () => void;
}) {
  const critical = isCritical(product);
  return (
    <Card padding="md" style={s.card}>
      <TouchableOpacity activeOpacity={0.8} onPress={onEdit}>
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{product.name}</Text>
            <Text style={s.cardMeta}>
              {product.barcode ? `${product.barcode} · ` : ''}
              {money(product.salePrice)} satış · {money(product.purchasePrice)} alış · KDV %{product.vatRate}
            </Text>
            <View style={s.tagRow}>
              {product.isConsumable && (
                <View style={s.tag}>
                  <Text style={s.tagText}>Sarf malzeme</Text>
                </View>
              )}
              {!product.isActive && (
                <View style={[s.tag, { backgroundColor: colors.textTertiary + '18' }]}>
                  <Text style={[s.tagText, { color: colors.textTertiary }]}>Pasif</Text>
                </View>
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[s.stockValue, critical && { color: colors.error }]}>
              {product.stockQuantity}
            </Text>
            <Text style={[s.stockUnit, critical && { color: colors.error }]}>{product.unit}</Text>
            {critical && (
              <View style={s.criticalBadge}>
                <Feather name="alert-triangle" size={11} color={colors.error} />
                <Text style={s.criticalText}>Kritik ({product.criticalLevel})</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={s.cardAction} onPress={onMovement}>
        <Feather name="repeat" size={14} color={colors.primary} />
        <Text style={s.cardActionText}>Stok Hareketi Ekle</Text>
      </TouchableOpacity>
    </Card>
  );
}

// ─── Ürün formu ──────────────────────────────────────────────────────────────
interface ProductFormSheetProps {
  businessId: string | null;
  editing: PanelProduct | null;
  /** Listeden okutulan, kayitli olmayan kod — yeni urun formuna tasinir. */
  initialBarcode?: string | null;
  /** Form ici okutmada kod BASKA urune kayitliysa cagirilir; ust taraf duzenlemeye gecer. */
  onFoundExisting?: (product: PanelProduct) => void;
  onSaved: () => void;
}

const ProductFormSheet = forwardRef<GorhomBottomSheet, ProductFormSheetProps>(
  function ProductFormSheet({ businessId, editing, initialBarcode, onFoundExisting, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [name, setName] = useState('');
    const [barcode, setBarcode] = useState('');
    const [unit, setUnit] = useState('adet');
    const [purchasePrice, setPurchasePrice] = useState('');
    const [salePrice, setSalePrice] = useState('');
    const [vatRate, setVatRate] = useState('20');
    const [criticalLevel, setCriticalLevel] = useState('0');
    const [isConsumable, setIsConsumable] = useState(false);
    const [isActive, setIsActive] = useState(true);
    const [openingStock, setOpeningStock] = useState('');
    const [saving, setSaving] = useState(false);
    const [formScannerOpen, setFormScannerOpen] = useState(false);

    // Listeden gelen "kayitli olmayan kod" yalnizca YENI urun formunu doldurur;
    // duzenlemede mevcut barkodun ustune yazilmaz.
    useEffect(() => {
      if (!editing && initialBarcode) setBarcode(initialBarcode);
    }, [initialBarcode, editing]);

    /**
     * Form ici okutma: alani doldurur. Kod baska bir urune kayitliysa alani
     * DOLDURMAZ — sunucu kaydederken zaten P2002 ile reddederdi; kullaniciyi
     * dogrudan o urunun duzenlemesine tasimak iki adim kisaltir.
     */
    const handleFormScan = async (code: string) => {
      setFormScannerOpen(false);
      if (!businessId) return;
      try {
        const { data } = await api.get(
          `/api/businesses/${businessId}/products/by-barcode/${encodeURIComponent(code)}`,
        );
        const found = data?.data as PanelProduct | null;
        if (found && (!editing || found.id !== editing.id)) {
          Toast.show({
            type: 'info',
            text1: `Bu barkod "${found.name}" ürününe kayıtlı`,
            text2: 'O ürünün düzenlemesi açıldı',
          });
          onFoundExisting?.(found);
          return;
        }
        setBarcode(code);
      } catch {
        // Sorgu dusse bile kodu alana yaz; kaydetme aninda sunucu son sozu soyler.
        setBarcode(code);
      }
    };

    useEffect(() => {
      if (editing) {
        setName(editing.name);
        setBarcode(editing.barcode ?? '');
        setUnit(editing.unit);
        setPurchasePrice(kurusToTl(editing.purchasePrice));
        setSalePrice(kurusToTl(editing.salePrice));
        setVatRate(String(editing.vatRate));
        setCriticalLevel(String(editing.criticalLevel));
        setIsConsumable(editing.isConsumable);
        setIsActive(editing.isActive);
        setOpeningStock('');
      } else {
        setName(''); setBarcode(''); setUnit('adet'); setPurchasePrice(''); setSalePrice('');
        setVatRate('20'); setCriticalLevel('0'); setIsConsumable(false); setIsActive(true);
        setOpeningStock('');
      }
    }, [editing]);

    const handleSave = async () => {
      if (!businessId) return;
      if (!name.trim()) {
        Toast.show({ type: 'error', text1: 'Ürün adı gerekli' });
        return;
      }
      const vat = parseInt(vatRate, 10);
      if (Number.isNaN(vat) || vat < 0 || vat > 100) {
        Toast.show({ type: 'error', text1: 'KDV oranı 0 ile 100 arasında olmalı' });
        return;
      }
      const critical = parseInt(criticalLevel, 10);
      if (Number.isNaN(critical) || critical < 0) {
        Toast.show({ type: 'error', text1: 'Kritik seviye 0 veya daha büyük olmalı' });
        return;
      }

      setSaving(true);
      try {
        const body: Record<string, unknown> = {
          name: name.trim(),
          barcode: barcode.trim() || null,
          unit: unit.trim() || 'adet',
          // KURUŞ: sunucu tam sayı bekliyor, ekran TL gösteriyor.
          purchasePrice: tlToKurus(purchasePrice),
          salePrice: tlToKurus(salePrice),
          vatRate: vat,
          criticalLevel: critical,
          isConsumable,
        };
        if (editing) {
          body.isActive = isActive;
          await api.patch(`/api/businesses/${businessId}/products/${editing.id}`, body);
          Toast.show({ type: 'success', text1: 'Ürün güncellendi' });
        } else {
          const opening = parseInt(openingStock, 10);
          if (openingStock.trim() && Number.isNaN(opening)) {
            Toast.show({ type: 'error', text1: 'Açılış stoğu sayı olmalı' });
            setSaving(false);
            return;
          }
          if (openingStock.trim()) body.openingStock = opening;
          await api.post(`/api/businesses/${businessId}/products`, body);
          Toast.show({ type: 'success', text1: 'Ürün eklendi' });
        }
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kayıt başarısız', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={editing ? 'Ürünü Düzenle' : 'Yeni Ürün'}
        snapPoints={['92%']}
        dismissKeyboardOnBlankTap
      >
        <Input
          label="Ürün adı"
          value={name}
          onChangeText={setName}
          placeholder="Şampuan 500ml"
          inputComponent={BottomSheetTextInput}
        />
        <View style={s.formRow}>
          <View style={{ flex: 2, flexDirection: 'row', alignItems: 'flex-end', gap: spacing[2] }}>
            <View style={{ flex: 1 }}>
              <Input
                label="Barkod (isteğe bağlı)"
                value={barcode}
                onChangeText={setBarcode}
                inputComponent={BottomSheetTextInput}
              />
            </View>
            <TouchableOpacity
              onPress={() => setFormScannerOpen(true)}
              style={{
                height: 48, width: 48, borderRadius: radius.md, borderWidth: 1,
                borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
                marginBottom: 1,
              }}
              accessibilityLabel="Barkodu kamerayla okut"
            >
              <Feather name="camera" size={20} color={colors.primary} />
            </TouchableOpacity>
            <BarcodeScannerModal
              visible={formScannerOpen}
              onClose={() => setFormScannerOpen(false)}
              onScanned={(code) => void handleFormScan(code)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Birim"
              value={unit}
              onChangeText={setUnit}
              placeholder="adet"
              inputComponent={BottomSheetTextInput}
            />
          </View>
        </View>
        <View style={s.formRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Alış fiyatı (₺)"
              value={purchasePrice}
              onChangeText={setPurchasePrice}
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
        <View style={s.formRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="KDV (%)"
              value={vatRate}
              onChangeText={setVatRate}
              keyboardType="number-pad"
              inputComponent={BottomSheetTextInput}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Kritik seviye"
              value={criticalLevel}
              onChangeText={setCriticalLevel}
              keyboardType="number-pad"
              inputComponent={BottomSheetTextInput}
            />
          </View>
        </View>
        <Text style={s.hint}>
          Stok kritik seviyeye veya altına düşünce ürün listede uyarı rengiyle görünür.
        </Text>

        <View style={s.toggleRow}>
          <View style={{ flex: 1, marginRight: spacing[2] }}>
            <Text style={s.toggleLabel}>Sarf malzeme</Text>
            <Text style={s.hint}>
              Açıksa adisyonda kalem olarak görünmez, yalnızca hizmet sırasında stoktan düşer.
            </Text>
          </View>
          <Switch
            value={isConsumable}
            onValueChange={setIsConsumable}
            trackColor={{ false: colors.border, true: colors.primaryLight }}
            thumbColor={isConsumable ? colors.primary : colors.outline}
          />
        </View>

        {editing ? (
          <View style={s.toggleRow}>
            <Text style={s.toggleLabel}>Aktif</Text>
            <Switch
              value={isActive}
              onValueChange={setIsActive}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={isActive ? colors.primary : colors.outline}
            />
          </View>
        ) : (
          <>
            <Input
              label="Açılış stoğu (isteğe bağlı)"
              value={openingStock}
              onChangeText={setOpeningStock}
              keyboardType="numbers-and-punctuation"
              placeholder="0"
              inputComponent={BottomSheetTextInput}
            />
            <Text style={s.hint}>
              Yalnızca ekleme sırasında girilir. Sayım düzeltmesi hareketi olarak defterine yazılır.
            </Text>
          </>
        )}

        <Button
          title="Kaydet"
          onPress={handleSave}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

// ─── Stok hareketi formu ─────────────────────────────────────────────────────
interface MovementFormSheetProps {
  businessId: string | null;
  product: PanelProduct | null;
  onSaved: () => void;
}

const MovementFormSheet = forwardRef<GorhomBottomSheet, MovementFormSheetProps>(
  function MovementFormSheet({ businessId, product, onSaved }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const [type, setType] = useState<ManualStockMovementType>('PURCHASE');
    const [quantity, setQuantity] = useState('');
    const [unitCost, setUnitCost] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
      setType('PURCHASE');
      setQuantity('');
      setUnitCost(product ? kurusToTl(product.purchasePrice) : '');
      setReason('');
    }, [product]);

    const selectedMeta = MANUAL_MOVEMENTS.find((m) => m.type === type)!;

    const handleSave = async () => {
      if (!businessId || !product) return;
      const qty = parseInt(quantity, 10);
      if (Number.isNaN(qty) || qty === 0) {
        Toast.show({ type: 'error', text1: 'Miktar sıfırdan farklı olmalı' });
        return;
      }
      setSaving(true);
      try {
        await api.post(`/api/businesses/${businessId}/products/${product.id}/movements`, {
          type,
          quantity: qty,
          // KURUŞ: birim maliyet ekranda TL girilir.
          unitCost: unitCost.trim() ? tlToKurus(unitCost) : null,
          reason: reason.trim() || null,
        });
        Toast.show({ type: 'success', text1: 'Stok hareketi kaydedildi' });
        sheetRef.current?.close();
        onSaved();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Hareket kaydedilemedi', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title={product ? `${product.name} — Stok Hareketi` : 'Stok Hareketi'}
        snapPoints={['80%']}
        dismissKeyboardOnBlankTap
      >
        {product && (
          <Text style={s.hint}>
            Şu anki stok: {product.stockQuantity} {product.unit}
          </Text>
        )}

        <Text style={s.fieldLabel}>Hareket türü</Text>
        <View style={s.wrapRow}>
          {MANUAL_MOVEMENTS.map((meta) => (
            <SheetTouchable
              key={meta.type}
              style={[s.pill, type === meta.type && s.pillActive]}
              onPress={() => setType(meta.type)}
            >
              <Text style={[s.pillText, type === meta.type && s.pillTextActive]}>{meta.label}</Text>
            </SheetTouchable>
          ))}
        </View>
        <Text style={s.hint}>{selectedMeta.hint}</Text>

        <Input
          label="Miktar"
          value={quantity}
          onChangeText={setQuantity}
          keyboardType={type === 'ADJUSTMENT' ? 'numbers-and-punctuation' : 'number-pad'}
          placeholder={type === 'ADJUSTMENT' ? 'Örn: -3' : 'Örn: 10'}
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Birim maliyet (₺, isteğe bağlı)"
          value={unitCost}
          onChangeText={setUnitCost}
          keyboardType="decimal-pad"
          inputComponent={BottomSheetTextInput}
        />
        <Input
          label="Açıklama (isteğe bağlı)"
          value={reason}
          onChangeText={setReason}
          placeholder="Tedarikçi teslimatı"
          multiline
          inputComponent={BottomSheetTextInput}
        />

        <Button
          title="Kaydet"
          onPress={handleSave}
          loading={saving}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

// ─── Hareket defteri ─────────────────────────────────────────────────────────
function MovementsTab({ businessId }: { businessId: string | null }) {
  const locale = getDateFnsLocale();
  const [productId, setProductId] = useState<string | null>(null);
  const { data: products } = useAllProducts(businessId);

  const url = `/api/businesses/${businessId}/products/movements?limit=200${productId ? `&productId=${productId}` : ''}`;
  const { data: movements, isLoading } = useApiQuery<PanelStockMovement[]>(
    ['stock-movements', businessId, productId],
    url,
    { enabled: !!businessId },
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterScroll}>
        <FilterChip label="Tüm ürünler" active={!productId} onPress={() => setProductId(null)} />
        {(products ?? []).map((p) => (
          <FilterChip
            key={p.id}
            label={p.name}
            active={productId === p.id}
            onPress={() => setProductId(p.id)}
          />
        ))}
      </ScrollView>

      {isLoading ? (
        <LoadingSpinner fullScreen />
      ) : (
        <FlatList
          data={movements ?? []}
          keyExtractor={(m) => m.id}
          contentContainerStyle={s.list}
          ListEmptyComponent={
            <EmptyState
              title="Hareket yok"
              description="Alım, sayım düzeltmesi ve fire kayıtları burada listelenir."
            />
          }
          renderItem={({ item }) => {
            const incoming = item.quantity > 0;
            return (
              <View style={s.movementRow}>
                <View
                  style={[
                    s.movementDot,
                    { backgroundColor: incoming ? colors.success : colors.error },
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <Text style={s.movementTitle}>
                    {MOVEMENT_LABEL[item.type]}
                    {item.product ? ` · ${item.product.name}` : ''}
                  </Text>
                  <Text style={s.movementMeta}>
                    {format(new Date(item.createdAt), 'd MMM yyyy HH:mm', { locale })}
                    {item.unitCost ? ` · birim ${money(item.unitCost)}` : ''}
                  </Text>
                  {item.reason ? <Text style={s.movementReason}>{item.reason}</Text> : null}
                </View>
                <Text style={[s.movementDelta, { color: incoming ? colors.success : colors.error }]}>
                  {incoming ? '+' : ''}{item.quantity}
                </Text>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

// ─── Ürün raporu ─────────────────────────────────────────────────────────────
function ReportTab({ businessId }: { businessId: string | null }) {
  const locale = getDateFnsLocale();
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [to, setTo] = useState(now);
  const [showFrom, setShowFrom] = useState(false);
  const [showTo, setShowTo] = useState(false);

  const fromKey = format(from, 'yyyy-MM-dd');
  const toKey = format(to, 'yyyy-MM-dd');

  const { data: report, isLoading } = useApiQuery<ProductReport>(
    ['product-report', businessId, fromKey, toKey],
    `/api/businesses/${businessId}/products/report?from=${fromKey}&to=${toKey}`,
    { enabled: !!businessId },
  );

  const summary = report?.summary;
  // Sunucu özet marjını göndermiyor; ciro sıfırken bölme yapılmaz.
  const marginPct = summary && summary.revenue > 0
    ? Math.round((summary.profit / summary.revenue) * 100)
    : 0;

  return (
    <ScrollView contentContainerStyle={s.list}>
      <View style={s.formRow}>
        <TouchableOpacity style={s.dateBtn} onPress={() => setShowFrom(true)}>
          <Feather name="calendar" size={14} color={colors.primary} />
          <Text style={s.dateBtnText}>{format(from, 'd MMM yyyy', { locale })}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.dateBtn} onPress={() => setShowTo(true)}>
          <Feather name="calendar" size={14} color={colors.primary} />
          <Text style={s.dateBtnText}>{format(to, 'd MMM yyyy', { locale })}</Text>
        </TouchableOpacity>
      </View>

      <DateField
        visible={showFrom}
        value={from}
        maximumDate={to}
        onChange={(d) => setFrom(d)}
        onClose={() => setShowFrom(false)}
      />
      <DateField
        visible={showTo}
        value={to}
        minimumDate={from}
        onChange={(d) => setTo(d)}
        onClose={() => setShowTo(false)}
      />

      {isLoading ? (
        <LoadingSpinner />
      ) : (
        <>
          <View style={s.summaryGrid}>
            <SummaryTile label="Ciro" value={money(summary?.revenue ?? 0)} />
            <SummaryTile label="Maliyet" value={money(summary?.cost ?? 0)} />
            <SummaryTile
              label="Kâr"
              value={money(summary?.profit ?? 0)}
              tone={(summary?.profit ?? 0) >= 0 ? colors.success : colors.error}
            />
            <SummaryTile
              label="Kâr marjı"
              value={`%${marginPct}`}
              tone={marginPct >= 0 ? colors.success : colors.error}
            />
          </View>

          <Text style={s.fieldLabel}>Ürün kırılımı</Text>
          {(report?.rows ?? []).length === 0 ? (
            <Text style={s.hint}>Bu tarih aralığında ürün satışı yok.</Text>
          ) : (
            (report?.rows ?? []).map((row) => (
              <View key={row.productId} style={s.reportRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.reportName}>{row.name}</Text>
                  <Text style={s.reportMeta}>
                    {row.quantity} adet · maliyet {money(row.cost)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.reportRevenue}>{money(row.revenue)}</Text>
                  <Text style={[s.reportMeta, { color: row.profit >= 0 ? colors.success : colors.error }]}>
                    {money(row.profit)} · %{row.marginPct}
                  </Text>
                </View>
              </View>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={s.summaryTile}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={[s.summaryValue, tone ? { color: tone } : null]}>{value}</Text>
    </View>
  );
}

/** Platformlar arası tarih seçici. iOS'ta satır içi spinner, Android'de sistem penceresi. */
function DateField({
  visible, value, minimumDate, maximumDate, onChange, onClose,
}: {
  visible: boolean;
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (date: Date) => void;
  onClose: () => void;
}) {
  if (!visible) return null;
  if (Platform.OS === 'ios') {
    return (
      <View style={s.pickerBox}>
        <DateTimePicker
          value={value}
          mode="date"
          display="spinner"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(_, d) => { if (d) onChange(d); }}
          style={{ alignSelf: 'stretch' }}
        />
        <TouchableOpacity style={s.pickerDone} onPress={onClose}>
          <Text style={s.pickerDoneText}>Tamam</Text>
        </TouchableOpacity>
      </View>
    );
  }
  return (
    <DateTimePicker
      value={value}
      mode="date"
      display="default"
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      onChange={(_, d) => {
        onClose();
        if (d) onChange(d);
      }}
    />
  );
}

// ─── Hizmet sarf reçetesi ────────────────────────────────────────────────────
interface ServiceUsageSheetProps {
  businessId: string | null;
}

const ServiceUsageSheet = forwardRef<GorhomBottomSheet, ServiceUsageSheetProps>(
  function ServiceUsageSheet({ businessId }, ref) {
    const sheetRef = useRef<GorhomBottomSheet>(null);
    useImperativeHandle(ref, () => sheetRef.current as GorhomBottomSheet);

    const { data: services } = useApiQuery<PanelService[]>(
      ['business-services-manage', businessId],
      `/api/businesses/${businessId}/services/manage`,
      { enabled: !!businessId },
    );
    const { data: products } = useAllProducts(businessId);

    const [serviceId, setServiceId] = useState<string | null>(null);
    const [rows, setRows] = useState<{ productId: string; quantity: string }[]>([]);
    const [saving, setSaving] = useState(false);

    // Kayıt tüm reçeteyi değiştirdiği için mevcut hal geri okunur; aksi halde
    // boş formu kaydetmek sessizce kayıtlı reçeteyi silerdi.
    const { data: existing } = useApiQuery<{ serviceId: string; usages: ServiceProductUsage[] }>(
      ['service-product-usages', businessId, serviceId],
      `/api/businesses/${businessId}/products/service-usages/${serviceId}`,
      { enabled: !!businessId && !!serviceId },
    );

    const consumables = useMemo(
      () => (products ?? []).filter((p) => p.isConsumable && p.isActive),
      [products],
    );

    useEffect(() => {
      setRows(
        existing?.serviceId === serviceId
          ? existing.usages.map((u) => ({ productId: u.productId, quantity: String(u.quantity) }))
          : [],
      );
    }, [existing, serviceId]);

    const toggleProduct = (productId: string) => {
      setRows((prev) =>
        prev.some((r) => r.productId === productId)
          ? prev.filter((r) => r.productId !== productId)
          : [...prev, { productId, quantity: '1' }],
      );
    };

    const handleSave = async () => {
      if (!businessId || !serviceId) {
        Toast.show({ type: 'error', text1: 'Önce bir hizmet seç' });
        return;
      }
      const usages = rows.map((r) => ({ productId: r.productId, quantity: parseInt(r.quantity, 10) || 0 }));
      if (usages.some((u) => u.quantity < 1)) {
        Toast.show({ type: 'error', text1: 'Miktarlar en az 1 olmalı' });
        return;
      }
      setSaving(true);
      try {
        await api.put(`/api/businesses/${businessId}/products/service-usages/${serviceId}`, { usages });
        Toast.show({ type: 'success', text1: 'Sarf reçetesi kaydedildi' });
        sheetRef.current?.close();
      } catch (error) {
        Toast.show({ type: 'error', text1: 'Kaydedilemedi', text2: getApiError(error).message });
      } finally {
        setSaving(false);
      }
    };

    return (
      <AppBottomSheet
        ref={sheetRef}
        title="Hizmet Sarf Reçetesi"
        snapPoints={['85%']}
        dismissKeyboardOnBlankTap
      >
        <Text style={s.hint}>
          Bir hizmet tamamlanınca burada seçilen sarf malzemeler stoktan otomatik düşer.
          Hizmeti seçtiğinde kayıtlı reçetesi yüklenir. Kaydettiğinde reçete bu listeyle
          TAMAMEN değiştirilir; hiçbir malzeme seçmezsen hizmetin reçetesi silinir.
        </Text>

        <Text style={s.fieldLabel}>Hizmet</Text>
        <View style={s.wrapRow}>
          {(services ?? []).map((sv) => (
            <SheetTouchable
              key={sv.id}
              style={[s.pill, serviceId === sv.id && s.pillActive]}
              onPress={() => setServiceId(sv.id)}
            >
              <Text style={[s.pillText, serviceId === sv.id && s.pillTextActive]}>{sv.name}</Text>
            </SheetTouchable>
          ))}
        </View>

        <Text style={s.fieldLabel}>Sarf malzemeler</Text>
        {consumables.length === 0 ? (
          <Text style={s.hint}>
            Henüz sarf malzeme yok. Ürün eklerken “Sarf malzeme” anahtarını aç.
          </Text>
        ) : (
          consumables.map((p) => {
            const row = rows.find((r) => r.productId === p.id);
            return (
              <View key={p.id} style={s.usageRow}>
                <SheetTouchable style={{ flex: 1 }} onPress={() => toggleProduct(p.id)}>
                  <View style={s.usageLabelRow}>
                    <Feather
                      name={row ? 'check-square' : 'square'}
                      size={18}
                      color={row ? colors.primary : colors.textTertiary}
                    />
                    <Text style={s.usageName}>{p.name}</Text>
                  </View>
                </SheetTouchable>
                {row && (
                  <BottomSheetTextInput
                    value={row.quantity}
                    onChangeText={(v) =>
                      setRows((prev) => prev.map((r) => (r.productId === p.id ? { ...r, quantity: v } : r)))
                    }
                    keyboardType="number-pad"
                    style={s.qtyInput}
                  />
                )}
              </View>
            );
          })
        )}

        <Button
          title="Reçeteyi Kaydet"
          onPress={handleSave}
          loading={saving}
          disabled={!serviceId}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      </AppBottomSheet>
    );
  },
);

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  segmentRow: { flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], paddingVertical: spacing[3] },
  segment: { flex: 1, paddingVertical: 10, borderRadius: radius.full, alignItems: 'center', backgroundColor: colors.surfaceContainerLowest, borderWidth: 1, borderColor: colors.border },
  segmentActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  segmentTextActive: { color: colors.white },

  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.lg, marginHorizontal: spacing[4], paddingHorizontal: spacing[3], height: 44, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, paddingVertical: 0 },
  filterStrip: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[2], paddingHorizontal: spacing[4], marginTop: spacing[3] },
  filterScroll: { paddingHorizontal: spacing[4], marginTop: spacing[3], maxHeight: 40 },
  chip: { paddingHorizontal: spacing[3], height: 32, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, marginRight: spacing[2] },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  chipTextActive: { color: colors.white },
  recipeBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing[1], paddingHorizontal: spacing[3], height: 32, borderRadius: radius.full, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight + '30' },
  recipeBtnText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: fontWeight.semibold },

  list: { padding: spacing[4], paddingBottom: spacing[10] },
  card: { marginBottom: spacing[2] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cardMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  tagRow: { flexDirection: 'row', gap: spacing[2], marginTop: spacing[2] },
  tag: { paddingHorizontal: spacing[2], paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.primaryLight + '55' },
  tagText: { fontSize: 11, fontWeight: fontWeight.semibold, color: colors.primary },
  stockValue: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  stockUnit: { fontSize: 11, color: colors.textTertiary },
  criticalBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: spacing[1], paddingHorizontal: spacing[2], paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.errorContainer },
  criticalText: { fontSize: 10, fontWeight: fontWeight.semibold, color: colors.error },
  cardAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.border + '60' },
  cardActionText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },

  formRow: { flexDirection: 'row', gap: spacing[3] },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  hint: { fontSize: 11, color: colors.textTertiary, lineHeight: 16 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  pill: { paddingHorizontal: spacing[3], paddingVertical: 9, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillText: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  pillTextActive: { color: colors.primary, fontWeight: fontWeight.semibold },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing[2] },
  toggleLabel: { fontSize: fontSize.sm, color: colors.textPrimary },

  movementRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2], paddingVertical: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '55' },
  movementDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  movementTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },
  movementMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  movementReason: { fontSize: 11, color: colors.textSecondary, marginTop: 2, fontStyle: 'italic' },
  movementDelta: { fontSize: fontSize.md, fontWeight: fontWeight.bold },

  dateBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], height: 42, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceContainerLowest },
  dateBtnText: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.medium },
  pickerBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, marginTop: spacing[2], overflow: 'hidden', backgroundColor: colors.surfaceContainerLowest },
  pickerDone: { alignItems: 'center', paddingVertical: spacing[3], borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.primary },

  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3], marginTop: spacing[4] },
  summaryTile: { flexGrow: 1, flexBasis: '45%', padding: spacing[3], borderRadius: radius.lg, backgroundColor: colors.surfaceContainerLow, borderWidth: 1, borderColor: colors.border },
  summaryLabel: { fontSize: 11, color: colors.textTertiary },
  summaryValue: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, marginTop: 2 },

  reportRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[3], borderBottomWidth: 1, borderBottomColor: colors.border + '55' },
  reportName: { fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textPrimary },
  reportMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  reportRevenue: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary },

  usageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingVertical: spacing[2] },
  usageLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  usageName: { fontSize: fontSize.sm, color: colors.textPrimary, flex: 1 },
  qtyInput: { width: 56, height: 36, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, textAlign: 'center', fontSize: fontSize.sm, color: colors.textPrimary },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(UrunlerScreen, {
  any: [PERM.PRODUCTS_VIEW],
  title: 'Ürünler ve Stok',
});
