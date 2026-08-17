'use client';
/**
 * İşletme Yönetimi > Kuponlar
 *
 * İndirim kodları: yüzde ya da sabit tutar, kullanım limitleri, geçerlilik
 * aralığı ve hizmet/kategori kısıtı. Sunucu tarafı:
 * `/api/businesses/:businessId/coupons`.
 *
 * Para alanları API'de KURUŞ tutulur: ekranda `money()`, formda
 * `parseAmountToKurus()` kullanılır. Yüzde alanı kuruş DEĞİL, düz sayıdır.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { NoPermission } from '@/components/business/NoPermission';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Pencil, Plus, Tag, Trash2 } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import { combineIstanbulDateTime, formatIstanbulDate, formatLocalDate } from '@/lib/local-date';
import { money, parseAmountToKurus } from '@/lib/panel-finance';
import type {
  BusinessCoupon,
  BusinessService,
  BusinessServiceCategory,
  CouponDiscountType,
} from '@/types';

const DISCOUNT_TYPES: Array<{ key: CouponDiscountType; label: string }> = [
  { key: 'PERCENTAGE', label: 'Yüzde indirim' },
  { key: 'FIXED_AMOUNT', label: 'Sabit tutar' },
];

/** Kuruş değerini form girişine uygun "1250,00" metnine çevirir. */
function kurusToInput(value: number): string {
  return (value / 100).toFixed(2).replace('.', ',');
}

function formatDay(value: string): string {
  return formatIstanbulDate(value, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "%20 (en fazla ₺50)" ya da "₺25 indirim". */
function discountLabel(coupon: BusinessCoupon): string {
  if (coupon.discountType === 'FIXED_AMOUNT') {
    return `${money(coupon.discountValue)} indirim`;
  }
  const cap = coupon.maxDiscount ? ` (en fazla ${money(coupon.maxDiscount)})` : '';
  return `%${coupon.discountValue} indirim${cap}`;
}

function validityLabel(coupon: BusinessCoupon): string {
  if (coupon.startsAt && coupon.endsAt) {
    return `${formatDay(coupon.startsAt)} – ${formatDay(coupon.endsAt)}`;
  }
  if (coupon.startsAt) return `${formatDay(coupon.startsAt)} tarihinden itibaren`;
  if (coupon.endsAt) return `${formatDay(coupon.endsAt)} tarihine kadar`;
  return 'Süresiz';
}

function usageLabel(coupon: BusinessCoupon): string {
  const used = coupon._count?.redemptions ?? 0;
  return coupon.usageLimit ? `${used} / ${coupon.usageLimit} kullanım` : `${used} kullanım`;
}

function scopeLabel(coupon: BusinessCoupon): string {
  const parts: string[] = [];
  if (coupon.serviceIds.length > 0) parts.push(`${coupon.serviceIds.length} hizmet`);
  if (coupon.categoryIds.length > 0) parts.push(`${coupon.categoryIds.length} kategori`);
  return parts.length === 0 ? 'Tüm hizmetlerde geçerli' : `Yalnızca ${parts.join(' ve ')}`;
}

export default function CouponsPage() {
  const { data: business } = useOwnedBusiness();
  const { can, isLoading: permsLoading } = useMyPermissions();
  const qc = useQueryClient();
  const businessId = business?.id;

  const canView = can(PERMISSIONS.COUPONS_VIEW);
  const canManage = can(PERMISSIONS.COUPONS_MANAGE);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessCoupon | null>(null);
  const [removeTarget, setRemoveTarget] = useState<BusinessCoupon | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [removing, setRemoving] = useState(false);

  const couponsQuery = useQuery({
    queryKey: ['business-coupons', businessId],
    queryFn: () =>
      api.get<{ data: BusinessCoupon[] }>(`/api/businesses/${businessId}/coupons`).then(unwrap),
    enabled: !!businessId && canView,
  });

  const coupons = couponsQuery.data ?? [];

  if (!permsLoading && !canView) return <NoPermission />;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (coupon: BusinessCoupon) => {
    setEditing(coupon);
    setFormOpen(true);
  };

  const openRemove = (coupon: BusinessCoupon) => {
    setRemoveError('');
    setRemoveTarget(coupon);
  };

  const confirmRemove = async () => {
    if (!businessId || !removeTarget) return;
    setRemoveError('');
    setRemoving(true);
    try {
      await api.delete(`/api/businesses/${businessId}/coupons/${removeTarget.id}`);
      await qc.invalidateQueries({ queryKey: ['business-coupons', businessId] });
      setRemoveTarget(null);
    } catch (error) {
      // Kullanılmış kuponda sunucu 409 döner; mesajı olduğu gibi gösterip
      // pasifleştirmeyi öneriyoruz.
      setRemoveError(apiMessage(error, 'Kupon silinemedi.'));
    } finally {
      setRemoving(false);
    }
  };

  const deactivate = async () => {
    if (!businessId || !removeTarget) return;
    setRemoveError('');
    setRemoving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/coupons/${removeTarget.id}`, {
        isActive: false,
      });
      await qc.invalidateQueries({ queryKey: ['business-coupons', businessId] });
      setRemoveTarget(null);
    } catch (error) {
      setRemoveError(apiMessage(error, 'Kupon pasifleştirilemedi.'));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Kuponlar"
        subtitle="İndirim kodlarını tanımla, kullanım limitlerini belirle"
        right={
          canManage ? (
            <Button size="sm" onClick={openCreate} disabled={!businessId}>
              <Plus size={14} /> Kupon Ekle
            </Button>
          ) : undefined
        }
      />

      <p className="mb-4 rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
        Kupon kodu adisyon ekranında girilir ve indirimi <strong>sunucu hesaplar</strong>. Kupon
        yalnızca <strong>hizmet</strong> kalemlerine uygulanır; ürün satırları indirimin dışında
        kalır. Kodu müşteri küçük harfle yazsa da tutar: kod büyük harfe normalize edilir.
      </p>

      {!businessId || couponsQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : couponsQuery.isError ? (
        <PanelErrorBox message="Kuponlar yüklenemedi." onRetry={() => void couponsQuery.refetch()} />
      ) : coupons.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Tag size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">Henüz kupon tanımlanmamış.</p>
          <Button size="sm" variant="outline" className="mt-4" onClick={openCreate}>
            İlk kuponu ekle
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {coupons.map((coupon) => (
            <div key={coupon.id} className="p-4 flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p
                    className={cn(
                      'font-semibold text-sm tracking-wide',
                      !coupon.isActive && 'text-ink-dim',
                    )}
                  >
                    {coupon.code}
                  </p>
                  {!coupon.isActive && <Badge variant="warning">Pasif</Badge>}
                  {coupon.firstTimeOnly && <Badge variant="neutral">İlk ziyaret</Badge>}
                </div>

                {coupon.description && (
                  <p className="text-xs text-ink-mid mt-1">{coupon.description}</p>
                )}

                <p className="text-xs text-ink-dim mt-1">
                  {discountLabel(coupon)}
                  {coupon.minSubtotal > 0 ? ` · en az ${money(coupon.minSubtotal)}` : ''}
                  {coupon.perCustomerLimit
                    ? ` · müşteri başına ${coupon.perCustomerLimit}`
                    : ''}
                </p>

                <p className="text-xs text-ink-dim mt-0.5">
                  {validityLabel(coupon)} · {usageLabel(coupon)} · {scopeLabel(coupon)}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(coupon)}
                      aria-label="Kuponu düzenle"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openRemove(coupon)}
                      aria-label="Kuponu sil"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger"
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

      {businessId && (
        <CouponFormModal
          open={formOpen}
          businessId={businessId}
          editing={editing}
          onClose={() => setFormOpen(false)}
        />
      )}

      <Modal
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        title="Kuponu sil"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-mid leading-6">
            <strong className="text-ink">{removeTarget?.code}</strong> kuponu silinecek. Kupon daha
            önce kullanıldıysa sunucu silmeyi reddeder; bu durumda kuponu pasifleştirerek yeni
            kullanımları durdurabilirsiniz.
          </p>

          {removeError && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">
              <p>{removeError}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => void deactivate()}
                loading={removing}
              >
                Bunun yerine pasifleştir
              </Button>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setRemoveTarget(null)} className="flex-1">
              Vazgeç
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmRemove()}
              loading={removing}
              className="flex-1"
            >
              Sil
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── Kupon formu ─────────────────────────────────────────────────────────────

interface CouponForm {
  code: string;
  description: string;
  discountType: CouponDiscountType;
  /** Yüzdede düz sayı metni, sabit tutarda ₺ metni. */
  discountValue: string;
  /** ₺ metni — yalnızca yüzde indirimde anlamlı. */
  maxDiscount: string;
  /** ₺ metni. */
  minSubtotal: string;
  usageLimit: string;
  perCustomerLimit: string;
  /** "YYYY-MM-DD" — gönderilirken İstanbul gün başı/sonuna çevrilir. */
  startsAt: string;
  endsAt: string;
  firstTimeOnly: boolean;
  serviceIds: string[];
  categoryIds: string[];
  isActive: boolean;
}

const EMPTY_COUPON_FORM: CouponForm = {
  code: '',
  description: '',
  discountType: 'PERCENTAGE',
  discountValue: '10',
  maxDiscount: '',
  minSubtotal: '',
  usageLimit: '',
  perCustomerLimit: '',
  startsAt: '',
  endsAt: '',
  firstTimeOnly: false,
  serviceIds: [],
  categoryIds: [],
  isActive: true,
};

/** Boş metni null, doluyu pozitif tam sayı yapar. Geçersizse `undefined`. */
function optionalCount(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(value) || value < 1) return undefined;
  return value;
}

function CouponFormModal({
  open,
  businessId,
  editing,
  onClose,
}: {
  open: boolean;
  businessId: string;
  editing: BusinessCoupon | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CouponForm>(EMPTY_COUPON_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const servicesQuery = useQuery({
    queryKey: ['business-coupon-services', businessId],
    queryFn: () =>
      api.get<{ data: BusinessService[] }>(`/api/businesses/${businessId}/services`).then(unwrap),
    enabled: open,
  });

  const categoriesQuery = useQuery({
    queryKey: ['business-coupon-categories', businessId],
    queryFn: () =>
      api
        .get<{ data: BusinessServiceCategory[] }>(`/api/businesses/${businessId}/service-categories`)
        .then(unwrap),
    enabled: open,
  });

  const services = servicesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm(
      editing
        ? {
            code: editing.code,
            description: editing.description ?? '',
            discountType: editing.discountType,
            discountValue:
              editing.discountType === 'PERCENTAGE'
                ? String(editing.discountValue)
                : kurusToInput(editing.discountValue),
            maxDiscount: editing.maxDiscount ? kurusToInput(editing.maxDiscount) : '',
            minSubtotal: editing.minSubtotal > 0 ? kurusToInput(editing.minSubtotal) : '',
            usageLimit: editing.usageLimit ? String(editing.usageLimit) : '',
            perCustomerLimit: editing.perCustomerLimit ? String(editing.perCustomerLimit) : '',
            startsAt: editing.startsAt ? formatLocalDate(new Date(editing.startsAt)) : '',
            endsAt: editing.endsAt ? formatLocalDate(new Date(editing.endsAt)) : '',
            firstTimeOnly: editing.firstTimeOnly,
            serviceIds: editing.serviceIds,
            categoryIds: editing.categoryIds,
            isActive: editing.isActive,
          }
        : EMPTY_COUPON_FORM,
    );
  }, [open, editing]);

  const set = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toggleId = (key: 'serviceIds' | 'categoryIds', id: string) =>
    setForm((current) => ({
      ...current,
      [key]: current[key].includes(id)
        ? current[key].filter((item) => item !== id)
        : [...current[key], id],
    }));

  const isPercentage = form.discountType === 'PERCENTAGE';

  const submit = async () => {
    const code = form.code.trim();
    if (!code) {
      setError('Kupon kodu zorunludur.');
      return;
    }

    // Yüzde düz sayı, sabit tutar kuruş.
    let discountValue: number;
    if (isPercentage) {
      discountValue = Number.parseInt(form.discountValue, 10);
      if (!Number.isFinite(discountValue) || discountValue < 1 || discountValue > 100) {
        setError('Yüzde indirim 1 ile 100 arasında olmalıdır.');
        return;
      }
    } else {
      discountValue = parseAmountToKurus(form.discountValue);
      if (discountValue < 1) {
        setError('Sabit indirim tutarı sıfırdan büyük olmalıdır.');
        return;
      }
    }

    const usageLimit = optionalCount(form.usageLimit);
    if (usageLimit === undefined) {
      setError('Toplam kullanım limiti en az 1 olmalıdır.');
      return;
    }
    const perCustomerLimit = optionalCount(form.perCustomerLimit);
    if (perCustomerLimit === undefined) {
      setError('Müşteri başına limit en az 1 olmalıdır.');
      return;
    }
    if (form.startsAt && form.endsAt && form.endsAt < form.startsAt) {
      setError('Bitiş tarihi başlangıçtan önce olamaz.');
      return;
    }

    const maxDiscountKurus = parseAmountToKurus(form.maxDiscount);

    setError('');
    setSaving(true);
    try {
      const payload = {
        code,
        description: form.description.trim() || null,
        discountType: form.discountType,
        discountValue,
        // Üst sınır yalnızca yüzde indirimde anlamlı; sabit tutarda gönderilmez.
        maxDiscount: isPercentage && maxDiscountKurus > 0 ? maxDiscountKurus : null,
        minSubtotal: parseAmountToKurus(form.minSubtotal),
        usageLimit,
        perCustomerLimit,
        // Gün başı / gün sonu İstanbul saatiyle sabitlenir.
        startsAt: form.startsAt ? combineIstanbulDateTime(form.startsAt, '00:00') : null,
        endsAt: form.endsAt ? combineIstanbulDateTime(form.endsAt, '23:59') : null,
        firstTimeOnly: form.firstTimeOnly,
        serviceIds: form.serviceIds,
        categoryIds: form.categoryIds,
      };

      if (editing) {
        await api.patch(`/api/businesses/${businessId}/coupons/${editing.id}`, {
          ...payload,
          isActive: form.isActive,
        });
      } else {
        await api.post(`/api/businesses/${businessId}/coupons`, payload);
      }

      await qc.invalidateQueries({ queryKey: ['business-coupons', businessId] });
      onClose();
    } catch (err) {
      setError(apiMessage(err, 'Kupon kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Kuponu Düzenle' : 'Kupon Ekle'} size="md">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Kupon kodu"
            value={form.code}
            onChange={(event) => set('code', event.target.value)}
            placeholder="YENI20"
          />
          <Input
            label="Açıklama (isteğe bağlı)"
            value={form.description}
            onChange={(event) => set('description', event.target.value)}
            placeholder="Yeni müşteri indirimi"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-mid mb-2">İndirim türü</label>
          <div className="grid grid-cols-2 gap-2">
            {DISCOUNT_TYPES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => set('discountType', item.key)}
                className={cn(
                  'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                  form.discountType === item.key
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
              label={isPercentage ? 'İndirim oranı (%)' : 'İndirim tutarı (₺)'}
              type={isPercentage ? 'number' : 'text'}
              inputMode={isPercentage ? undefined : 'decimal'}
              min={isPercentage ? 1 : undefined}
              max={isPercentage ? 100 : undefined}
              value={form.discountValue}
              onChange={(event) => set('discountValue', event.target.value)}
              placeholder={isPercentage ? '20' : '50,00'}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              {isPercentage
                ? 'Yüzde değeri 1 ile 100 arasında olmalıdır.'
                : 'Adisyondan düşülecek sabit tutar.'}
            </p>
          </div>
          <div>
            <Input
              label="En fazla indirim (₺)"
              inputMode="decimal"
              value={form.maxDiscount}
              onChange={(event) => set('maxDiscount', event.target.value)}
              placeholder="Sınırsız"
              disabled={!isPercentage}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              Yalnızca yüzde indirimde kullanılır. Boş bırakılırsa üst sınır yoktur.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Asgari tutar (₺)"
            inputMode="decimal"
            value={form.minSubtotal}
            onChange={(event) => set('minSubtotal', event.target.value)}
            placeholder="0,00"
          />
          <Input
            label="Toplam kullanım limiti"
            type="number"
            min={1}
            value={form.usageLimit}
            onChange={(event) => set('usageLimit', event.target.value)}
            placeholder="Sınırsız"
          />
          <Input
            label="Müşteri başına limit"
            type="number"
            min={1}
            value={form.perCustomerLimit}
            onChange={(event) => set('perCustomerLimit', event.target.value)}
            placeholder="Sınırsız"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            label="Başlangıç tarihi"
            value={form.startsAt}
            onChange={(event) => set('startsAt', event.target.value)}
          />
          <DateField
            label="Bitiş tarihi"
            value={form.endsAt}
            onChange={(event) => set('endsAt', event.target.value)}
          />
        </div>

        <div>
          <p className="text-sm font-medium text-ink-mid mb-2">Geçerli hizmetler</p>
          <p className="text-xs text-ink-dim mb-2 leading-5">
            Hiçbir hizmet ve kategori seçilmezse kupon <strong>tüm hizmetlerde</strong> geçerlidir.
            Seçim yaparsanız kupon yalnızca işaretlenenlerde çalışır.
          </p>
          {services.length === 0 ? (
            <p className="text-xs text-ink-dim">Tanımlı hizmet yok.</p>
          ) : (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-border-soft divide-y divide-border-soft">
              {services.map((service) => (
                <label
                  key={service.id}
                  className="flex items-center justify-between gap-3 p-2.5 text-sm text-ink"
                >
                  <span className="truncate">{service.name}</span>
                  <input
                    type="checkbox"
                    checked={form.serviceIds.includes(service.id)}
                    onChange={() => toggleId('serviceIds', service.id)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="text-sm font-medium text-ink-mid mb-2">Geçerli kategoriler</p>
          {categories.length === 0 ? (
            <p className="text-xs text-ink-dim">Tanımlı kategori yok.</p>
          ) : (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-border-soft divide-y divide-border-soft">
              {categories.map((category) => (
                <label
                  key={category.id}
                  className="flex items-center justify-between gap-3 p-2.5 text-sm text-ink"
                >
                  <span className="truncate">{category.name}</span>
                  <input
                    type="checkbox"
                    checked={form.categoryIds.includes(category.id)}
                    onChange={() => toggleId('categoryIds', category.id)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border-soft divide-y divide-border-soft">
          <label className="flex items-center justify-between gap-3 p-3 text-sm text-ink">
            <span>Yalnızca ilk kez gelen müşteri kullanabilir</span>
            <input
              type="checkbox"
              checked={form.firstTimeOnly}
              onChange={(event) => set('firstTimeOnly', event.target.checked)}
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

        <p className="rounded-lg bg-surface-low p-3 text-xs leading-5 text-ink-mid">
          Kupon <strong>ürün satırlarına uygulanmaz</strong>: yalnızca hizmet kalemleri indirim
          matrahına girer. Adisyonda hizmet kalemi yoksa kupon kabul edilmez.
        </p>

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
