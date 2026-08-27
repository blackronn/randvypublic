'use client';
import { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import type { BusinessProduct } from '@/types';
import { Minus, Pencil, Plus, Trash2 } from 'lucide-react';

type Period = 'today' | 'week' | 'month' | 'all';
type PayMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'ONLINE' | 'OTHER';

interface CheckoutItem {
  id: string;
  subtotal: number;
  discount: number;
  tipAmount: number;
  total: number;
  paymentMethod: PayMethod;
  serviceName?: string;
  notes?: string;
  checkedOutAt: string;
  /** Kaydı olmayan müşteri için girilen ad; kalıcı müşteri kaydını değiştirmez. */
  guestName?: string | null;
  /** Tahsil edilen ve kalan tutar — sunucuda tahsilat kayıtlarından hesaplanır. */
  paidAmount?: number;
  dueAmount?: number;
  paymentStatus?: 'PENDING' | 'PARTIALLY_PAID' | 'PAID';
  items?: Array<{ id: string; nameSnapshot: string; quantity: number }>;
  staff?: { firstName: string; lastName: string };
  customer?: { firstName: string; lastName: string };
  manualCustomer?: { firstName: string; lastName: string | null } | null;
  appointment?: { id: string; startTime: string };
}

/**
 * Adisyona eklenen tek satır (form içi gösterim).
 *
 * Hizmet ve ürün aynı listede tutulur: kasada tek bir toplam var ve sunucu da
 * ikisini `items` içinde birlikte bekliyor. Ayrım `itemType` ile yapılır —
 * ürün satırı stoktan düşer, hizmet satırı düşmez.
 */
interface SaleLine {
  /** Satırı benzersiz kılan anahtar: `service:<id>` ya da `product:<id>`. */
  key: string;
  itemType: 'SERVICE' | 'PRODUCT';
  serviceId?: string;
  productId?: string;
  nameSnapshot: string;
  /** TL cinsinden tutulur; API'ye gönderilirken kuruşa çevrilir. */
  unitPrice: number;
  quantity: number;
  /** Satır bazlı indirim, TL. Şimdilik ekrandan girilmiyor. */
  discount: number;
  /** Ürün satırında kalan stok — eksiye düşerken uyarı göstermek için. */
  stockQuantity?: number;
}

/** Hizmet seçicide gereken en az alan. `price` TL (Decimal), kuruş değil. */
interface PanelServiceLite {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
}

interface Summary {
  totalRevenue: number;
  totalTips: number;
  /** Tahsil edilen toplam — adisyon tutarından değil, tahsilatlardan gelir. */
  totalCollected?: number;
  totalDue?: number;
  count: number;
}

interface CheckoutResponse {
  checkouts: CheckoutItem[];
  summary: Summary;
  total: number;
}

const PAY_LABEL: Record<PayMethod, string> = {
  CASH: 'Nakit', CARD: 'Kredi Kartı', TRANSFER: 'Havale', ONLINE: 'Online Ödeme', OTHER: 'Diğer',
};

const fmt = (kurus: number) =>
  `₺${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Adisyonun hizmet başlığı: kalemler varsa onlardan, yoksa eski tekil ada düşer. */
function lineLabel(checkout: CheckoutItem): string {
  if (checkout.items && checkout.items.length > 0) {
    return checkout.items
      .map((item) => (item.quantity > 1 ? `${item.nameSnapshot} ×${item.quantity}` : item.nameSnapshot))
      .join(' + ');
  }
  return checkout.serviceName || 'Satış';
}

/**
 * Müşteri adı. Kalıcı kayıt (kullanıcı ya da manuel müşteri) varsa o gösterilir;
 * yalnızca misafir adı girilmişse o kullanılır — misafir adı kalıcı kaydı ezmez.
 */
function customerLabel(checkout: CheckoutItem): string {
  if (checkout.customer) {
    return `${checkout.customer.firstName} ${checkout.customer.lastName ?? ''}`.trim();
  }
  if (checkout.manualCustomer) {
    return `${checkout.manualCustomer.firstName} ${checkout.manualCustomer.lastName ?? ''}`.trim();
  }
  return checkout.guestName?.trim() || 'İsimsiz müşteri';
}

function periodRange(p: Period) {
  const start = (d: Date) => { d.setHours(0,0,0,0); return d; };
  const end = (d: Date) => { d.setHours(23,59,59,999); return d; };
  if (p === 'today') {
    return { from: start(new Date()).toISOString(), to: end(new Date()).toISOString() };
  }
  if (p === 'week') {
    const d = new Date();
    const day = (d.getDay() + 6) % 7;
    const monday = new Date(d); monday.setDate(d.getDate() - day);
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
    return { from: start(monday).toISOString(), to: end(sunday).toISOString() };
  }
  if (p === 'month') {
    const d = new Date();
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: start(first).toISOString(), to: end(last).toISOString() };
  }
  return { from: '', to: '' };
}

export default function CheckoutPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const mode = sp.get('mode') === 'new' ? 'form' : 'list';
  const checkoutId = sp.get('edit') || undefined;

  if (mode === 'form') {
    return <CheckoutForm checkoutId={checkoutId} onDone={() => router.push('/business-panel/checkout')} />;
  }
  return <CheckoutList />;
}

// ─── LIST ──────────────────────────────────────────────────────────────────────
function CheckoutList() {
  const router = useRouter();
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();

  // Adisyon kesmek, kapanmis adisyonu duzeltmek ve iptal etmek ayri anahtarlar.
  const canCreate = can(PERMISSIONS.CHECKOUTS_CREATE);
  const canEditClosed = can(PERMISSIONS.CHECKOUTS_EDIT_CLOSED);
  const canCancel = can(PERMISSIONS.CHECKOUTS_CANCEL);

  const [period, setPeriod] = useState<Period>('today');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { from, to } = useMemo(() => periodRange(period), [period]);

  // mine=true → owner/staff sadece kendi checkout'larını görür
  const { data, isLoading } = useQuery({
    queryKey: ['checkouts', business?.id, period, 'mine'],
    queryFn: () =>
      api
        .get<{ data: CheckoutResponse }>(`/api/businesses/${business!.id}/checkouts`, {
          params: period === 'all' ? { mine: 'true' } : { from, to, mine: 'true' },
        })
        .then(unwrap),
    enabled: !!business,
  });

  const checkouts = data?.checkouts ?? [];
  const summary = data?.summary;

  const handleDelete = async (checkout: CheckoutItem) => {
    if (!business) return;
    const confirmed = window.confirm(
      'Adisyon iptal edilir ve kasa raporundan düşer. Kayıt geçmişte kalır, bağlı randevu silinmez. Devam edilsin mi?',
    );
    if (!confirmed) return;

    setDeletingId(checkout.id);
    try {
      await api.delete(`/api/businesses/${business.id}/checkouts/${checkout.id}`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['checkouts', business.id] }),
        qc.invalidateQueries({ queryKey: ['calendar', business.id] }),
        qc.invalidateQueries({ queryKey: ['business-today', business.id] }),
      ]);
    } catch (error: any) {
      window.alert(error?.response?.data?.message ?? 'Adisyon iptal edilemedi.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Adisyon & Satışlar"
        subtitle="Satış oluştur, tahsilat al ve geçmişi gör"
        right={
          canCreate ? (
            <Button size="sm" onClick={() => router.push('/business-panel/checkout?mode=new')}>
              Yeni Ödeme
            </Button>
          ) : undefined
        }
      />

      <div className="flex gap-1 bg-surface-low rounded-lg p-1 mb-4 w-fit">
        {([
          { v: 'today', label: 'Bugün' },
          { v: 'week', label: 'Hafta' },
          { v: 'month', label: 'Ay' },
          { v: 'all', label: 'Tümü' },
        ] as { v: Period; label: string }[]).map((p) => (
          <button
            key={p.v}
            onClick={() => setPeriod(p.v)}
            className={cn(
              'h-9 px-4 rounded-md text-sm font-medium',
              period === p.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {summary && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-border-soft p-4">
            <p className="text-xs text-ink-dim">Satış Tutarı</p>
            <p className="text-2xl font-bold mt-1">{fmt(summary.totalRevenue ?? 0)}</p>
          </div>
          <div className="bg-white rounded-xl border border-border-soft p-4">
            <p className="text-xs text-ink-dim">Tahsil Edilen</p>
            <p className="text-2xl font-bold mt-1 text-success">{fmt(summary.totalCollected ?? 0)}</p>
          </div>
          <div className="bg-white rounded-xl border border-border-soft p-4">
            <p className="text-xs text-ink-dim">Kalan Borç</p>
            <p className={cn('text-2xl font-bold mt-1', (summary.totalDue ?? 0) > 0 && 'text-danger')}>
              {fmt(summary.totalDue ?? 0)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-border-soft p-4">
            <p className="text-xs text-ink-dim">İşlem Sayısı</p>
            <p className="text-2xl font-bold mt-1">{summary.count ?? 0}</p>
            <p className="text-xs text-ink-dim mt-0.5">{fmt(summary.totalTips ?? 0)} bahşiş</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="bg-white rounded-xl border border-border-soft overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-ink-dim bg-surface-low">
              <tr>
                <th className="text-left p-3">Tarih</th>
                <th className="text-left p-3">Hizmet / Müşteri</th>
                <th className="text-left p-3">Personel</th>
                <th className="text-left p-3">Ödeme</th>
                <th className="text-right p-3">Ara Toplam</th>
                <th className="text-right p-3">İndirim</th>
                <th className="text-right p-3">Bahşiş</th>
                <th className="text-right p-3">Toplam</th>
                <th className="text-right p-3">Kalan</th>
                <th className="text-right p-3">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {checkouts.map((c) => (
                <tr key={c.id} className="hover:bg-surface-low/40">
                  <td className="p-3 whitespace-nowrap">
                    {new Date(c.checkedOutAt).toLocaleString('tr-TR', {
                      day: '2-digit', month: '2-digit', year: '2-digit',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </td>
                  <td className="p-3">
                    <p className="font-medium">{lineLabel(c)}</p>
                    <p className="text-xs text-ink-dim">{customerLabel(c)}</p>
                  </td>
                  <td className="p-3 text-ink-mid">
                    {c.staff ? `${c.staff.firstName} ${c.staff.lastName}` : '—'}
                  </td>
                  <td className="p-3"><Badge variant="neutral">{PAY_LABEL[c.paymentMethod] ?? c.paymentMethod}</Badge></td>
                  <td className="p-3 text-right">{fmt(c.subtotal ?? 0)}</td>
                  <td className="p-3 text-right text-ink-dim">
                    {c.discount > 0 ? `-${fmt(c.discount)}` : '—'}
                  </td>
                  <td className="p-3 text-right text-success">
                    {c.tipAmount > 0 ? `+${fmt(c.tipAmount)}` : '—'}
                  </td>
                  <td className="p-3 text-right font-semibold">{fmt(c.total ?? 0)}</td>
                  <td className="p-3 text-right">
                    {(c.dueAmount ?? 0) > 0 ? (
                      <span className="font-semibold text-danger">{fmt(c.dueAmount ?? 0)}</span>
                    ) : (
                      <Badge variant="success">Ödendi</Badge>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1">
                      {canEditClosed && (
                        <button
                          type="button"
                          onClick={() => router.push(`/business-panel/checkout?mode=new&edit=${c.id}`)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                          aria-label="Adisyonu düzenle"
                        >
                          <Pencil size={16} />
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(c)}
                          disabled={deletingId === c.id}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger disabled:opacity-50"
                          aria-label="Adisyonu iptal et"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {checkouts.length === 0 && (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-ink-dim">Bu dönemde işlem yok.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── FORM ──────────────────────────────────────────────────────────────────────
const PAY_METHODS: { key: PayMethod; label: string }[] = [
  { key: 'CASH', label: 'Nakit' },
  { key: 'CARD', label: 'Kredi Kartı' },
  { key: 'TRANSFER', label: 'Havale' },
  { key: 'ONLINE', label: 'Online' },
  { key: 'OTHER', label: 'Diğer' },
];

function CheckoutForm({ checkoutId, onDone }: { checkoutId?: string; onDone: () => void }) {
  const sp = useSearchParams();
  const router = useRouter();
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();

  // Kupon uygulamak adisyon kesmekten ayri bir anahtar.
  const canUseCoupon = can(PERMISSIONS.CHECKOUTS_COUPON);
  // Urun satmak ayri bir anahtar: hizmet kesebilen herkes urun satamaz
  // (stok duser ve kar marji etkilenir). Sunucu da ayni kontrolu yapiyor.
  const canSellProducts = can(PERMISSIONS.PRODUCTS_SELL);

  const appointmentId = sp.get('appointmentId') || undefined;
  const staffId = sp.get('staffId') || undefined;
  const customerId = sp.get('customerId') || undefined;
  const serviceName = sp.get('serviceName') || undefined;
  const prefill = sp.get('subtotal');

  const { data: checkout, isLoading: checkoutLoading } = useQuery({
    queryKey: ['checkout', business?.id, checkoutId],
    queryFn: () =>
      api
        .get<{ data: CheckoutItem }>(`/api/businesses/${business!.id}/checkouts/${checkoutId}`)
        .then(unwrap),
    enabled: !!business && !!checkoutId,
  });

  const [subtotal, setSubtotal] = useState(prefill ?? '0');
  const [discount, setDiscount] = useState('0');
  const [tipMode, setTipMode] = useState<'preset' | 'custom'>('preset');
  const [tipPreset, setTipPreset] = useState(0);
  const [tipCustom, setTipCustom] = useState('');
  const [method, setMethod] = useState<PayMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [editableServiceName, setEditableServiceName] = useState(serviceName ?? '');
  /** Seçilen hizmet ve ürünler. Doluysa tutar bunlardan hesaplanır. */
  const [lines, setLines] = useState<SaleLine[]>([]);
  /** Açık seçici: hizmet mi ürün mü. Aynı anda tek liste açılır. */
  const [picker, setPicker] = useState<'service' | 'product' | null>(null);
  /** USB barkod okuyucu / elle kod girisi. Okuyucular kodu yazip Enter basar. */
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeBusy, setBarcodeBusy] = useState(false);

  const addByBarcode = async () => {
    const code = barcodeInput.trim();
    if (!code || !business || barcodeBusy) return;
    setBarcodeBusy(true);
    setBarcodeError(null);
    try {
      const found = await api
        .get<{ data: BusinessProduct | null }>(
          `/api/businesses/${business.id}/products/by-barcode/${encodeURIComponent(code)}`,
        )
        .then(unwrap);
      if (!found) {
        setBarcodeError(`"${code}" kayıtlı değil — ürünü önce Ürünler sayfasından ekleyin.`);
        return;
      }
      if (found.isConsumable) {
        setBarcodeError(`${found.name} sarf malzemesi; satılamaz.`);
        return;
      }
      if (!found.isActive) {
        setBarcodeError(`${found.name} arşivlenmiş; satılamaz.`);
        return;
      }
      addProductLine(found);
      setBarcodeInput('');
    } catch {
      setBarcodeError('Barkod sorgulanamadı; bağlantıyı kontrol edin.');
    } finally {
      setBarcodeBusy(false);
    }
  };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  /** Kupon kodu. İndirim SUNUCUDA hesaplanır; burada hesap yapılmaz. */
  const [couponCode, setCouponCode] = useState('');
  /** Kuponlu kayıt sonrası sunucudan dönen adisyon — indirim/toplam buradan okunur. */
  const [savedCheckout, setSavedCheckout] = useState<CheckoutItem | null>(null);

  // Kalem dökümü yalnızca yeni adisyonda yazılabilir: PATCH ucu `items`
  // kabul etmiyor, düzenlemede seçim sessizce kaybolurdu.
  const { data: services } = useQuery({
    queryKey: ['business-services-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: PanelServiceLite[] }>(`/api/businesses/${business!.id}/services/manage`)
        .then(unwrap),
    enabled: !!business && !checkoutId,
  });

  const { data: products } = useQuery({
    queryKey: ['business-products', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessProduct[] }>(`/api/businesses/${business!.id}/products`)
        .then(unwrap),
    // Stok yetkisi olmayan personelde 403 döner; sessizce ürünsüz çalışır.
    retry: false,
    enabled: !!business && !checkoutId && canSellProducts,
  });

  const activeServices = useMemo(
    () => (services ?? []).filter((service) => service.isActive),
    [services],
  );

  /**
   * Satılabilir ürünler. Sarf malzeme (`isConsumable`) DIŞARIDA bırakılır:
   * boya, folyo gibi şeyler müşteriye satılmaz, hizmet yapılınca stoktan düşer.
   */
  const sellableProducts = useMemo(
    () => (products ?? []).filter((product) => product.isActive && !product.isConsumable),
    [products],
  );

  /** Aynı satır tekrar eklenirse adet artar; liste şişmez. */
  const addLine = (line: Omit<SaleLine, 'quantity' | 'discount'>) => {
    setLines((current) => {
      if (current.some((item) => item.key === line.key)) {
        return current.map((item) =>
          item.key === line.key ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...current, { ...line, quantity: 1, discount: 0 }];
    });
  };

  const addServiceLine = (service: PanelServiceLite) =>
    addLine({
      key: `service:${service.id}`,
      itemType: 'SERVICE',
      serviceId: service.id,
      nameSnapshot: service.name,
      unitPrice: service.price,
    });

  const addProductLine = (product: BusinessProduct) =>
    addLine({
      key: `product:${product.id}`,
      itemType: 'PRODUCT',
      productId: product.id,
      nameSnapshot: product.name,
      // Ürün fiyatları kuruş; ekranda TL tutuluyor.
      unitPrice: product.salePrice / 100,
      stockQuantity: product.stockQuantity,
    });

  const changeQuantity = (key: string, delta: number) => {
    setLines((current) =>
      current
        .map((line) =>
          line.key === key ? { ...line, quantity: Math.max(0, line.quantity + delta) } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  };

  const removeLine = (key: string) =>
    setLines((current) => current.filter((line) => line.key !== key));

  useEffect(() => {
    if (prefill) setSubtotal(prefill);
  }, [prefill]);

  useEffect(() => {
    if (!checkout) return;
    setSubtotal(String(checkout.subtotal / 100));
    setDiscount(String(checkout.discount / 100));
    setMethod(checkout.paymentMethod);
    setNotes(checkout.notes ?? '');
    setEditableServiceName(checkout.serviceName ?? '');
    if (checkout.tipAmount > 0) {
      setTipMode('custom');
      setTipCustom(String(checkout.tipAmount / 100));
    } else {
      setTipMode('preset');
      setTipPreset(0);
      setTipCustom('');
    }
  }, [checkout]);

  // Kalem varsa tutar alanı kilitlenir; ara toplam kalemlerden gelir.
  const linesSubtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const sub = lines.length > 0 ? linesSubtotal : (parseFloat(subtotal) || 0);
  const disc = parseFloat(discount) || 0;
  const tipAmt = tipMode === 'preset'
    ? Math.round((sub * tipPreset) / 100 * 100) / 100
    : (parseFloat(tipCustom) || 0);
  const total = Math.max(0, sub - disc + tipAmt);

  // Kupon yalnızca kalem dökümü olan YENİ adisyonda uygulanabilir: sunucu
  // kalemsiz adisyonda 422 döner, PATCH ucu ise couponCode kabul etmiyor.
  const couponAllowed = !checkoutId && lines.length > 0;
  const trimmedCoupon = couponCode.trim();

  const handleSave = async () => {
    if (!business) return;
    if (sub <= 0) { setError('Tutar girin.'); return; }
    setError('');
    setSaving(true);
    try {
      const payload = {
        appointmentId,
        staffId,
        customerId,
        subtotal: Math.round(sub * 100),
        discount: Math.round(disc * 100),
        tipAmount: Math.round(tipAmt * 100),
        paymentMethod: method,
        notes: notes.trim() || undefined,
        serviceName: editableServiceName.trim() || null,
        // Kupon kodu: indirimi sunucu hesaplar, istemci tutar göndermez.
        couponCode: couponAllowed && trimmedCoupon ? trimmedCoupon : undefined,
        // Kalem dökümü. Ekranda tutarlar TL, sunucuda kuruş. Kalem varsa
        // sunucu toplamı BUNLARDAN yeniden hesaplar.
        items: lines.length > 0
          ? lines.map((line) => ({
              itemType: line.itemType,
              serviceId: line.serviceId,
              // Ürün satırında sunucu alış fiyatını ve KDV'yi kendi okuyup
              // damgalıyor; istemci maliyet göndermez.
              productId: line.productId,
              nameSnapshot: line.nameSnapshot,
              unitPrice: Math.round(line.unitPrice * 100),
              quantity: line.quantity,
              discount: Math.round(line.discount * 100),
            }))
          : undefined,
      };
      if (checkoutId) {
        await api.patch(`/api/businesses/${business.id}/checkouts/${checkoutId}`, {
          subtotal: payload.subtotal,
          discount: payload.discount,
          tipAmount: payload.tipAmount,
          paymentMethod: payload.paymentMethod,
          notes: payload.notes || null,
          serviceName: payload.serviceName,
        });
        await qc.invalidateQueries({ queryKey: ['checkouts', business.id] });
        await qc.invalidateQueries({ queryKey: ['calendar', business.id] });
        onDone();
        return;
      }

      const created = await api
        .post<{ data: CheckoutItem }>(`/api/businesses/${business.id}/checkouts`, payload)
        .then(unwrap);
      await qc.invalidateQueries({ queryKey: ['checkouts', business.id] });
      await qc.invalidateQueries({ queryKey: ['calendar', business.id] });
      // Kupon kullanıldıysa listeye dönmeden önce sunucunun hesapladığı
      // indirim ve toplam gösterilir.
      if (payload.couponCode) {
        setSavedCheckout(created);
        return;
      }
      onDone();
    } catch (e: any) {
      setError(e?.response?.data?.message ?? (checkoutId ? 'Adisyon güncellenemedi.' : 'Ödeme alınamadı.'));
    } finally {
      setSaving(false);
    }
  };

  if (checkoutId && checkoutLoading) {
    return <div className="p-6 sm:p-8 max-w-2xl"><Skeleton className="h-[640px]" /></div>;
  }

  // Kuponlu adisyon kaydedildikten sonra: değerler SUNUCUDAN dönen kayıttan
  // okunur, istemcide yeniden hesaplanmaz.
  if (savedCheckout) {
    return (
      <div className="p-6 sm:p-8 max-w-2xl">
        <PanelHeader
          title="Adisyon Oluşturuldu"
          subtitle={`${trimmedCoupon} kuponu uygulandı`}
        />

        <div className="bg-white rounded-xl border border-border-soft p-5 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-dim">Ara Toplam</span>
            <span className="font-medium">{fmt(savedCheckout.subtotal ?? 0)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-dim">İndirim (kupon dahil)</span>
            <span className="font-medium text-danger">-{fmt(savedCheckout.discount ?? 0)}</span>
          </div>
          {(savedCheckout.tipAmount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-dim">Bahşiş</span>
              <span className="font-medium text-success">+{fmt(savedCheckout.tipAmount)}</span>
            </div>
          )}
          <div className="border-t border-border-soft pt-2 mt-2 flex justify-between text-base">
            <span className="font-semibold">Toplam</span>
            <span className="font-bold text-primary">{fmt(savedCheckout.total ?? 0)}</span>
          </div>
        </div>

        <p className="mt-3 text-xs text-ink-dim leading-5">
          İndirim tutarı kupon kurallarına göre sunucuda hesaplandı; buradaki rakamlar kaydedilen
          adisyondan okunuyor.
        </p>

        <Button className="mt-4" onClick={onDone}>
          Adisyon listesine dön
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 max-w-2xl">
      <PanelHeader
        title={checkoutId ? 'Adisyonu Düzenle' : 'Yeni Adisyon'}
        subtitle={checkoutId ? 'Finansal kayıt bilgilerini güncelle' : (serviceName ? `${serviceName}` : 'Yeni ödeme oluştur')}
        right={
          <Button size="sm" variant="ghost" onClick={() => router.push('/business-panel/checkout')}>
            ← Geri
          </Button>
        }
      />

      <div className="space-y-5">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Hizmet / İşlem Adı</label>
          <input
            type="text"
            value={editableServiceName}
            onChange={(e) => setEditableServiceName(e.target.value)}
            placeholder="Örn. Saç kesimi"
            className="w-full p-3 bg-white rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
          />
        </div>

        {/* Kalemler — döküm yalnızca yeni adisyonda yazılabilir */}
        {!checkoutId && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim">
                Kalemler
              </label>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={picker === 'service' ? 'primary' : 'outline'}
                  onClick={() => setPicker((open) => (open === 'service' ? null : 'service'))}
                >
                  <Plus size={14} /> Hizmet
                </Button>
                {canSellProducts && (
                  <Button
                    size="sm"
                    variant={picker === 'product' ? 'primary' : 'outline'}
                    onClick={() => setPicker((open) => (open === 'product' ? null : 'product'))}
                  >
                    <Plus size={14} /> Ürün
                  </Button>
                )}
              </div>
            </div>

            {picker === 'service' && (
              <div className="bg-white rounded-lg border border-border-soft divide-y divide-border-soft max-h-64 overflow-y-auto mb-2">
                {activeServices.map((service) => (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => addServiceLine(service)}
                    className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-surface-low/50"
                  >
                    <span className="text-sm font-medium truncate">{service.name}</span>
                    <span className="text-sm text-ink-dim shrink-0">₺{service.price.toFixed(2)}</span>
                  </button>
                ))}
                {activeServices.length === 0 && (
                  <p className="p-4 text-center text-sm text-ink-dim">Tanımlı aktif hizmet yok.</p>
                )}
              </div>
            )}

            {picker === 'product' && (
              <div className="bg-white rounded-lg border border-border-soft divide-y divide-border-soft max-h-64 overflow-y-auto mb-2">
                {/* USB okuyucu icin: okuyucular kodu klavye gibi yazip Enter
                    gonderir; alan odaktayken okut, urun dogrudan sepete duser. */}
                <div className="p-2">
                  <input
                    value={barcodeInput}
                    onChange={(e) => { setBarcodeInput(e.target.value); setBarcodeError(null); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void addByBarcode();
                      }
                    }}
                    placeholder="Barkod okut veya yaz, Enter'a bas"
                    className="w-full rounded-md border border-border-soft px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                    disabled={barcodeBusy}
                  />
                  {barcodeError && (
                    <p className="mt-1 text-xs text-danger" role="alert">{barcodeError}</p>
                  )}
                </div>
                {sellableProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProductLine(product)}
                    className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-surface-low/50"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium truncate">{product.name}</span>
                      {/* Stok bilgisi seçim anında görünsün: kasada "var mı?"
                          diye ürünler ekranına gidip gelmek gerekmesin. */}
                      <span
                        className={cn(
                          'block text-xs mt-0.5',
                          product.stockQuantity <= 0 ? 'text-danger' : 'text-ink-dim',
                        )}
                      >
                        Stok: {product.stockQuantity} {product.unit}
                      </span>
                    </span>
                    <span className="text-sm text-ink-dim shrink-0">
                      ₺{(product.salePrice / 100).toFixed(2)}
                    </span>
                  </button>
                ))}
                {sellableProducts.length === 0 && (
                  <p className="p-4 text-center text-sm text-ink-dim">
                    Satılabilir ürün yok. Ürünler ekranından ekleyebilirsin.
                  </p>
                )}
              </div>
            )}

            {lines.length > 0 && (
              <div className="bg-white rounded-lg border border-border-soft divide-y divide-border-soft">
                {lines.map((line) => (
                  <div key={line.key} className="flex items-center gap-3 p-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {line.nameSnapshot}
                        {line.itemType === 'PRODUCT' && (
                          <Badge variant="neutral" className="ml-2 align-middle">Ürün</Badge>
                        )}
                      </p>
                      <p className="text-xs text-ink-dim mt-0.5">
                        ₺{line.unitPrice.toFixed(2)} / adet
                        {/* Stok eksiye düşecekse uyar ama ENGELLEME: kasada
                            müşteri beklerken satışı reddetmek, sayımı eksik olan
                            işletmeyi çalışamaz hale getirir (sunucu da izin verir). */}
                        {line.itemType === 'PRODUCT'
                          && line.stockQuantity !== undefined
                          && line.quantity > line.stockQuantity && (
                          <span className="text-danger"> · stok yetersiz ({line.stockQuantity})</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.key, -1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border-soft text-ink-dim hover:border-primary/40 hover:text-primary"
                        aria-label="Adedi azalt"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-7 text-center text-sm font-semibold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.key, 1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border-soft text-ink-dim hover:border-primary/40 hover:text-primary"
                        aria-label="Adedi artır"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <span className="w-24 text-right text-sm font-semibold shrink-0">
                      ₺{(line.unitPrice * line.quantity).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger shrink-0"
                      aria-label="Kalemi kaldır"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tutar */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">
            {lines.length > 0 ? 'Tutar (Kalemlerden Hesaplandı)' : 'Tutar'}
          </label>
          <div
            className={cn(
              'flex items-center border border-border-soft rounded-lg px-4 focus-within:border-primary',
              lines.length > 0 ? 'bg-surface-low' : 'bg-white',
            )}
          >
            <span className="text-lg text-ink-dim mr-2">₺</span>
            <input
              type="text"
              inputMode="decimal"
              value={lines.length > 0 ? linesSubtotal.toFixed(2) : subtotal}
              onChange={(e) => setSubtotal(e.target.value)}
              readOnly={lines.length > 0}
              placeholder="0.00"
              className="flex-1 py-3 text-2xl font-bold bg-transparent outline-none"
            />
          </div>
        </div>

        {/* İndirim */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">İndirim</label>
          <div className="flex items-center bg-white border border-border-soft rounded-lg px-3 focus-within:border-primary max-w-xs">
            <span className="text-ink-dim mr-1.5">₺</span>
            <input
              type="text"
              inputMode="decimal"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="0.00"
              className="flex-1 py-2.5 text-sm bg-transparent outline-none"
            />
          </div>
        </div>

        {/* Kupon — yalnızca yeni adisyonda, kalem dökümü varken ve yetkiliyken */}
        {!checkoutId && canUseCoupon && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">
              Kupon Kodu (isteğe bağlı)
            </label>
            <div
              className={cn(
                'flex items-center border border-border-soft rounded-lg px-3 max-w-xs focus-within:border-primary',
                couponAllowed ? 'bg-white' : 'bg-surface-low',
              )}
            >
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                disabled={!couponAllowed}
                placeholder={couponAllowed ? 'YENI20' : 'Önce hizmet ekleyin'}
                className="flex-1 py-2.5 text-sm tracking-wide bg-transparent outline-none disabled:cursor-not-allowed"
              />
            </div>
            <p className="text-xs text-ink-dim mt-1.5 leading-5">
              {couponAllowed
                ? 'İndirimi sunucu hesaplar; kaydettikten sonra oluşan adisyonun indirim ve toplam değerleri gösterilir. Kupon yalnızca hizmet kalemlerine uygulanır, ürün satırlarına uygulanmaz.'
                : 'Kupon yalnızca kalem dökümü olan adisyona uygulanabilir: kupon kısıtları (hizmet/kategori) kalemler olmadan değerlendirilemez. Yukarıdan hizmet ekleyince bu alan açılır.'}
            </p>
          </div>
        )}

        {/* Bahşiş */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Bahşiş</label>
          <div className="flex flex-wrap gap-2">
            {[0, 10, 15, 20].map((p) => {
              const active = tipMode === 'preset' && tipPreset === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => { setTipMode('preset'); setTipPreset(p); }}
                  className={cn(
                    'flex-1 min-w-[80px] py-2.5 rounded-lg border-2 text-sm font-semibold transition-colors',
                    active
                      ? 'bg-primary border-primary text-white'
                      : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                  )}
                >
                  {p === 0 ? 'Yok' : `%${p}`}
                  {p > 0 && active && (
                    <div className="text-[10px] font-normal opacity-85 mt-0.5">
                      ₺{(sub * p / 100).toFixed(2)}
                    </div>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setTipMode('custom')}
              className={cn(
                'flex-1 min-w-[80px] py-2.5 rounded-lg border-2 text-sm font-semibold transition-colors',
                tipMode === 'custom'
                  ? 'bg-primary border-primary text-white'
                  : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
              )}
            >
              Özel
            </button>
          </div>
          {tipMode === 'custom' && (
            <div className="flex items-center bg-white border border-border-soft rounded-lg px-3 mt-2 max-w-xs focus-within:border-primary">
              <span className="text-ink-dim mr-1.5">₺</span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={tipCustom}
                onChange={(e) => setTipCustom(e.target.value)}
                placeholder="0.00"
                className="flex-1 py-2.5 text-sm bg-transparent outline-none"
              />
            </div>
          )}
        </div>

        {/* Ödeme yöntemi */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Ödeme Yöntemi</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PAY_METHODS.map((m) => {
              const active = method === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMethod(m.key)}
                  className={cn(
                    'py-3 rounded-lg border-2 text-sm font-semibold transition-colors',
                    active
                      ? 'bg-primary border-primary text-white'
                      : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Not */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Not (isteğe bağlı)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Müşteri için not..."
            rows={2}
            className="w-full p-3 bg-white rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary resize-none"
          />
        </div>

        {/* Özet */}
        <div className="bg-surface-low rounded-lg p-4 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-dim">Ara Toplam</span>
            <span className="font-medium">₺{sub.toFixed(2)}</span>
          </div>
          {disc > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-dim">İndirim</span>
              <span className="font-medium text-danger">-₺{disc.toFixed(2)}</span>
            </div>
          )}
          {tipAmt > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-dim">Bahşiş</span>
              <span className="font-medium text-success">+₺{tipAmt.toFixed(2)}</span>
            </div>
          )}
          <div className="border-t border-border-soft pt-2 mt-2 flex justify-between text-base">
            <span className="font-semibold">Toplam</span>
            <span className="font-bold text-primary">₺{total.toFixed(2)}</span>
          </div>
          {couponAllowed && trimmedCoupon && (
            <p className="text-xs text-ink-dim leading-5 pt-1">
              Kupon indirimi bu özete dahil değil: tutarı sunucu hesaplar ve kaydedince kesin toplam
              gösterilir.
            </p>
          )}
        </div>

        {error && (
          <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{error}</p>
        )}

        <Button onClick={handleSave} loading={saving} fullWidth size="lg">
          {checkoutId ? `Değişiklikleri Kaydet · ₺${total.toFixed(2)}` : `Tahsil Et · ₺${total.toFixed(2)}`}
        </Button>
      </div>
    </div>
  );
}
