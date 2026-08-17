'use client';
/**
 * İşletme Yönetimi > Ürünler ve Stok
 *
 * Ürün kartları, stok hareketleri, ürün satış raporu ve hizmet-sarf reçetesi.
 * Sunucu tarafı: `/api/businesses/:businessId/products`.
 *
 * Para alanları API'de KURUŞ tutulur: ekranda `money()`, formda
 * `parseAmountToKurus()` kullanılır.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS, type StaffPermission } from '@/lib/permissions';
import { NoPermission } from '@/components/business/NoPermission';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { DatePresetFilter } from '@/components/business/DatePresetFilter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { AlertTriangle, Package, Pencil, Plus, Trash2 } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import { formatIstanbulDate, formatIstanbulTime } from '@/lib/local-date';
import {
  money,
  parseAmountToKurus,
  presetRange,
  type DatePresetKey,
} from '@/lib/panel-finance';
import type {
  BusinessProduct,
  BusinessService,
  ManualStockMovementType,
  ProductReport,
  StockMovement,
  StockMovementType,
} from '@/types';

type Tab = 'products' | 'movements' | 'report' | 'recipe';

// Sekmeler yetkiye bagli: kar marji ile sarf recetesi ayri anahtarlarda.
const TABS: Array<{ key: Tab; label: string; permission: StaffPermission }> = [
  { key: 'products', label: 'Ürünler', permission: PERMISSIONS.PRODUCTS_VIEW },
  { key: 'movements', label: 'Hareket Defteri', permission: PERMISSIONS.PRODUCTS_VIEW },
  { key: 'report', label: 'Ürün Raporu', permission: PERMISSIONS.PRODUCTS_REPORT },
  { key: 'recipe', label: 'Hizmet Sarf Reçetesi', permission: PERMISSIONS.PRODUCTS_MANAGE },
];

const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  PURCHASE: 'Alım',
  SALE: 'Satış',
  SALE_RETURN: 'Satış iadesi',
  ADJUSTMENT: 'Sayım düzeltmesi',
  WASTE: 'Fire',
  CONSUMPTION: 'Tüketim',
};

/** Satış ve satış iadesi adisyondan doğar; elle girilirse sunucu 422 döner. */
const MANUAL_MOVEMENT_TYPES: ManualStockMovementType[] = [
  'PURCHASE',
  'ADJUSTMENT',
  'WASTE',
  'CONSUMPTION',
];

const MOVEMENT_HINT: Record<ManualStockMovementType, string> = {
  PURCHASE: 'Miktar stoğa eklenir.',
  ADJUSTMENT: 'Sayım farkı. Eksi değer girerek stoğu azaltabilirsin.',
  WASTE: 'Miktar stoktan düşer.',
  CONSUMPTION: 'Miktar stoktan düşer.',
};

/** Kuruş değerini form girişine uygun "1250,00" metnine çevirir. */
function kurusToInput(value: number): string {
  return (value / 100).toFixed(2).replace('.', ',');
}

function formatMoment(value: string): string {
  return `${formatIstanbulDate(value, { day: '2-digit', month: '2-digit' })} ${formatIstanbulTime(value)}`;
}

function isCritical(product: BusinessProduct): boolean {
  return product.stockQuantity <= product.criticalLevel;
}

export default function ProductsPage() {
  const { data: business } = useOwnedBusiness();
  const { can, isLoading: permsLoading } = useMyPermissions();
  const businessId = business?.id;

  const canView = can(PERMISSIONS.PRODUCTS_VIEW);
  const canManage = can(PERMISSIONS.PRODUCTS_MANAGE);
  const canStock = can(PERMISSIONS.PRODUCTS_STOCK);
  const tabs = TABS.filter((item) => can(item.permission));

  const [tab, setTab] = useState<Tab>('products');
  // Secili sekme gizlenmisse ilk acik sekmeye dus.
  const activeTab = tabs.some((item) => item.key === tab) ? tab : tabs[0]?.key;

  if (!permsLoading && !canView) return <NoPermission />;

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Ürünler ve Stok"
        subtitle="Ürünleri tanımla, stok hareketlerini işle, kârı gör"
      />

      <div className="mb-5 inline-flex flex-wrap rounded-lg border border-border-soft bg-white p-1">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={cn(
              'px-4 h-9 rounded-md text-sm font-medium transition-colors',
              activeTab === item.key ? 'bg-primary text-white' : 'text-ink-mid hover:bg-surface-low',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!businessId ? (
        <Skeleton className="h-40" />
      ) : activeTab === 'products' ? (
        <ProductsTab businessId={businessId} canManage={canManage} canStock={canStock} />
      ) : activeTab === 'movements' ? (
        <MovementsTab businessId={businessId} />
      ) : activeTab === 'report' ? (
        <ReportTab businessId={businessId} />
      ) : activeTab === 'recipe' ? (
        <RecipeTab businessId={businessId} />
      ) : null}
    </div>
  );
}

// ─── Ürün listesi ────────────────────────────────────────────────────────────

function ProductsTab({
  businessId,
  canManage,
  canStock,
}: {
  businessId: string;
  canManage: boolean;
  canStock: boolean;
}) {
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessProduct | null>(null);
  const [movementTarget, setMovementTarget] = useState<BusinessProduct | null>(null);

  const productsQuery = useQuery({
    queryKey: ['business-products', businessId, onlyCritical],
    queryFn: () =>
      api
        .get<{ data: BusinessProduct[] }>(`/api/businesses/${businessId}/products`, {
          params: onlyCritical ? { critical: true } : undefined,
        })
        .then(unwrap),
  });

  const products = productsQuery.data ?? [];

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (product: BusinessProduct) => {
    setEditing(product);
    setFormOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <FilterChip label="Tümü" active={!onlyCritical} onClick={() => setOnlyCritical(false)} />
          <FilterChip
            label="Kritik seviyede"
            active={onlyCritical}
            onClick={() => setOnlyCritical(true)}
          />
        </div>
        {canManage && (
          <Button size="sm" onClick={openCreate}>
            <Plus size={14} /> Ürün Ekle
          </Button>
        )}
      </div>

      {productsQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : productsQuery.isError ? (
        <PanelErrorBox message="Ürünler yüklenemedi." onRetry={() => void productsQuery.refetch()} />
      ) : products.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Package size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">
            {onlyCritical
              ? 'Kritik seviyenin altına düşen ürün yok.'
              : 'Henüz ürün tanımlanmamış.'}
          </p>
          {!onlyCritical && (
            <Button size="sm" variant="outline" className="mt-4" onClick={openCreate}>
              İlk ürünü ekle
            </Button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {products.map((product) => {
            const critical = isCritical(product);
            return (
              <div key={product.id} className="p-4 flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={cn('font-medium text-sm', !product.isActive && 'text-ink-dim')}>
                      {product.name}
                    </p>
                    {product.isConsumable && <Badge variant="neutral">Sarf malzeme</Badge>}
                    {!product.isActive && <Badge variant="warning">Pasif</Badge>}
                    {critical && (
                      <Badge variant="danger">
                        <AlertTriangle size={12} /> Kritik seviye
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-ink-dim mt-1">
                    Alış {money(product.purchasePrice)} · Satış {money(product.salePrice)} · KDV %
                    {product.vatRate}
                    {product.barcode ? ` · ${product.barcode}` : ''}
                  </p>

                  <p
                    className={cn(
                      'text-xs mt-0.5',
                      critical ? 'font-semibold text-danger' : 'text-ink-mid',
                    )}
                  >
                    Stok: {product.stockQuantity} {product.unit} · Kritik seviye:{' '}
                    {product.criticalLevel} {product.unit}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {canStock && (
                    <Button size="sm" variant="outline" onClick={() => setMovementTarget(product)}>
                      Stok Hareketi
                    </Button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(product)}
                      aria-label="Ürünü düzenle"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ProductFormModal
        open={formOpen}
        businessId={businessId}
        editing={editing}
        onClose={() => setFormOpen(false)}
      />

      {movementTarget && (
        <MovementModal
          businessId={businessId}
          product={movementTarget}
          onClose={() => setMovementTarget(null)}
        />
      )}
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'px-3 h-8 rounded-full text-xs font-medium border transition-colors',
        active
          ? 'bg-primary text-white border-primary'
          : 'bg-white text-ink-mid border-border-soft hover:border-primary/40',
      )}
    >
      {label}
    </button>
  );
}

// ─── Ürün formu ──────────────────────────────────────────────────────────────

interface ProductForm {
  name: string;
  barcode: string;
  unit: string;
  /** ₺ metni — gönderirken `parseAmountToKurus` ile kuruşa çevrilir. */
  purchasePrice: string;
  /** ₺ metni — gönderirken `parseAmountToKurus` ile kuruşa çevrilir. */
  salePrice: string;
  vatRate: string;
  criticalLevel: string;
  isConsumable: boolean;
  isActive: boolean;
  openingStock: string;
}

const EMPTY_PRODUCT_FORM: ProductForm = {
  name: '',
  barcode: '',
  unit: 'adet',
  purchasePrice: '',
  salePrice: '',
  vatRate: '20',
  criticalLevel: '0',
  isConsumable: false,
  isActive: true,
  openingStock: '0',
};

function ProductFormModal({
  open,
  businessId,
  editing,
  onClose,
}: {
  open: boolean;
  businessId: string;
  editing: BusinessProduct | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<ProductForm>(EMPTY_PRODUCT_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm(
      editing
        ? {
            name: editing.name,
            barcode: editing.barcode ?? '',
            unit: editing.unit,
            purchasePrice: kurusToInput(editing.purchasePrice),
            salePrice: kurusToInput(editing.salePrice),
            vatRate: String(editing.vatRate),
            criticalLevel: String(editing.criticalLevel),
            isConsumable: editing.isConsumable,
            isActive: editing.isActive,
            openingStock: '0',
          }
        : EMPTY_PRODUCT_FORM,
    );
  }, [open, editing]);

  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const name = form.name.trim();
    if (!name) {
      setError('Ürün adı zorunludur.');
      return;
    }
    const vatRate = Number.parseInt(form.vatRate, 10);
    if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
      setError('KDV oranı 0 ile 100 arasında olmalıdır.');
      return;
    }
    const criticalLevel = Number.parseInt(form.criticalLevel || '0', 10);
    if (!Number.isFinite(criticalLevel) || criticalLevel < 0) {
      setError('Kritik seviye 0 veya daha büyük bir tam sayı olmalıdır.');
      return;
    }
    const openingStock = Number.parseInt(form.openingStock || '0', 10);
    if (!editing && (!Number.isFinite(openingStock) || Math.abs(openingStock) > 100_000)) {
      setError('Açılış stoğu -100.000 ile 100.000 arasında olmalıdır.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      // Para alanları kuruş gider; ekranda ₺ girildiği için burada çevrilir.
      const payload = {
        name,
        barcode: form.barcode.trim() || null,
        unit: form.unit.trim() || 'adet',
        purchasePrice: parseAmountToKurus(form.purchasePrice),
        salePrice: parseAmountToKurus(form.salePrice),
        vatRate,
        criticalLevel,
        isConsumable: form.isConsumable,
      };

      if (editing) {
        await api.patch(`/api/businesses/${businessId}/products/${editing.id}`, {
          ...payload,
          isActive: form.isActive,
        });
      } else {
        await api.post(`/api/businesses/${businessId}/products`, {
          ...payload,
          openingStock,
        });
      }

      await qc.invalidateQueries({ queryKey: ['business-products', businessId] });
      await qc.invalidateQueries({ queryKey: ['business-stock-movements', businessId] });
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Ürün kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Ürünü Düzenle' : 'Ürün Ekle'} size="md">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Ürün adı"
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            placeholder="Saç bakım kremi"
          />
          <Input
            label="Barkod (isteğe bağlı)"
            value={form.barcode}
            onChange={(event) => set('barcode', event.target.value)}
            placeholder="8690000000000"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Birim"
            value={form.unit}
            onChange={(event) => set('unit', event.target.value)}
            placeholder="adet"
          />
          <Input
            label="Alış fiyatı (₺)"
            inputMode="decimal"
            value={form.purchasePrice}
            onChange={(event) => set('purchasePrice', event.target.value)}
            placeholder="0,00"
          />
          <Input
            label="Satış fiyatı (₺)"
            inputMode="decimal"
            value={form.salePrice}
            onChange={(event) => set('salePrice', event.target.value)}
            placeholder="0,00"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="KDV (%)"
            type="number"
            min={0}
            max={100}
            value={form.vatRate}
            onChange={(event) => set('vatRate', event.target.value)}
          />
          <div>
            <Input
              label="Kritik seviye"
              type="number"
              min={0}
              value={form.criticalLevel}
              onChange={(event) => set('criticalLevel', event.target.value)}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              Stok bu değere inince ürün listede uyarı rengiyle görünür.
            </p>
          </div>
        </div>

        {!editing && (
          <div>
            <Input
              label="Açılış stoğu"
              type="number"
              value={form.openingStock}
              onChange={(event) => set('openingStock', event.target.value)}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              Yalnızca ürün eklenirken girilir; sayım düzeltmesi hareketi olarak yazılır. Sonrasında
              stok yalnızca hareketlerle değişir.
            </p>
          </div>
        )}

        <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
          <label className="flex items-center justify-between gap-3 p-3 text-sm text-ink">
            <span>
              Sarf malzeme (adisyonda satılmaz, hizmette kullanılır)
            </span>
            <input
              type="checkbox"
              checked={form.isConsumable}
              onChange={(event) => set('isConsumable', event.target.checked)}
            />
          </label>
          {editing && (
            <label className="flex items-center justify-between gap-3 p-3 text-sm text-ink">
              <span>Aktif</span>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => set('isActive', event.target.checked)}
              />
            </label>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Vazgeç
          </Button>
          <Button onClick={() => void submit()} loading={saving} className="flex-1">
            {editing ? 'Kaydet' : 'Ekle'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Stok hareketi ───────────────────────────────────────────────────────────

function MovementModal({
  businessId,
  product,
  onClose,
}: {
  businessId: string;
  product: BusinessProduct;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [type, setType] = useState<ManualStockMovementType>('PURCHASE');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState(kurusToInput(product.purchasePrice));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const amount = Number.parseInt(quantity, 10);
    if (!Number.isFinite(amount) || amount === 0) {
      setError('Miktar sıfır olamaz.');
      return;
    }
    if (Math.abs(amount) > 100_000) {
      setError('Miktar -100.000 ile 100.000 arasında olmalıdır.');
      return;
    }
    if (type !== 'ADJUSTMENT' && amount < 0) {
      setError('Bu hareket türünde miktar eksi olamaz; yönü sunucu belirler.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      // `unitCost` kuruş bekler; alan ₺ olarak dolduruluyor.
      const cost = parseAmountToKurus(unitCost);
      await api.post(`/api/businesses/${businessId}/products/${product.id}/movements`, {
        type,
        quantity: amount,
        unitCost: cost > 0 ? cost : null,
        reason: reason.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: ['business-products', businessId] });
      await qc.invalidateQueries({ queryKey: ['business-stock-movements', businessId] });
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Stok hareketi kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`${product.name} · Stok Hareketi`} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-ink-dim">
          Mevcut stok: <strong className="text-ink">{product.stockQuantity} {product.unit}</strong>
        </p>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Hareket türü</label>
          <div className="grid grid-cols-2 gap-2">
            {MANUAL_MOVEMENT_TYPES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setType(item)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  type === item
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                )}
              >
                {MOVEMENT_LABEL[item]}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-dim mt-1.5">{MOVEMENT_HINT[type]}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label={`Miktar (${product.unit})`}
            type="number"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
          <Input
            label="Birim maliyet (₺)"
            inputMode="decimal"
            value={unitCost}
            onChange={(event) => setUnitCost(event.target.value)}
            placeholder="0,00"
          />
        </div>

        <Input
          label="Açıklama (isteğe bağlı)"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Tedarikçi faturası, sayım farkı..."
        />

        <p className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
          Satış hareketleri buradan girilmez: ürün adisyona eklenip satış tamamlandığında stoktan
          otomatik düşer.
        </p>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Vazgeç
          </Button>
          <Button onClick={() => void submit()} loading={saving} className="flex-1">
            Kaydet
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Hareket defteri ─────────────────────────────────────────────────────────

function MovementsTab({ businessId }: { businessId: string }) {
  const [productId, setProductId] = useState('');

  const productsQuery = useQuery({
    queryKey: ['business-products', businessId, false],
    queryFn: () =>
      api.get<{ data: BusinessProduct[] }>(`/api/businesses/${businessId}/products`).then(unwrap),
  });

  const movementsQuery = useQuery({
    queryKey: ['business-stock-movements', businessId, productId],
    queryFn: () =>
      api
        .get<{ data: StockMovement[] }>(`/api/businesses/${businessId}/products/movements`, {
          params: { productId: productId || undefined, limit: 200 },
        })
        .then(unwrap),
  });

  const movements = movementsQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="max-w-sm">
        <label className="block text-sm font-medium text-ink-mid mb-1.5">Ürün filtresi</label>
        <select
          value={productId}
          onChange={(event) => setProductId(event.target.value)}
          className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
        >
          <option value="">Tüm ürünler</option>
          {(productsQuery.data ?? []).map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </div>

      {movementsQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
        </div>
      ) : movementsQuery.isError ? (
        <PanelErrorBox
          message="Stok hareketleri yüklenemedi."
          onRetry={() => void movementsQuery.refetch()}
        />
      ) : movements.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-sm text-ink-dim">
          Bu filtreye uyan stok hareketi yok.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {movements.map((movement) => (
            <div key={movement.id} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  {movement.product?.name ?? 'Ürün'}
                </p>
                <p className="text-xs text-ink-dim mt-0.5">
                  {MOVEMENT_LABEL[movement.type]} · {formatMoment(movement.createdAt)}
                  {movement.unitCost ? ` · birim ${money(movement.unitCost)}` : ''}
                </p>
                {movement.reason && (
                  <p className="text-xs text-ink-mid italic mt-0.5">{movement.reason}</p>
                )}
              </div>
              <span
                className={cn(
                  'shrink-0 text-sm font-bold',
                  movement.quantity > 0 ? 'text-success' : 'text-danger',
                )}
              >
                {movement.quantity > 0 ? '+' : ''}
                {movement.quantity} {movement.product?.unit ?? ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Ürün raporu ─────────────────────────────────────────────────────────────

function ReportTab({ businessId }: { businessId: string }) {
  const [preset, setPreset] = useState<DatePresetKey>('thisMonth');
  const range = useMemo(() => presetRange(preset), [preset]);

  const reportQuery = useQuery({
    queryKey: ['business-product-report', businessId, range.from, range.to],
    queryFn: () =>
      api
        .get<{ data: ProductReport }>(`/api/businesses/${businessId}/products/report`, {
          params: { from: range.from, to: range.to },
        })
        .then(unwrap),
  });

  const report = reportQuery.data;
  const summary = report?.summary;
  const marginPct =
    summary && summary.revenue > 0 ? Math.round((summary.profit / summary.revenue) * 100) : 0;

  return (
    <div className="space-y-4">
      <DatePresetFilter value={preset} onChange={setPreset} />

      <p className="text-xs text-ink-dim leading-5">
        Maliyet, satış anındaki birim maliyet kaydından okunur; ürünün bugünkü alış fiyatından
        değil. Böylece fiyat değişince geçmiş kâr kaymaz.
      </p>

      {reportQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-40" />
        </div>
      ) : reportQuery.isError || !report ? (
        <PanelErrorBox
          message="Ürün raporu yüklenemedi."
          onRetry={() => void reportQuery.refetch()}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <SummaryCard label="Ciro" value={money(summary?.revenue)} />
            <SummaryCard label="Maliyet" value={money(summary?.cost)} />
            <SummaryCard label="Kâr" value={money(summary?.profit)} />
            <SummaryCard label="Marj" value={`%${marginPct}`} />
          </div>

          {report.rows.length === 0 ? (
            <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-sm text-ink-dim">
              Bu tarih aralığında ürün satışı yok.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
              {report.rows.map((row) => (
                <div key={row.productId} className="p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{row.name}</p>
                    <p className="text-xs text-ink-dim mt-0.5">
                      {row.quantity} adet · maliyet {money(row.cost)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold">{money(row.revenue)}</p>
                    <p
                      className={cn(
                        'text-xs mt-0.5',
                        row.profit >= 0 ? 'text-success' : 'text-danger',
                      )}
                    >
                      {money(row.profit)} kâr · %{row.marginPct}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-low p-4">
      <p className="text-xs text-ink-dim">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-ink">{value}</p>
    </div>
  );
}

// ─── Hizmet sarf reçetesi ────────────────────────────────────────────────────

interface RecipeRow {
  productId: string;
  quantity: string;
}

function RecipeTab({ businessId }: { businessId: string }) {
  const [serviceId, setServiceId] = useState('');
  const [rows, setRows] = useState<RecipeRow[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  // Sunucu kayıtlı reçeteyi geri döndürmediği için oturum içinde kaydedilenler
  // burada tutulur; hizmet değişince en son kaydedilen liste geri yüklenir.
  const [savedRecipes, setSavedRecipes] = useState<Record<string, RecipeRow[]>>({});

  const servicesQuery = useQuery({
    queryKey: ['business-recipe-services', businessId],
    queryFn: () =>
      api.get<{ data: BusinessService[] }>(`/api/businesses/${businessId}/services`).then(unwrap),
  });

  const productsQuery = useQuery({
    queryKey: ['business-products', businessId, false],
    queryFn: () =>
      api.get<{ data: BusinessProduct[] }>(`/api/businesses/${businessId}/products`).then(unwrap),
  });

  const services = servicesQuery.data ?? [];
  const products = useMemo(
    () => (productsQuery.data ?? []).filter((product) => product.isActive),
    [productsQuery.data],
  );

  const selectService = (value: string) => {
    setServiceId(value);
    setRows(savedRecipes[value] ?? []);
    setError('');
    setNotice('');
  };

  const addRow = () => {
    const firstUnused = products.find(
      (product) => !rows.some((row) => row.productId === product.id),
    );
    if (!firstUnused) {
      setError('Eklenecek başka ürün yok.');
      return;
    }
    setError('');
    setNotice('');
    setRows([...rows, { productId: firstUnused.id, quantity: '1' }]);
  };

  const save = async () => {
    if (!serviceId) return;
    const usages = rows.map((row) => ({
      productId: row.productId,
      quantity: Number.parseInt(row.quantity, 10),
    }));
    if (usages.some((usage) => !Number.isFinite(usage.quantity) || usage.quantity < 1)) {
      setError('Miktarlar en az 1 olmalıdır.');
      return;
    }
    if (new Set(usages.map((usage) => usage.productId)).size !== usages.length) {
      setError('Aynı ürünü birden fazla kez ekleyemezsin.');
      return;
    }

    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.put(`/api/businesses/${businessId}/products/service-usages/${serviceId}`, {
        usages,
      });
      setSavedRecipes((current) => ({ ...current, [serviceId]: rows }));
      setNotice(
        usages.length === 0
          ? 'Kaydedildi: bu hizmet artık sarf malzeme düşmüyor.'
          : `Kaydedildi: hizmet tamamlanınca ${usages.length} üründen stok düşecek.`,
      );
    } catch (err) {
      setError(apiMessage(err, 'Reçete kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-border-soft p-5 space-y-4">
      <div>
        <h2 className="font-semibold">Hizmet - Sarf Malzeme Reçetesi</h2>
        <p className="text-sm text-ink-dim mt-1 leading-6">
          Bir hizmet tamamlandığında hangi üründen ne kadar düşeceğini belirler. Kaydettiğiniz
          liste, hizmetin reçetesinin tamamının yerine geçer.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-ink-mid mb-1.5">Hizmet</label>
        <select
          value={serviceId}
          onChange={(event) => selectService(event.target.value)}
          className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
        >
          <option value="">Hizmet seçin</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </select>
      </div>

      {serviceId && (
        <>
          {products.length === 0 ? (
            <p className="text-sm text-ink-dim">Aktif ürün yok. Önce bir ürün ekleyin.</p>
          ) : (
            <div className="space-y-2">
              {rows.map((row, index) => (
                <div key={`${row.productId}-${index}`} className="flex items-center gap-2">
                  <select
                    className="h-11 flex-1 min-w-0 rounded-lg border border-border-soft bg-white px-3 text-sm"
                    value={row.productId}
                    onChange={(event) =>
                      setRows(
                        rows.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, productId: event.target.value } : item,
                        ),
                      )
                    }
                  >
                    {products.map((product) => (
                      <option
                        key={product.id}
                        value={product.id}
                        disabled={
                          product.id !== row.productId
                          && rows.some((item) => item.productId === product.id)
                        }
                      >
                        {product.name}
                        {product.isConsumable ? ' (sarf)' : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={row.quantity}
                    onChange={(event) =>
                      setRows(
                        rows.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, quantity: event.target.value } : item,
                        ),
                      )
                    }
                    className="h-11 w-20 rounded-lg border border-border-soft bg-white px-3 text-sm text-center focus:border-primary focus:outline-none"
                    aria-label="Kullanılan miktar"
                  />
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((_, itemIndex) => itemIndex !== index))}
                    aria-label="Ürünü çıkar"
                    className="p-2 rounded-lg text-ink-dim hover:bg-red-50 hover:text-danger"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={addRow}>
                <Plus size={14} /> Ürün Ekle
              </Button>
            </div>
          )}

          <p className="text-xs text-ink-dim leading-5">
            Hizmetin sunucuda kayıtlı mevcut reçetesi bu ekrana geri okunamıyor; kaydettiğiniz liste
            reçetenin son hali olur. Boş liste kaydederseniz hizmet stoktan hiçbir şey düşürmez.
          </p>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}
          {notice && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>
          )}

          <Button onClick={() => void save()} loading={saving}>
            Reçeteyi Kaydet
          </Button>
        </>
      )}
    </div>
  );
}
