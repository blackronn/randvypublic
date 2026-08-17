'use client';
/**
 * Prim
 *
 * İki sekme: prim kuralları (yalnızca işletme sahibi) ve prim özeti. Sunucu
 * tarafı: `/api/businesses/:businessId/commissions`.
 *
 * YETKİ: kural uçları personelde 403 döner, o yüzden sekme personele hiç
 * gösterilmez. Özet ucunu personel de çağırabilir ama sunucu istenen
 * `staffId`'yi yok sayıp personelin kendi kaydına daraltır — personel iş
 * arkadaşının kazancını göremez.
 *
 * Para alanları API'de KURUŞ tutulur: ekranda `money()`, formda
 * `parseAmountToKurus()` kullanılır. Yüzde alanı kuruş DEĞİL, düz sayıdır.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { DatePresetFilter } from '@/components/business/DatePresetFilter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Pencil, Plus, Trash2, TrendingUp } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import {
  money,
  parseAmountToKurus,
  presetRange,
  type DatePresetKey,
} from '@/lib/panel-finance';
import type {
  BusinessService,
  BusinessStaff,
  CommissionBasis,
  CommissionBasisAmount,
  CommissionRateType,
  CommissionSummary,
  CommissionSummaryRow,
  StaffCommissionRule,
} from '@/types';

type Tab = 'rules' | 'summary';

const BASIS_OPTIONS: Array<{ key: CommissionBasis; label: string; all: string }> = [
  { key: 'SERVICE', label: 'Hizmet', all: 'Tüm hizmetler' },
  { key: 'PRODUCT', label: 'Ürün', all: 'Tüm ürünler' },
  { key: 'PACKAGE', label: 'Paket', all: 'Tüm paketler' },
];

const BASIS_AMOUNT_OPTIONS: Array<{ key: CommissionBasisAmount; label: string }> = [
  { key: 'LINE_NET', label: 'Satır neti' },
  { key: 'GROSS_PROFIT', label: 'Brüt kâr' },
];

const RATE_TYPE_OPTIONS: Array<{ key: CommissionRateType; label: string }> = [
  { key: 'PERCENTAGE', label: 'Yüzde' },
  { key: 'FIXED_AMOUNT', label: 'Sabit tutar' },
];

const BASIS_LABEL: Record<CommissionBasis, string> = {
  SERVICE: 'Hizmet',
  PRODUCT: 'Ürün',
  PACKAGE: 'Paket',
};

const BASIS_ALL_LABEL: Record<CommissionBasis, string> = {
  SERVICE: 'Tüm hizmetler',
  PRODUCT: 'Tüm ürünler',
  PACKAGE: 'Tüm paketler',
};

const BASIS_AMOUNT_LABEL: Record<CommissionBasisAmount, string> = {
  LINE_NET: 'satır neti üzerinden',
  GROSS_PROFIT: 'brüt kâr üzerinden',
};

/** Kuruş değerini form girişine uygun "1250,00" metnine çevirir. */
function kurusToInput(value: number): string {
  return (value / 100).toFixed(2).replace('.', ',');
}

function staffName(staff: { firstName: string; lastName?: string | null } | null | undefined) {
  if (!staff) return '';
  return `${staff.firstName} ${staff.lastName ?? ''}`.trim();
}

export default function CommissionsPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const businessId = business?.id;

  // Kural sekmesi ayri anahtar; yetkisi olmayanda hiç çizilmez, uç zaten 403 döner.
  const canViewRules = can(PERMISSIONS.COMMISSIONS_RULES_VIEW);
  const canViewAll = can(PERMISSIONS.COMMISSIONS_VIEW_ALL);
  const canPayout = can(PERMISSIONS.COMMISSIONS_PAYOUT);

  const [tab, setTab] = useState<Tab>('summary');

  useEffect(() => {
    if (canViewRules) setTab('rules');
  }, [canViewRules]);

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Prim"
        subtitle={
          canViewRules
            ? 'Prim kurallarını tanımla, hak edişleri ve ödemeleri izle'
            : 'Prim hak edişini ve ödemelerini gör'
        }
      />

      {canViewRules && (
        <div className="mb-5 inline-flex flex-wrap rounded-lg border border-border-soft bg-white p-1">
          {([
            { key: 'rules' as Tab, label: 'Kurallar' },
            { key: 'summary' as Tab, label: 'Özet' },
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
      )}

      {!businessId ? (
        <Skeleton className="h-40" />
      ) : canViewRules && tab === 'rules' ? (
        <RulesTab businessId={businessId} canManageRules={can(PERMISSIONS.COMMISSIONS_RULES_MANAGE)} />
      ) : (
        <SummaryTab businessId={businessId} canViewAll={canViewAll} canPayout={canPayout} />
      )}
    </div>
  );
}

// ─── Kurallar ────────────────────────────────────────────────────────────────

function RulesTab({
  businessId,
  canManageRules,
}: {
  businessId: string;
  canManageRules: boolean;
}) {
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffCommissionRule | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [listError, setListError] = useState('');

  const rulesQuery = useQuery({
    queryKey: ['business-commission-rules', businessId],
    queryFn: () =>
      api
        .get<{ data: StaffCommissionRule[] }>(`/api/businesses/${businessId}/commissions/rules`)
        .then(unwrap),
  });

  const rules = rulesQuery.data ?? [];

  const remove = async (rule: StaffCommissionRule) => {
    const confirmed = window.confirm(
      'Prim kuralı silinecek. Geçmişte tahakkuk etmiş primler defterde kalır, yalnızca bundan sonraki adisyonlar etkilenir. Devam edilsin mi?',
    );
    if (!confirmed) return;

    setListError('');
    setRemovingId(rule.id);
    try {
      await api.delete(`/api/businesses/${businessId}/commissions/rules/${rule.id}`);
      await qc.invalidateQueries({ queryKey: ['business-commission-rules', businessId] });
    } catch (error) {
      setListError(apiMessage(error, 'Prim kuralı silinemedi.'));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        {canManageRules && (
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus size={14} /> Kural Ekle
          </Button>
        )}
      </div>

      <div className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
        <p className="font-semibold text-ink mb-1">Kural önceliği</p>
        <p>
          Bir satıra birden fazla kural uyuyorsa özgül olan genel olanı yener:
          <br />
          <strong>personel + hizmet</strong> &gt; <strong>personel</strong> &gt;{' '}
          <strong>hizmet</strong> &gt; <strong>işletme varsayılanı</strong>.
        </p>
        <p className="mt-1.5">
          Eşikli kurallar yalnızca dönem cirosu eşiği aştığında devreye girer; aynı özgüllükte
          birden fazla eşikli kural varsa en yüksek eşikli olan kazanır (kademeli prim).
        </p>
      </div>

      {listError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{listError}</p>}

      {rulesQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : rulesQuery.isError ? (
        <PanelErrorBox
          message="Prim kuralları yüklenemedi."
          onRetry={() => void rulesQuery.refetch()}
        />
      ) : rules.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <TrendingUp size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">
            Henüz prim kuralı yok. Kural tanımlanmadan adisyonlardan prim doğmaz.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-4"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            İlk kuralı ekle
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {rules.map((rule) => (
            <div key={rule.id} className="p-4 flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className={cn('font-medium text-sm', !rule.isActive && 'text-ink-dim')}>
                    {rule.staff ? staffName(rule.staff) : 'Tüm personel'}
                    {' · '}
                    {rule.service ? rule.service.name : BASIS_ALL_LABEL[rule.basis]}
                  </p>
                  <Badge variant="neutral">{BASIS_LABEL[rule.basis]}</Badge>
                  {!rule.isActive && <Badge variant="warning">Pasif</Badge>}
                </div>

                <p className="text-xs text-ink-dim mt-1">
                  {rule.rateType === 'PERCENTAGE'
                    ? `%${rule.rateValue}`
                    : `${money(rule.rateValue)} / adet`}{' '}
                  {BASIS_AMOUNT_LABEL[rule.basisAmount]}
                </p>

                <p className="text-xs text-ink-dim mt-0.5">
                  {rule.thresholdAmount
                    ? `Dönem cirosu ${money(rule.thresholdAmount)} tutarını aşınca geçerli`
                    : 'Eşik yok, ilk satıştan itibaren geçerli'}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canManageRules && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(rule);
                        setFormOpen(true);
                      }}
                      aria-label="Kuralı düzenle"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(rule)}
                      disabled={removingId === rule.id}
                      aria-label="Kuralı sil"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <RuleFormModal
        open={formOpen}
        businessId={businessId}
        editing={editing}
        onClose={() => setFormOpen(false)}
      />
    </div>
  );
}

// ─── Kural formu ─────────────────────────────────────────────────────────────

interface RuleForm {
  staffId: string;
  serviceId: string;
  basis: CommissionBasis;
  basisAmount: CommissionBasisAmount;
  rateType: CommissionRateType;
  /** Yüzdede düz sayı metni, sabit tutarda ₺ metni. */
  rateValue: string;
  /** ₺ metni. */
  thresholdAmount: string;
  isActive: boolean;
}

const EMPTY_RULE_FORM: RuleForm = {
  staffId: '',
  serviceId: '',
  basis: 'SERVICE',
  basisAmount: 'LINE_NET',
  rateType: 'PERCENTAGE',
  rateValue: '20',
  thresholdAmount: '',
  isActive: true,
};

function RuleFormModal({
  open,
  businessId,
  editing,
  onClose,
}: {
  open: boolean;
  businessId: string;
  editing: StaffCommissionRule | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<RuleForm>(EMPTY_RULE_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const staffQuery = useQuery({
    queryKey: ['business-commission-staff', businessId],
    queryFn: () =>
      api.get<{ data: BusinessStaff[] }>(`/api/businesses/${businessId}/staff/manage`).then(unwrap),
    enabled: open,
  });

  const servicesQuery = useQuery({
    queryKey: ['business-commission-services', businessId],
    queryFn: () =>
      api.get<{ data: BusinessService[] }>(`/api/businesses/${businessId}/services`).then(unwrap),
    enabled: open,
  });

  const staffList = staffQuery.data ?? [];
  const services = servicesQuery.data ?? [];

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm(
      editing
        ? {
            staffId: editing.staffId ?? '',
            serviceId: editing.serviceId ?? '',
            basis: editing.basis,
            basisAmount: editing.basisAmount,
            rateType: editing.rateType,
            rateValue:
              editing.rateType === 'PERCENTAGE'
                ? String(editing.rateValue)
                : kurusToInput(editing.rateValue),
            thresholdAmount: editing.thresholdAmount ? kurusToInput(editing.thresholdAmount) : '',
            isActive: editing.isActive,
          }
        : EMPTY_RULE_FORM,
    );
  }, [open, editing]);

  const set = <K extends keyof RuleForm>(key: K, value: RuleForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /**
   * Ürün kuralında matrah varsayılanı brüt kâr; sunucu da aynı varsayılanı
   * uyguluyor. Hizmet/pakete dönünce satır netine geri alınır.
   */
  const changeBasis = (basis: CommissionBasis) =>
    setForm((current) => ({
      ...current,
      basis,
      basisAmount: basis === 'PRODUCT' ? 'GROSS_PROFIT' : 'LINE_NET',
      serviceId: basis === 'SERVICE' ? current.serviceId : '',
    }));

  const isPercentage = form.rateType === 'PERCENTAGE';

  const submit = async () => {
    let rateValue: number;
    if (isPercentage) {
      rateValue = Number.parseInt(form.rateValue, 10);
      if (!Number.isFinite(rateValue) || rateValue < 1 || rateValue > 100) {
        setError('Prim oranı 1 ile 100 arasında olmalıdır.');
        return;
      }
    } else {
      rateValue = parseAmountToKurus(form.rateValue);
      if (rateValue < 1) {
        setError('Sabit prim tutarı sıfırdan büyük olmalıdır.');
        return;
      }
    }

    const thresholdKurus = parseAmountToKurus(form.thresholdAmount);

    setError('');
    setSaving(true);
    try {
      if (editing) {
        // PATCH ucu yalnızca oran ve matrah alanlarını doğruluyor; kime/neye
        // alanları düzenlemede gönderilmez (bkz. formdaki not).
        await api.patch(`/api/businesses/${businessId}/commissions/rules/${editing.id}`, {
          basisAmount: form.basisAmount,
          rateType: form.rateType,
          rateValue,
          thresholdAmount: thresholdKurus > 0 ? thresholdKurus : null,
          isActive: form.isActive,
        });
      } else {
        await api.post(`/api/businesses/${businessId}/commissions/rules`, {
          staffId: form.staffId || null,
          serviceId: form.basis === 'SERVICE' && form.serviceId ? form.serviceId : null,
          basis: form.basis,
          basisAmount: form.basisAmount,
          rateType: form.rateType,
          rateValue,
          thresholdAmount: thresholdKurus > 0 ? thresholdKurus : null,
        });
      }

      await qc.invalidateQueries({ queryKey: ['business-commission-rules', businessId] });
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Prim kuralı kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Prim Kuralını Düzenle' : 'Prim Kuralı Ekle'}
      size="md"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Kime</label>
            <select
              value={form.staffId}
              onChange={(event) => set('staffId', event.target.value)}
              disabled={!!editing}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white disabled:bg-surface-low disabled:opacity-60"
            >
              <option value="">Tüm personel</option>
              {staffList.map((staff) => (
                <option key={staff.id} value={staff.id}>
                  {staffName(staff)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Hizmet</label>
            <select
              value={form.serviceId}
              onChange={(event) => set('serviceId', event.target.value)}
              disabled={!!editing || form.basis !== 'SERVICE'}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white disabled:bg-surface-low disabled:opacity-60"
            >
              <option value="">{BASIS_ALL_LABEL[form.basis]}</option>
              {form.basis === 'SERVICE'
                && services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {editing && (
          <p className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
            Kuralın kime ve neye uygulandığı düzenlenemez. Farklı bir hedef için bu kuralı
            pasifleştirip yeni kural ekleyin.
          </p>
        )}

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Tür</label>
          <div className="grid grid-cols-3 gap-2">
            {BASIS_OPTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={!!editing}
                onClick={() => changeBasis(item.key)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors disabled:opacity-60',
                  form.basis === item.key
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
          <label className="block text-sm font-medium text-ink-mid mb-2">Matrah</label>
          <div className="grid grid-cols-2 gap-2">
            {BASIS_AMOUNT_OPTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => set('basisAmount', item.key)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  form.basisAmount === item.key
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-dim mt-1.5 leading-5">
            {form.basis === 'PRODUCT' ? (
              <>
                Üründe varsayılan <strong>brüt kâr</strong>: 90 TL&apos;ye alınıp 100 TL&apos;ye
                satılan üründe satış fiyatı üzerinden %20 prim 20 TL eder ama kâr 10 TL&apos;dir.
                Satış fiyatı üzerinden prim, düşük marjlı üründe işletmeyi zarara sokar.
              </>
            ) : (
              <>
                <strong>Satır neti</strong>: indirimler düşülmüş satır tutarı.{' '}
                <strong>Brüt kâr</strong>: net tutardan maliyetin düşülmüş hali (maliyet kaydı yoksa
                satır netine düşülür).
              </>
            )}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">Oran türü</label>
          <div className="grid grid-cols-2 gap-2">
            {RATE_TYPE_OPTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => set('rateType', item.key)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  form.rateType === item.key
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Input
              label={isPercentage ? 'Prim oranı (%)' : 'Prim tutarı (₺)'}
              type={isPercentage ? 'number' : 'text'}
              inputMode={isPercentage ? undefined : 'decimal'}
              min={isPercentage ? 1 : undefined}
              max={isPercentage ? 100 : undefined}
              value={form.rateValue}
              onChange={(event) => set('rateValue', event.target.value)}
              placeholder={isPercentage ? '20' : '50,00'}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              {isPercentage
                ? 'Matrahın yüzdesi olarak hesaplanır.'
                : 'Satır başına değil ADET başına ödenir.'}
            </p>
          </div>
          <div>
            <Input
              label="Ciro eşiği (₺)"
              inputMode="decimal"
              value={form.thresholdAmount}
              onChange={(event) => set('thresholdAmount', event.target.value)}
              placeholder="Eşik yok"
            />
            <p className="text-xs text-ink-dim mt-1.5">
              Personelin ay başından beri cirosu bu tutarı aşınca kural devreye girer.
            </p>
          </div>
        </div>

        {editing && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border-soft p-3 text-sm text-ink">
            <span>Aktif</span>
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => set('isActive', event.target.checked)}
            />
          </label>
        )}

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

// ─── Özet ────────────────────────────────────────────────────────────────────

function SummaryTab({
  businessId,
  canViewAll,
  canPayout,
}: {
  businessId: string;
  canViewAll: boolean;
  canPayout: boolean;
}) {
  const [preset, setPreset] = useState<DatePresetKey>('thisMonth');
  const [staffId, setStaffId] = useState('');
  const [payoutTarget, setPayoutTarget] = useState<CommissionSummaryRow | null>(null);

  const range = useMemo(() => presetRange(preset), [preset]);

  // Personel listesi yalnızca tüm primleri görene veya prim ödeyene gerekir;
  // kendi primini gören personel zaten tek satır görüyor.
  const staffQuery = useQuery({
    queryKey: ['business-commission-staff', businessId],
    queryFn: () =>
      api.get<{ data: BusinessStaff[] }>(`/api/businesses/${businessId}/staff/manage`).then(unwrap),
    enabled: canViewAll || canPayout,
  });

  const summaryQuery = useQuery({
    queryKey: ['business-commission-summary', businessId, range.from, range.to, staffId],
    queryFn: () =>
      api
        .get<{ data: CommissionSummary }>(`/api/businesses/${businessId}/commissions/summary`, {
          params: { from: range.from, to: range.to, staffId: staffId || undefined },
        })
        .then(unwrap),
  });

  const rows = summaryQuery.data?.rows ?? [];

  const totals = rows.reduce(
    (sum, row) => ({
      accrued: sum.accrued + row.accrued,
      earned: sum.earned + row.earned,
      paid: sum.paid + row.paid,
      balance: sum.balance + row.balance,
    }),
    { accrued: 0, earned: 0, paid: 0, balance: 0 },
  );

  return (
    <div className="space-y-4">
      <DatePresetFilter value={preset} onChange={setPreset} />

      {canViewAll ? (
        <div className="max-w-sm">
          <label className="block text-sm font-medium text-ink-mid mb-1.5">Personel filtresi</label>
          <select
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
          >
            <option value="">Tüm personel</option>
            {(staffQuery.data ?? []).map((staff) => (
              <option key={staff.id} value={staff.id}>
                {staffName(staff)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
          Bu ekranda yalnızca <strong>kendi priminizi</strong> görürsünüz. Prim ödemesi girişini
          işletme sahibi yapar.
        </p>
      )}

      <div className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
        <p className="font-semibold text-ink mb-1">Tahakkuk eden ile hak edilen farkı</p>
        <p>
          <strong>Tahakkuk eden</strong>, adisyon kesildiği anda doğan primdir.{' '}
          <strong>Hak edilen</strong> ise prim tahsil edildikçe oluşur: 1.000 TL&apos;lik adisyonun
          500 TL&apos;si tahsil edildiyse primin yarısı hak edilmiştir. Ödeme yapılırken bakılacak
          rakam hak edilen tutardır; hiç tahsil edilmemiş bir satıştan prim ödenmez.
        </p>
      </div>

      {summaryQuery.isLoading ? (
        <Skeleton className="h-56" />
      ) : summaryQuery.isError ? (
        <PanelErrorBox message="Prim özeti yüklenemedi." onRetry={() => void summaryQuery.refetch()} />
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-sm text-ink-dim">
          Bu tarih aralığında prim kaydı yok.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-ink-dim bg-surface-low">
              <tr>
                <th className="text-left p-3">Personel</th>
                <th className="text-right p-3">Tahakkuk Eden</th>
                <th className="text-right p-3">Hak Edilen</th>
                <th className="text-right p-3">Ödenen</th>
                <th className="text-right p-3">Bakiye</th>
                {canPayout && <th className="text-right p-3">İşlem</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {rows.map((row) => (
                <tr key={row.staffId} className="hover:bg-surface-low/40">
                  <td className="p-3 font-medium">{row.name}</td>
                  <td className="p-3 text-right text-ink-mid">{money(row.accrued)}</td>
                  <td className="p-3 text-right font-semibold">{money(row.earned)}</td>
                  <td className="p-3 text-right text-ink-mid">{money(row.paid)}</td>
                  <td
                    className={cn(
                      'p-3 text-right font-semibold',
                      row.balance > 0 ? 'text-danger' : 'text-success',
                    )}
                  >
                    {money(row.balance)}
                  </td>
                  {canPayout && (
                    <td className="p-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setPayoutTarget(row)}>
                        Prim Öde
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-surface-low/60 font-semibold">
              <tr>
                <td className="p-3">Toplam</td>
                <td className="p-3 text-right">{money(totals.accrued)}</td>
                <td className="p-3 text-right">{money(totals.earned)}</td>
                <td className="p-3 text-right">{money(totals.paid)}</td>
                <td className="p-3 text-right">{money(totals.balance)}</td>
                {canPayout && <td className="p-3" />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {canPayout && (
        <div className="flex justify-end">
          <Button
            size="sm"
            onClick={() =>
              setPayoutTarget({ staffId: '', name: '', accrued: 0, earned: 0, paid: 0, balance: 0 })
            }
          >
            <Plus size={14} /> Prim Ödemesi Ekle
          </Button>
        </div>
      )}

      {canPayout && payoutTarget && (
        <PayoutModal
          businessId={businessId}
          staffList={staffQuery.data ?? []}
          target={payoutTarget}
          range={range}
          onClose={() => setPayoutTarget(null)}
        />
      )}
    </div>
  );
}

// ─── Prim ödemesi ────────────────────────────────────────────────────────────

function PayoutModal({
  businessId,
  staffList,
  target,
  range,
  onClose,
}: {
  businessId: string;
  staffList: BusinessStaff[];
  target: CommissionSummaryRow;
  range: { from: string; to: string };
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [staffId, setStaffId] = useState(target.staffId);
  // Bakiye varsa peşinen dolu gelsin; kullanıcı yine de değiştirebilir.
  const [amount, setAmount] = useState(target.balance > 0 ? kurusToInput(target.balance) : '');
  const [periodFrom, setPeriodFrom] = useState(range.from);
  const [periodTo, setPeriodTo] = useState(range.to);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!staffId) {
      setError('Personel seçin.');
      return;
    }
    // Tutar ekranda ₺ girilir, uca KURUŞ gider.
    const amountKurus = parseAmountToKurus(amount);
    if (amountKurus < 1) {
      setError('Ödeme tutarı sıfırdan büyük olmalıdır.');
      return;
    }
    if (periodTo < periodFrom) {
      setError('Dönem bitişi başlangıçtan önce olamaz.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await api.post(`/api/businesses/${businessId}/commissions/payouts`, {
        staffId,
        amount: amountKurus,
        periodFrom,
        periodTo,
        note: note.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: ['business-commission-summary', businessId] });
      // Ödeme kasaya masraf olarak da yazılır.
      await qc.invalidateQueries({ queryKey: ['biz-expenses', businessId] });
      await qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] });
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Prim ödemesi kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Prim Ödemesi" size="sm">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-mid mb-1.5">Personel</label>
          <select
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
          >
            <option value="">Personel seçin</option>
            {staffList.map((staff) => (
              <option key={staff.id} value={staff.id}>
                {staffName(staff)}
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Tutar (₺)"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0,00"
        />

        <div className="grid grid-cols-2 gap-3">
          <DateField
            label="Dönem başlangıcı"
            value={periodFrom}
            onChange={(event) => setPeriodFrom(event.target.value)}
          />
          <DateField
            label="Dönem bitişi"
            value={periodTo}
            onChange={(event) => setPeriodTo(event.target.value)}
          />
        </div>

        <Input
          label="Not (isteğe bağlı)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ağustos primi"
        />

        <p className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
          Ödeme kasaya <strong>&quot;Personel ödemeleri&quot;</strong> kategorisinde masraf olarak da
          yazılır. Gider açıklamasında personel adı geçmez: masraf listesini tüm personel görebiliyor.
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
