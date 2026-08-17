'use client';
/**
 * Paketler — seans paketi şablonları, paket satışı ve müşteri paketleri.
 *
 * Paket para alanları API'de kuruş tutulur (bkz. docs/customer-packages-api.md);
 * formlar ₺ alır ve `parseAmountToKurus` ile çevirir.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus, Search, Trash2 } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiMessage, cn } from '@/lib/utils';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABEL,
  type PaymentMethod,
  formatDay,
  money,
  parseAmountToKurus,
} from '@/lib/panel-finance';

// ─── Tipler ──────────────────────────────────────────────────────────────────

type StaffScope = 'ALL' | 'SELECTED';
type PackageStatus = 'ACTIVE' | 'EXHAUSTED' | 'EXPIRED' | 'FROZEN' | 'CANCELLED' | 'REFUNDED';
type PaymentStatus = 'PENDING' | 'PAID' | 'PARTIALLY_PAID' | 'REFUNDED' | 'CANCELLED';
type PackageAction = 'FREEZE' | 'UNFREEZE' | 'EXTEND' | 'CANCEL' | 'FULL_REFUND' | 'PARTIAL_REFUND';
type LedgerType =
  | 'PACKAGE_SALE' | 'SESSION_RESERVED' | 'SESSION_CONSUMED' | 'RESERVATION_RELEASED'
  | 'MANUAL_DEBIT' | 'MANUAL_CREDIT' | 'FROZEN' | 'UNFROZEN' | 'EXTENDED'
  | 'CANCELLED' | 'FULL_REFUND' | 'PARTIAL_REFUND';

interface PanelService {
  id: string;
  name: string;
  isActive: boolean;
}

interface PanelStaff {
  id: string;
  firstName: string;
  lastName: string;
  isActive?: boolean;
}

interface TemplateItem {
  id: string;
  serviceId: string;
  sessionCount: number;
  service?: { id: string; name: string } | null;
}

interface TemplateStaffLink {
  staffId: string;
  staff?: { id: string; firstName: string; lastName: string } | null;
}

interface PackageTemplate {
  id: string;
  name: string;
  description?: string | null;
  listPrice: number;
  salePrice: number;
  validityDays: number;
  isActive: boolean;
  isOnlinePurchasable: boolean;
  staffScope: StaffScope;
  deductOnNoShow: boolean;
  isFreezable: boolean;
  isTransferable: boolean;
  items: TemplateItem[];
  selectedStaff: TemplateStaffLink[];
  salesCount: number;
  packageRevenue: number;
  createdAt: string;
}

interface CustomerPackageItem {
  id: string;
  serviceId: string;
  serviceName: string;
  totalSessions: number;
  reservedSessions: number;
  usedSessions: number;
}

interface LedgerEntry {
  id: string;
  createdAt: string;
  type: LedgerType;
  delta: number;
  previousBalance: number;
  nextBalance: number;
  actorStaff?: { firstName: string; lastName: string } | null;
  reason?: string | null;
}

interface PersonRef {
  id: string;
  firstName: string;
  lastName?: string | null;
  phone?: string | null;
}

interface CustomerPackageSummary {
  id: string;
  nameSnapshot: string;
  priceSnapshot: number;
  discount: number;
  startsAt: string;
  endsAt: string;
  status: PackageStatus;
  isFreezable: boolean;
  paymentMethod: PaymentMethod;
  normalizedPhone?: string | null;
  customer?: PersonRef | null;
  manualCustomer?: PersonRef | null;
  soldByStaff?: { id: string; firstName: string; lastName: string } | null;
  checkout?: { id: string; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus; total: number } | null;
  notes?: string | null;
  items: CustomerPackageItem[];
}

interface CustomerPackageDetail extends CustomerPackageSummary {
  ledgerEntries: LedgerEntry[];
}

interface DirectoryCustomer {
  id: string;
  firstName: string;
  lastName?: string | null;
  phone?: string | null;
  linkedUser?: { id: string } | null;
}

// ─── Sabitler ────────────────────────────────────────────────────────────────

const STATUS_META: Record<
  PackageStatus,
  { label: string; variant: 'primary' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  ACTIVE: { label: 'Aktif', variant: 'success' },
  EXHAUSTED: { label: 'Tükendi', variant: 'neutral' },
  EXPIRED: { label: 'Süresi Doldu', variant: 'warning' },
  FROZEN: { label: 'Donduruldu', variant: 'primary' },
  CANCELLED: { label: 'İptal Edildi', variant: 'danger' },
  REFUNDED: { label: 'İade Edildi', variant: 'danger' },
};

const STATUS_ORDER: PackageStatus[] = [
  'ACTIVE', 'FROZEN', 'EXHAUSTED', 'EXPIRED', 'CANCELLED', 'REFUNDED',
];

const LEDGER_LABEL: Record<LedgerType, string> = {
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

const ACTIONS: Array<{ action: PackageAction; label: string; danger?: boolean }> = [
  { action: 'FREEZE', label: 'Dondur' },
  { action: 'UNFREEZE', label: 'Dondurmayı Kaldır' },
  { action: 'EXTEND', label: 'Süreyi Uzat' },
  { action: 'CANCEL', label: 'İptal Et', danger: true },
  { action: 'FULL_REFUND', label: 'Tam İade', danger: true },
  { action: 'PARTIAL_REFUND', label: 'Kısmi İade', danger: true },
];

/** Satış anında anlamlı olan ödeme durumları — iade/iptal sonradan aksiyonla yapılır. */
const SALE_PAYMENT_STATUSES: Array<{ value: PaymentStatus; label: string }> = [
  { value: 'PAID', label: 'Ödendi' },
  { value: 'PARTIALLY_PAID', label: 'Kısmi ödendi' },
  { value: 'PENDING', label: 'Ödeme bekliyor' },
];

// ─── Yardımcılar ─────────────────────────────────────────────────────────────

function personName(person: { firstName: string; lastName?: string | null } | null | undefined): string {
  if (!person) return '';
  return `${person.firstName} ${person.lastName ?? ''}`.trim();
}

function customerLabel(pkg: Pick<CustomerPackageSummary, 'customer' | 'manualCustomer' | 'normalizedPhone'>): string {
  return personName(pkg.customer ?? pkg.manualCustomer) || pkg.normalizedPhone || 'Bilinmeyen müşteri';
}

function remainingSessions(item: CustomerPackageItem): number {
  return item.totalSessions - item.reservedSessions - item.usedSessions;
}

/** Kuruş değerini form girişine uygun "1.250,00" yerine "1250,00" metnine çevirir. */
function kurusToInput(value: number): string {
  return (value / 100).toFixed(2).replace('.', ',');
}

function formatMoment(value: string): string {
  return new Date(value).toLocaleString('tr-TR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function todayInput(): string {
  const now = new Date();
  const local = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  return local.toISOString().slice(0, 10);
}

// ─── Sayfa ───────────────────────────────────────────────────────────────────

export default function PackagesPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const businessId = business?.id;

  // Sablon tanimlamak, paket satmak ve satilmis pakete mudahale etmek ayri
  // anahtarlar: satisi yapan personel seans silmeye yetkili olmayabilir.
  const canManageTemplates = can(PERMISSIONS.PACKAGES_TEMPLATES_MANAGE);
  const canSell = can(PERMISSIONS.PACKAGES_SELL);
  const canAdjust = can(PERMISSIONS.PACKAGES_ADJUST);

  const [tab, setTab] = useState<'templates' | 'sold'>('templates');
  const [statusFilter, setStatusFilter] = useState<PackageStatus | null>(null);
  const [search, setSearch] = useState('');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<PackageTemplate | null>(null);
  const [sellOpen, setSellOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const templatesQuery = useQuery({
    queryKey: ['pkg-templates', businessId],
    queryFn: () =>
      api
        .get<{ data: PackageTemplate[] }>(`/api/businesses/${businessId}/packages/templates`)
        .then(unwrap),
    enabled: !!businessId,
  });

  const soldQuery = useQuery({
    queryKey: ['pkg-customer-packages', businessId, statusFilter],
    queryFn: () =>
      api
        .get<{ data: CustomerPackageSummary[] }>(
          `/api/businesses/${businessId}/packages/customer-packages`,
          { params: { status: statusFilter ?? undefined } },
        )
        .then(unwrap),
    enabled: !!businessId,
  });

  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const activeTemplates = useMemo(() => templates.filter((item) => item.isActive), [templates]);

  const filteredSold = useMemo(() => {
    const list = soldQuery.data ?? [];
    const term = search.trim().toLocaleLowerCase('tr-TR');
    if (!term) return list;
    return list.filter((item) =>
      customerLabel(item).toLocaleLowerCase('tr-TR').includes(term)
      || (item.normalizedPhone ?? '').includes(term)
      || item.nameSnapshot.toLocaleLowerCase('tr-TR').includes(term));
  }, [soldQuery.data, search]);

  const openCreate = () => { setEditingTemplate(null); setTemplateModalOpen(true); };
  const openEdit = (template: PackageTemplate) => { setEditingTemplate(template); setTemplateModalOpen(true); };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Paketler"
        subtitle="Seans paketleri oluştur, sat ve müşteri paketlerini yönet"
        right={
          canManageTemplates || canSell ? (
            <div className="flex gap-2">
              {canManageTemplates && (
                <Button size="sm" variant="outline" onClick={openCreate}>
                  <Plus size={14} /> Şablon Ekle
                </Button>
              )}
              {canSell && (
                <Button size="sm" onClick={() => setSellOpen(true)}>
                  <Plus size={14} /> Paket Sat
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      <div className="mb-5 inline-flex rounded-lg border border-border-soft bg-white p-1">
        {([
          { key: 'templates' as const, label: `Şablonlar (${templates.length})` },
          { key: 'sold' as const, label: 'Satılan Paketler' },
        ]).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={cn(
              'px-4 h-9 rounded-md text-sm font-medium transition-colors',
              tab === item.key ? 'bg-primary text-white' : 'text-ink-mid hover:bg-surface-low',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'templates' ? (
        templatesQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40" />)}
          </div>
        ) : templatesQuery.isError ? (
          <PanelErrorBox
            message="Paket şablonları yüklenemedi."
            onRetry={() => void templatesQuery.refetch()}
          />
        ) : templates.length === 0 ? (
          <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
            <Package size={34} className="mx-auto mb-3 text-ink-dim" />
            <p className="text-sm text-ink-dim">
              Henüz paket şablonu yok. Müşterilere satabileceğin ilk seans paketini oluştur.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.map((template) => (
              <TemplateCard
                key={template.id}
                template={template}
                onEdit={canManageTemplates ? () => openEdit(template) : undefined}
              />
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <Input
            icon={<Search size={16} />}
            placeholder="Müşteri adı, telefon veya paket adı ara..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="max-w-md"
          />

          <div className="flex flex-wrap gap-2">
            <FilterChip label="Tümü" active={statusFilter === null} onClick={() => setStatusFilter(null)} />
            {STATUS_ORDER.map((status) => (
              <FilterChip
                key={status}
                label={STATUS_META[status].label}
                active={statusFilter === status}
                onClick={() => setStatusFilter(status)}
              />
            ))}
          </div>

          {soldQuery.isLoading ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
          ) : soldQuery.isError ? (
            <PanelErrorBox
              message="Satılan paketler yüklenemedi."
              onRetry={() => void soldQuery.refetch()}
            />
          ) : filteredSold.length === 0 ? (
            <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-sm text-ink-dim">
              {search.trim() || statusFilter
                ? 'Bu filtreye uyan paket yok.'
                : 'Satılan paket yok. "Paket Sat" ile ilk satışını yap.'}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredSold.map((item) => (
                <SoldPackageCard key={item.id} pkg={item} onOpen={() => setDetailId(item.id)} />
              ))}
            </div>
          )}
        </div>
      )}

      {businessId && (
        <TemplateFormModal
          open={templateModalOpen}
          businessId={businessId}
          editing={editingTemplate}
          onClose={() => setTemplateModalOpen(false)}
        />
      )}
      {businessId && (
        <SellPackageModal
          open={sellOpen}
          businessId={businessId}
          templates={activeTemplates}
          onClose={() => setSellOpen(false)}
          onSold={() => { setSellOpen(false); setTab('sold'); }}
        />
      )}
      {businessId && detailId && (
        <PackageDetailModal
          businessId={businessId}
          packageId={detailId}
          canAdjust={canAdjust}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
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

// ─── Kartlar ─────────────────────────────────────────────────────────────────

function TemplateCard({
  template,
  onEdit,
}: {
  template: PackageTemplate;
  /** Sablon duzenleme yetkisi yoksa kart tiklanmaz. */
  onEdit?: () => void;
}) {
  const totalSessions = template.items.reduce((sum, item) => sum + item.sessionCount, 0);
  const flags = [
    template.isOnlinePurchasable ? 'Online satılabilir' : null,
    template.isTransferable ? 'Devredilebilir' : null,
    template.isFreezable ? 'Dondurulabilir' : null,
    template.deductOnNoShow ? 'No-show’da seans düşer' : null,
    template.staffScope === 'SELECTED' ? `${template.selectedStaff.length} personel` : 'Tüm personel',
  ].filter((item): item is string => !!item);

  return (
    <button
      type="button"
      onClick={onEdit}
      disabled={!onEdit}
      className="rounded-xl border border-border-soft bg-white p-5 text-left transition-colors enabled:hover:border-primary disabled:cursor-default"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold text-ink min-w-0 truncate">{template.name}</h2>
        <Badge variant={template.isActive ? 'success' : 'neutral'}>
          {template.isActive ? 'Aktif' : 'Pasif'}
        </Badge>
      </div>

      <p className="mt-1 text-xs text-ink-dim">
        {template.items.length} hizmet · {totalSessions} seans · {template.validityDays} gün geçerli
      </p>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-lg font-bold text-primary">{money(template.salePrice)}</span>
        {template.listPrice !== template.salePrice && (
          <span className="text-xs text-ink-dim line-through">{money(template.listPrice)}</span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {flags.map((flag) => (
          <span key={flag} className="rounded-full bg-surface-low px-2 py-0.5 text-[11px] text-ink-mid">
            {flag}
          </span>
        ))}
      </div>

      {template.salesCount > 0 && (
        <p className="mt-3 text-xs text-ink-dim">
          {template.salesCount} satış · {money(template.packageRevenue)} tahsil edildi
        </p>
      )}
    </button>
  );
}

function SoldPackageCard({ pkg, onOpen }: { pkg: CustomerPackageSummary; onOpen: () => void }) {
  const meta = STATUS_META[pkg.status];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="rounded-xl border border-border-soft bg-white p-5 text-left hover:border-primary transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-ink truncate">{pkg.nameSnapshot}</h2>
          <p className="mt-0.5 text-xs text-ink-dim truncate">{customerLabel(pkg)}</p>
        </div>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      <div className="mt-3 space-y-0.5">
        {pkg.items.map((item) => (
          <p key={item.id} className="text-xs text-ink-mid">
            {item.serviceName}: <span className="font-semibold">{remainingSessions(item)}</span>
            /{item.totalSessions} kaldı
          </p>
        ))}
      </div>

      <p className="mt-3 text-xs text-ink-dim">
        {formatDay(pkg.startsAt)} – {formatDay(pkg.endsAt)} · {money(pkg.priceSnapshot - pkg.discount)}
      </p>
    </button>
  );
}

// ─── Şablon formu ────────────────────────────────────────────────────────────

interface TemplateFormState {
  name: string;
  description: string;
  listPrice: string;
  salePrice: string;
  validityDays: string;
  isActive: boolean;
  isOnlinePurchasable: boolean;
  deductOnNoShow: boolean;
  isFreezable: boolean;
  isTransferable: boolean;
  staffScope: StaffScope;
  selectedStaffIds: string[];
  items: Array<{ serviceId: string; sessionCount: string }>;
}

const EMPTY_TEMPLATE_FORM: TemplateFormState = {
  name: '', description: '', listPrice: '', salePrice: '', validityDays: '180',
  isActive: true, isOnlinePurchasable: false, deductOnNoShow: true,
  isFreezable: false, isTransferable: false,
  staffScope: 'ALL', selectedStaffIds: [], items: [],
};

function TemplateFormModal({
  open, businessId, editing, onClose,
}: {
  open: boolean;
  businessId: string;
  editing: PackageTemplate | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<TemplateFormState>(EMPTY_TEMPLATE_FORM);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: services } = useQuery({
    queryKey: ['business-services-manage', businessId],
    queryFn: () =>
      api.get<{ data: PanelService[] }>(`/api/businesses/${businessId}/services/manage`).then(unwrap),
    enabled: open,
  });
  const { data: staff } = useQuery({
    queryKey: ['staff-manage', businessId],
    queryFn: () =>
      api.get<{ data: PanelStaff[] }>(`/api/businesses/${businessId}/staff/manage`).then(unwrap),
    enabled: open,
  });

  const activeServices = useMemo(
    () => (services ?? []).filter((item) => item.isActive),
    [services],
  );
  const activeStaff = useMemo(
    () => (staff ?? []).filter((item) => item.isActive !== false),
    [staff],
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (editing) {
      setForm({
        name: editing.name,
        description: editing.description ?? '',
        listPrice: kurusToInput(editing.listPrice),
        salePrice: kurusToInput(editing.salePrice),
        validityDays: String(editing.validityDays),
        isActive: editing.isActive,
        isOnlinePurchasable: editing.isOnlinePurchasable,
        deductOnNoShow: editing.deductOnNoShow,
        isFreezable: editing.isFreezable,
        isTransferable: editing.isTransferable,
        staffScope: editing.staffScope,
        selectedStaffIds: editing.selectedStaff.map((link) => link.staffId),
        items: editing.items.map((item) => ({
          serviceId: item.serviceId,
          sessionCount: String(item.sessionCount),
        })),
      });
    } else {
      setForm(EMPTY_TEMPLATE_FORM);
    }
  }, [open, editing]);

  const set = <K extends keyof TemplateFormState>(key: K, value: TemplateFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const addItem = () => {
    const firstUnused = activeServices.find(
      (service) => !form.items.some((item) => item.serviceId === service.id),
    );
    if (!firstUnused) {
      setError('Eklenecek başka aktif hizmet yok.');
      return;
    }
    setError('');
    set('items', [...form.items, { serviceId: firstUnused.id, sessionCount: '10' }]);
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (editing) {
        await api.patch(`/api/businesses/${businessId}/packages/templates/${editing.id}`, payload);
      } else {
        await api.post(`/api/businesses/${businessId}/packages/templates`, payload);
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['pkg-templates', businessId] });
      onClose();
    },
    onError: (err) => setError(apiMessage(err, 'Paket şablonu kaydedilemedi.')),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      api.delete(`/api/businesses/${businessId}/packages/templates/${editing!.id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['pkg-templates', businessId] });
      onClose();
    },
    onError: (err) => setError(apiMessage(err, 'Paket şablonu silinemedi.')),
  });

  const submit = () => {
    const salePrice = parseAmountToKurus(form.salePrice);
    const listPrice = parseAmountToKurus(form.listPrice);
    const validityDays = Number.parseInt(form.validityDays, 10);

    if (!form.name.trim()) { setError('Paket adı zorunludur.'); return; }
    if (salePrice <= 0) { setError('Geçerli bir satış fiyatı girin.'); return; }
    if (!Number.isFinite(validityDays) || validityDays < 1 || validityDays > 3650) {
      setError('Geçerlilik süresi 1 ile 3650 gün arasında olmalıdır.'); return;
    }
    if (form.items.length === 0) { setError('En az bir hizmet ekleyin.'); return; }

    const items = form.items.map((item) => ({
      serviceId: item.serviceId,
      sessionCount: Number.parseInt(item.sessionCount, 10),
    }));
    if (items.some((item) => !Number.isFinite(item.sessionCount) || item.sessionCount < 1)) {
      setError('Seans sayıları en az 1 olmalıdır.'); return;
    }
    if (new Set(items.map((item) => item.serviceId)).size !== items.length) {
      setError('Aynı hizmeti birden fazla kez ekleyemezsin.'); return;
    }
    if (form.staffScope === 'SELECTED' && form.selectedStaffIds.length === 0) {
      setError('Seçili personel kapsamı için en az bir personel seçin.'); return;
    }

    setError('');
    saveMutation.mutate({
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      listPrice: listPrice > 0 ? listPrice : salePrice,
      salePrice,
      validityDays,
      isActive: form.isActive,
      isOnlinePurchasable: form.isOnlinePurchasable,
      deductOnNoShow: form.deductOnNoShow,
      isFreezable: form.isFreezable,
      isTransferable: form.isTransferable,
      staffScope: form.staffScope,
      selectedStaffIds: form.staffScope === 'SELECTED' ? form.selectedStaffIds : [],
      items,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Paket Şablonunu Düzenle' : 'Yeni Paket Şablonu'}
      size="md"
    >
      <div className="space-y-4">
        <Input
          label="Paket adı"
          value={form.name}
          onChange={(event) => set('name', event.target.value)}
          placeholder="10 Seans Masaj"
        />
        <div>
          <label className="block text-sm font-medium text-ink-mid mb-1.5">Açıklama (isteğe bağlı)</label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(event) => set('description', event.target.value)}
            className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none resize-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Input
            label="Liste fiyatı (₺)"
            inputMode="decimal"
            value={form.listPrice}
            onChange={(event) => set('listPrice', event.target.value)}
            placeholder="1200,00"
          />
          <Input
            label="Satış fiyatı (₺)"
            inputMode="decimal"
            value={form.salePrice}
            onChange={(event) => set('salePrice', event.target.value)}
            placeholder="1000,00"
          />
          <Input
            label="Geçerlilik (gün)"
            type="number"
            min={1}
            max={3650}
            value={form.validityDays}
            onChange={(event) => set('validityDays', event.target.value)}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Hizmetler ve seans sayıları</label>
          {activeServices.length === 0 ? (
            <p className="rounded-lg border border-border-soft p-3 text-sm text-ink-dim">
              Önce Hizmetler sayfasından aktif bir hizmet ekleyin.
            </p>
          ) : (
            <div className="space-y-2">
              {form.items.map((item, index) => (
                <div key={`${item.serviceId}-${index}`} className="flex items-center gap-2">
                  <select
                    className="h-11 flex-1 min-w-0 rounded-lg border border-border-soft bg-white px-3 text-sm"
                    value={item.serviceId}
                    onChange={(event) =>
                      set('items', form.items.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, serviceId: event.target.value } : row))}
                  >
                    {activeServices.map((service) => (
                      <option
                        key={service.id}
                        value={service.id}
                        disabled={service.id !== item.serviceId
                          && form.items.some((row) => row.serviceId === service.id)}
                      >
                        {service.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={item.sessionCount}
                    onChange={(event) =>
                      set('items', form.items.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, sessionCount: event.target.value } : row))}
                    className="h-11 w-20 rounded-lg border border-border-soft bg-white px-3 text-sm text-center focus:border-primary focus:outline-none"
                    aria-label="Seans sayısı"
                  />
                  <button
                    type="button"
                    onClick={() => set('items', form.items.filter((_, rowIndex) => rowIndex !== index))}
                    className="p-2 rounded-lg text-ink-dim hover:bg-red-50 hover:text-danger"
                    title="Hizmeti çıkar"
                    aria-label="Hizmeti çıkar"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={addItem}>
                <Plus size={14} /> Hizmet Ekle
              </Button>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">
            Bu paketi hangi personel kullanabilir?
          </label>
          <div className="flex gap-2">
            <FilterChip label="Tüm personel" active={form.staffScope === 'ALL'} onClick={() => set('staffScope', 'ALL')} />
            <FilterChip label="Seçili personel" active={form.staffScope === 'SELECTED'} onClick={() => set('staffScope', 'SELECTED')} />
          </div>
          {form.staffScope === 'SELECTED' && (
            <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-border-soft divide-y divide-border-soft">
              {activeStaff.length === 0 ? (
                <p className="p-3 text-sm text-ink-dim">Aktif personel yok.</p>
              ) : activeStaff.map((member) => (
                <label key={member.id} className="flex items-center gap-2 p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={form.selectedStaffIds.includes(member.id)}
                    onChange={() =>
                      set('selectedStaffIds', form.selectedStaffIds.includes(member.id)
                        ? form.selectedStaffIds.filter((id) => id !== member.id)
                        : [...form.selectedStaffIds, member.id])}
                  />
                  {member.firstName} {member.lastName}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
          <ToggleRow label="Aktif (satışa açık)" value={form.isActive} onChange={(v) => set('isActive', v)} />
          <ToggleRow label="Online satın alınabilir" value={form.isOnlinePurchasable} onChange={(v) => set('isOnlinePurchasable', v)} />
          <ToggleRow label="Gelmeyen randevuda seans düşsün" value={form.deductOnNoShow} onChange={(v) => set('deductOnNoShow', v)} />
          <ToggleRow label="Dondurulabilir" value={form.isFreezable} onChange={(v) => set('isFreezable', v)} />
          <ToggleRow label="Devredilebilir" value={form.isTransferable} onChange={(v) => set('isTransferable', v)} />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">İptal</Button>
          <Button onClick={submit} loading={saveMutation.isPending} className="flex-1">
            {editing ? 'Güncelle' : 'Oluştur'}
          </Button>
        </div>

        {editing && (
          confirmDelete ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-ink-mid">
                <span className="font-semibold">{editing.name}</span> şablonu silinsin mi? Satılmış
                paketler kendi anlık kayıtlarıyla çalışmaya devam eder.
              </p>
              <div className="mt-3 flex gap-3">
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)} className="flex-1">
                  Vazgeç
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate()}
                  className="flex-1"
                >
                  Sil
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1 text-xs font-semibold text-danger"
            >
              <Trash2 size={13} /> Şablonu sil
            </button>
          )
        )}
      </div>
    </Modal>
  );
}

function ToggleRow({
  label, value, onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 p-3 text-sm text-ink">
      {label}
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

// ─── Paket satışı ────────────────────────────────────────────────────────────

function SellPackageModal({
  open, businessId, templates, onClose, onSold,
}: {
  open: boolean;
  businessId: string;
  templates: PackageTemplate[];
  onClose: () => void;
  onSold: () => void;
}) {
  const qc = useQueryClient();
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [picked, setPicked] = useState<DirectoryCustomer | null>(null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [startsOn, setStartsOn] = useState(todayInput());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('PAID');
  const [discount, setDiscount] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) return;
    setTemplateId(null); setCustomerQuery(''); setPicked(null);
    setNewName(''); setNewPhone(''); setStartsOn(todayInput());
    setPaymentMethod('CASH'); setPaymentStatus('PAID');
    setDiscount(''); setNotes(''); setError('');
  }, [open]);

  const term = customerQuery.trim();
  const { data: directory, isFetching: searching } = useQuery({
    queryKey: ['pkg-customer-search', businessId, term],
    queryFn: () =>
      api
        .get<{ data: { customers: DirectoryCustomer[] } }>(`/api/businesses/${businessId}/customers`, {
          params: { search: term, limit: 10 },
        })
        .then(unwrap),
    enabled: open && !picked && term.length > 1,
  });

  const selectedTemplate = templates.find((item) => item.id === templateId) ?? null;
  const discountKurus = parseAmountToKurus(discount);
  const total = selectedTemplate ? Math.max(0, selectedTemplate.salePrice - discountKurus) : 0;

  const sellMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.post(`/api/businesses/${businessId}/packages/sales`, payload),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['pkg-customer-packages', businessId] }),
        qc.invalidateQueries({ queryKey: ['pkg-templates', businessId] }),
        qc.invalidateQueries({ queryKey: ['checkouts', businessId] }),
      ]);
      onSold();
    },
    onError: (err) => setError(apiMessage(err, 'Paket satışı tamamlanamadı.')),
  });

  const submit = () => {
    if (!templateId) { setError('Bir paket şablonu seçin.'); return; }
    if (!picked && !newPhone.trim()) { setError('Kayıtlı bir müşteri seçin veya telefon girin.'); return; }
    if (!picked && !newName.trim()) { setError('Yeni müşteri için ad soyad girin.'); return; }
    if (selectedTemplate && discountKurus > selectedTemplate.salePrice) {
      setError('İndirim paket fiyatından yüksek olamaz.'); return;
    }

    setError('');
    sellMutation.mutate({
      templateId,
      ...(picked
        ? { manualCustomerId: picked.id }
        : { phone: newPhone.trim(), customerName: newName.trim() }),
      startsOn,
      paymentMethod,
      paymentStatus,
      discount: discountKurus > 0 ? discountKurus : undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Yeni Paket Satışı" size="md">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Paket şablonu</label>
          {templates.length === 0 ? (
            <p className="rounded-lg border border-border-soft p-3 text-sm text-ink-dim">
              Satışa açık paket şablonu yok. Önce Şablonlar sekmesinden aktif bir paket oluştur.
            </p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => setTemplateId(template.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors',
                    templateId === template.id
                      ? 'border-primary bg-primary-100'
                      : 'border-border-soft bg-white hover:border-primary/40',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink truncate">{template.name}</span>
                    <span className="block text-xs text-ink-dim truncate">
                      {template.items
                        .map((item) => `${item.sessionCount}x ${item.service?.name ?? 'Hizmet'}`)
                        .join(', ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-primary">{money(template.salePrice)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Müşteri</label>
          {picked ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-primary-100 p-3">
              <span className="min-w-0 text-sm font-semibold text-primary truncate">
                {personName(picked)}
                {picked.phone ? ` · ${picked.phone}` : ''}
                {picked.linkedUser ? ' · Kayıtlı kullanıcı' : ''}
              </span>
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="shrink-0 text-xs font-semibold text-ink-dim hover:text-danger"
              >
                Değiştir
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <Input
                icon={<Search size={16} />}
                placeholder="Müşteri defterinde ara (isim veya telefon)"
                value={customerQuery}
                onChange={(event) => setCustomerQuery(event.target.value)}
              />
              {term.length > 1 && (
                <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
                  {searching && !directory ? (
                    <p className="p-3 text-sm text-ink-dim">Aranıyor...</p>
                  ) : (directory?.customers ?? []).length === 0 ? (
                    <p className="p-3 text-sm text-ink-dim">Eşleşen müşteri yok.</p>
                  ) : (directory?.customers ?? []).map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => { setPicked(customer); setCustomerQuery(''); }}
                      className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-surface-low"
                    >
                      <span className="min-w-0 truncate">{personName(customer)}</span>
                      <span className="shrink-0 text-xs text-ink-dim">
                        {customer.linkedUser ? 'Kayıtlı kullanıcı · ' : ''}{customer.phone ?? '—'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-ink-dim">Bulamadın mı? Yeni müşteri bilgilerini gir:</p>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Ad Soyad"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Ayşe Yılmaz"
                />
                <Input
                  label="Telefon"
                  value={newPhone}
                  onChange={(event) => setNewPhone(event.target.value)}
                  placeholder="+90 5XX XXX XX XX"
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <DateField
            label="Başlangıç tarihi"
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
          />
          <Input
            label="İndirim (₺, isteğe bağlı)"
            inputMode="decimal"
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
            placeholder="0,00"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Ödeme yöntemi</label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  paymentMethod === method
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                )}
              >
                {PAYMENT_METHOD_LABEL[method]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Ödeme durumu</label>
          <div className="grid grid-cols-3 gap-2">
            {SALE_PAYMENT_STATUSES.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setPaymentStatus(item.value)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  paymentStatus === item.value
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-1.5">Not (isteğe bağlı)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none resize-none"
          />
        </div>

        {selectedTemplate && (
          <div className="flex items-center justify-between rounded-lg bg-surface-low p-4">
            <span className="text-sm text-ink-mid">Tahsil edilecek tutar</span>
            <span className="text-xl font-bold text-primary">{money(total)}</span>
          </div>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button variant="ghost" onClick={onClose} className="flex-1">İptal</Button>
          <Button onClick={submit} loading={sellMutation.isPending} className="flex-1">
            Satışı Tamamla
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Müşteri paketi detayı ───────────────────────────────────────────────────

function PackageDetailModal({
  businessId, packageId, canAdjust, onClose,
}: {
  businessId: string;
  packageId: string;
  /** Seans duzeltmesi, dondurma, uzatma ve iade tek anahtara bagli. */
  canAdjust: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [adjustItemId, setAdjustItemId] = useState<string | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [adjustReason, setAdjustReason] = useState('');
  const [pickedAction, setPickedAction] = useState<PackageAction | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [extensionDays, setExtensionDays] = useState('30');
  const [error, setError] = useState('');

  const detailQuery = useQuery({
    queryKey: ['pkg-detail', businessId, packageId],
    queryFn: () =>
      api
        .get<{ data: CustomerPackageDetail }>(
          `/api/businesses/${businessId}/packages/customer-packages/${packageId}`,
        )
        .then(unwrap),
  });
  const detail = detailQuery.data;

  const refresh = async () => {
    await Promise.all([
      detailQuery.refetch(),
      qc.invalidateQueries({ queryKey: ['pkg-customer-packages', businessId] }),
    ]);
  };

  const adjustMutation = useMutation({
    mutationFn: (payload: { itemId: string; direction: 'DEBIT' | 'CREDIT'; reason: string }) =>
      api.post(
        `/api/businesses/${businessId}/packages/customer-packages/${packageId}/adjustments`,
        payload,
      ),
    onSuccess: async () => {
      setAdjustItemId(null);
      setAdjustReason('');
      await refresh();
    },
    onError: (err) => setError(apiMessage(err, 'Düzeltme kaydedilemedi.')),
  });

  const actionMutation = useMutation({
    mutationFn: (payload: { action: PackageAction; reason: string; extensionDays?: number }) =>
      api.post(
        `/api/businesses/${businessId}/packages/customer-packages/${packageId}/actions`,
        payload,
      ),
    onSuccess: async () => {
      setPickedAction(null);
      setActionReason('');
      await refresh();
    },
    onError: (err) => setError(apiMessage(err, 'İşlem tamamlanamadı.')),
  });

  const submitAdjust = () => {
    if (!adjustItemId) return;
    if (!adjustReason.trim()) { setError('Düzeltme için bir açıklama girin.'); return; }
    setError('');
    adjustMutation.mutate({
      itemId: adjustItemId,
      direction: adjustDirection,
      reason: adjustReason.trim(),
    });
  };

  const submitAction = () => {
    if (!pickedAction) return;
    if (!actionReason.trim()) { setError('İşlem için bir açıklama girin.'); return; }
    const days = Number.parseInt(extensionDays, 10);
    if (pickedAction === 'EXTEND' && (!Number.isFinite(days) || days < 1 || days > 3650)) {
      setError('Uzatma süresi 1 ile 3650 gün arasında olmalıdır.'); return;
    }
    setError('');
    actionMutation.mutate({
      action: pickedAction,
      reason: actionReason.trim(),
      extensionDays: pickedAction === 'EXTEND' ? days : undefined,
    });
  };

  /** Backend'in reddedeceği aksiyonları baştan kapatır (409 yerine net bir arayüz). */
  const isActionAvailable = (action: PackageAction): boolean => {
    if (!detail) return false;
    const closed = detail.status === 'CANCELLED' || detail.status === 'REFUNDED';
    switch (action) {
      case 'FREEZE': return detail.isFreezable && detail.status === 'ACTIVE';
      case 'UNFREEZE': return detail.status === 'FROZEN';
      case 'EXTEND': return !closed;
      case 'CANCEL': return !closed;
      case 'FULL_REFUND': return !closed;
      case 'PARTIAL_REFUND': return true;
    }
  };

  return (
    <Modal open onClose={onClose} title={detail?.nameSnapshot ?? 'Müşteri Paketi'} size="lg">
      {detailQuery.isLoading ? (
        <Skeleton className="h-72" />
      ) : detailQuery.isError || !detail ? (
        <PanelErrorBox
          message="Paket detayı yüklenemedi."
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={STATUS_META[detail.status].variant}>{STATUS_META[detail.status].label}</Badge>
            <span className="text-sm text-ink-mid">{customerLabel(detail)}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-surface-low p-4">
              <p className="text-xs text-ink-dim">Geçerlilik</p>
              <p className="mt-0.5 text-sm font-semibold">
                {formatDay(detail.startsAt)} – {formatDay(detail.endsAt)}
              </p>
            </div>
            <div className="rounded-lg bg-surface-low p-4">
              <p className="text-xs text-ink-dim">Tahsil edilen tutar</p>
              <p className="mt-0.5 text-sm font-semibold">
                {money(detail.priceSnapshot - detail.discount)}
                {detail.discount > 0 ? ` (${money(detail.discount)} indirim)` : ''}
              </p>
            </div>
            <div className="rounded-lg bg-surface-low p-4">
              <p className="text-xs text-ink-dim">Ödeme</p>
              <p className="mt-0.5 text-sm font-semibold">
                {PAYMENT_METHOD_LABEL[detail.paymentMethod] ?? detail.paymentMethod}
                {detail.soldByStaff ? ` · ${personName(detail.soldByStaff)}` : ''}
              </p>
            </div>
          </div>

          {detail.notes && (
            <p className="rounded-lg border border-border-soft p-3 text-sm text-ink-mid">{detail.notes}</p>
          )}

          {/* Seanslar */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Seanslar</h4>
            <div className="space-y-2">
              {detail.items.map((item) => (
                <div key={item.id} className="rounded-lg border border-border-soft p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{item.serviceName}</p>
                      <p className="mt-0.5 text-xs text-ink-dim">
                        {remainingSessions(item)} kaldı · {item.usedSessions} kullanıldı
                        {item.reservedSessions > 0 ? ` · ${item.reservedSessions} rezerve` : ''}
                        {' '}/ {item.totalSessions} toplam
                      </p>
                    </div>
                    {canAdjust && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setError('');
                          setAdjustDirection('DEBIT');
                          setAdjustReason('');
                          setAdjustItemId(adjustItemId === item.id ? null : item.id);
                        }}
                      >
                        Düzelt
                      </Button>
                    )}
                  </div>

                  {adjustItemId === item.id && (
                    <div className="mt-3 space-y-3 border-t border-border-soft pt-3">
                      <div className="flex gap-2">
                        <FilterChip
                          label="1 seans düş"
                          active={adjustDirection === 'DEBIT'}
                          onClick={() => setAdjustDirection('DEBIT')}
                        />
                        <FilterChip
                          label="1 seans iade et"
                          active={adjustDirection === 'CREDIT'}
                          onClick={() => setAdjustDirection('CREDIT')}
                        />
                      </div>
                      <Input
                        label="Açıklama"
                        value={adjustReason}
                        onChange={(event) => setAdjustReason(event.target.value)}
                        placeholder="Telefonla kullanılan seans düzeltmesi"
                      />
                      <div className="flex justify-end gap-3">
                        <Button size="sm" variant="ghost" onClick={() => setAdjustItemId(null)}>
                          Vazgeç
                        </Button>
                        <Button size="sm" loading={adjustMutation.isPending} onClick={submitAdjust}>
                          Kaydet
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Aksiyonlar */}
          {canAdjust && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Aksiyonlar</h4>
            <div className="flex flex-wrap gap-2">
              {ACTIONS.map((item) => {
                const available = isActionAvailable(item.action);
                return (
                  <Button
                    key={item.action}
                    size="sm"
                    variant={item.danger ? 'danger' : 'outline'}
                    disabled={!available}
                    title={available ? undefined : 'Paketin mevcut durumunda bu işlem yapılamaz'}
                    onClick={() => {
                      setError('');
                      setActionReason('');
                      setPickedAction(pickedAction === item.action ? null : item.action);
                    }}
                  >
                    {item.label}
                  </Button>
                );
              })}
            </div>

            {pickedAction && (
              <div className="mt-3 space-y-3 rounded-lg border border-border-soft p-3">
                <p className="text-sm font-semibold text-ink">
                  {ACTIONS.find((item) => item.action === pickedAction)?.label}
                </p>
                {pickedAction === 'EXTEND' && (
                  <Input
                    label="Kaç gün uzatılsın?"
                    type="number"
                    min={1}
                    max={3650}
                    value={extensionDays}
                    onChange={(event) => setExtensionDays(event.target.value)}
                  />
                )}
                <Input
                  label="Açıklama"
                  value={actionReason}
                  onChange={(event) => setActionReason(event.target.value)}
                  placeholder="İşletme kaynaklı telafi"
                />
                <div className="flex justify-end gap-3">
                  <Button size="sm" variant="ghost" onClick={() => setPickedAction(null)}>Vazgeç</Button>
                  <Button size="sm" loading={actionMutation.isPending} onClick={submitAction}>Onayla</Button>
                </div>
              </div>
            )}
          </div>
          )}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

          {/* Kullanım geçmişi */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">
              Hareket Geçmişi
            </h4>
            {detail.ledgerEntries.length === 0 ? (
              <p className="rounded-lg border border-border-soft p-3 text-sm text-ink-dim">
                Henüz hareket yok.
              </p>
            ) : (
              <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
                {[...detail.ledgerEntries].reverse().map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-sm text-ink">{LEDGER_LABEL[entry.type] ?? entry.type}</p>
                      <p className="mt-0.5 text-xs text-ink-dim">
                        {formatMoment(entry.createdAt)}
                        {entry.actorStaff ? ` · ${personName(entry.actorStaff)}` : ''}
                      </p>
                      {entry.reason && <p className="mt-0.5 text-xs text-ink-mid italic">{entry.reason}</p>}
                    </div>
                    {entry.delta !== 0 && (
                      <span
                        className={cn(
                          'shrink-0 text-sm font-bold',
                          entry.delta > 0 ? 'text-success' : 'text-danger',
                        )}
                      >
                        {entry.delta > 0 ? '+' : ''}{entry.delta}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
