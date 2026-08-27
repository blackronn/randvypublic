import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { format, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { tr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { LoadingSpinner } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { getApiError } from '@/utils/api-error';
import type { PaymentMethod } from '@/constants/payment';
import { withPermission } from '@/components/PermissionGate';
import { PERM } from '@/constants/permissions';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';

// ─── Types ─────────────────────────────────────────────────────────────────────
type FilterPeriod = 'today' | 'week' | 'month' | 'all';
/** Ortak sabitten türetilir; yeni yöntem eklenince buradaki haritalar derlemede zorlanır. */
type PayMethod = PaymentMethod;
type Mode = 'list' | 'form' | 'receipt';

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
  items?: Array<{ id: string; nameSnapshot: string; quantity: number }>;
  staff?: { firstName: string; lastName: string };
  customer?: { firstName: string; lastName: string };
  manualCustomer?: { firstName: string; lastName: string | null } | null;
  appointment?: { startTime: string };
}

/** Adisyonun hizmet başlığı: kalemler varsa onlardan, yoksa eski tekil ada düşer. */
function checkoutTitle(checkout: CheckoutItem): string {
  if (checkout.items && checkout.items.length > 0) {
    return checkout.items
      .map((item) => (item.quantity > 1 ? `${item.nameSnapshot} ×${item.quantity}` : item.nameSnapshot))
      .join(' + ');
  }
  if (checkout.serviceName) return checkout.serviceName;
  if (checkout.customer) {
    return `${checkout.customer.firstName} ${checkout.customer.lastName ?? ''}`.trim();
  }
  if (checkout.manualCustomer) {
    return `${checkout.manualCustomer.firstName} ${checkout.manualCustomer.lastName ?? ''}`.trim();
  }
  return checkout.guestName?.trim() || 'Satış';
}

/**
 * Adisyondaki tek satır (form içi gösterim).
 *
 * Hizmet ve ürün aynı listede: kasada tek toplam var ve sunucu ikisini `items`
 * içinde birlikte bekliyor. Ürün satırı stoktan düşer, hizmet satırı düşmez.
 */
interface SaleLine {
  /** Satırı benzersiz kılan anahtar: `service:<id>` ya da `product:<id>`. */
  key: string;
  itemType: 'SERVICE' | 'PRODUCT';
  serviceId?: string;
  productId?: string;
  nameSnapshot: string;
  /** TL cinsinden; API'ye gönderilirken kuruşa çevrilir. */
  unitPrice: number;
  quantity: number;
  discount: number;
  /** Ürün satırında kalan stok — eksiye düşerken uyarmak için. */
  stockQuantity?: number;
}

interface PanelServiceLite {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
}

/** Ürün seçicide gereken en az alan. Fiyatlar KURUŞ. */
interface PanelProductLite {
  id: string;
  name: string;
  unit: string;
  salePrice: number;
  stockQuantity: number;
  isConsumable: boolean;
  isActive: boolean;
}

/** Satisi yapan personel secimi icin gereken en az alan. */
interface PanelStaffLite {
  id: string;
  firstName: string;
  lastName: string;
  color?: string | null;
  isActive?: boolean;
}

/**
 * Isletmenin musteri defterindeki kayit. `/customers` ucu `manualCustomer`
 * dondurur; adisyona `manualCustomerId` olarak yazilir.
 */
interface PanelCustomerLite {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  isBlocked?: boolean;
}

interface Summary {
  totalRevenue: number;
  totalTips: number;
  totalSubtotal: number;
  totalDiscount: number;
  count: number;
}

// Kart rozeti dar olduğu için ortak sabitteki uzun adlar yerine kısa etiketler kullanılır.
const PAY_LABEL: Record<PayMethod, string> = {
  CASH: 'Nakit', CARD: 'Kart', TRANSFER: 'Havale', ONLINE: 'Online', OTHER: 'Diğer',
};
const PAY_COLOR: Record<PayMethod, string> = {
  CASH: '#10b981', CARD: '#6C47FF', TRANSFER: '#0ea5e9', ONLINE: '#3b82f6', OTHER: '#f59e0b',
};

function apiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const candidate = error as {
    message?: unknown;
    response?: { data?: { message?: unknown } };
  };
  if (typeof candidate.response?.data?.message === 'string') return candidate.response.data.message;
  return typeof candidate.message === 'string' ? candidate.message : fallback;
}

// ───────────────────────────────────────────────────────────────────────────────
// MAIN SCREEN
// ───────────────────────────────────────────────────────────────────────────────
function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { businessId, business } = useOwnedBusiness();
  const params = useLocalSearchParams<{
    appointmentId?: string; staffId?: string; customerId?: string;
    subtotal?: string; serviceName?: string; mode?: string;
    /** Borç Takibi'nden gelince doğrudan bu adisyonun fişi açılır. */
    checkoutId?: string;
  }>();

  const [mode, setMode] = useState<Mode>(params.mode === 'new' ? 'form' : 'list');
  const [receipt, setReceipt] = useState<CheckoutItem | null>(null);
  const [editingCheckout, setEditingCheckout] = useState<CheckoutItem | null>(null);
  const [period, setPeriod] = useState<FilterPeriod>('today');
  // Track a key to force-remount CheckoutForm when navigating from calendar
  const [formKey, setFormKey] = useState(0);
  /** Fis, baska bir ekrandan (Borç Takibi) tek adisyon icin mi acildi? */
  const openedFromLinkRef = useRef(false);

  // When params change (e.g. navigating from calendar), switch to form mode
  useEffect(() => {
    if (params.mode === 'new') {
      setEditingCheckout(null);
      setMode('form');
      setFormKey((k) => k + 1); // force remount so prefillSubtotal updates
    }
  }, [params.mode, params.appointmentId]);

  // Borç Takibi'nden belirli bir adisyona gelindiğinde onu çekip fişi göster.
  // Liste sorgusu dönemle sınırlı olduğu için adisyon orada olmayabilir.
  useEffect(() => {
    if (!params.checkoutId || !businessId) return;
    let cancelled = false;
    void api
      .get<{ data: CheckoutItem }>(`/api/businesses/${businessId}/checkouts/${params.checkoutId}`)
      .then((res) => {
        const found = res.data?.data ?? (res.data as unknown as CheckoutItem);
        if (cancelled || !found) return;
        openedFromLinkRef.current = true;
        setReceipt(found);
        setMode('receipt');
      })
      .catch(() => {
        Toast.show({ type: 'error', text1: 'Adisyon açılamadı' });
      });
    return () => { cancelled = true; };
  }, [params.checkoutId, businessId]);

  // ── List query ──
  const { from, to } = (() => {
    const now = new Date();
    switch (period) {
      case 'today': return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
      case 'week':  return { from: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), to: endOfWeek(now, { weekStartsOn: 1 }).toISOString() };
      case 'month': return { from: startOfMonth(now).toISOString(), to: endOfMonth(now).toISOString() };
      default: return { from: '', to: '' };
    }
  })();
  // mine=true → owner/staff sadece kendi yaptığı ödemeleri görür.
  // STAFF backend tarafında zorla filtrelenir; owner için bu flag gerekli.
  const baseQs = period !== 'all' ? `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&` : '';
  const qs = `?${baseQs}mine=true`;

  const { data, isLoading } = useApiQuery<{ checkouts: CheckoutItem[]; summary: Summary }>(
    ['biz-checkouts', businessId, period, 'mine'],
    `/api/businesses/${businessId}/checkouts${qs}`,
    { enabled: !!businessId && mode === 'list' },
  );

  // ── Handlers ──
  const invalidateCheckoutData = () => {
    void qc.invalidateQueries({ queryKey: ['biz-checkouts', businessId] });
    void qc.invalidateQueries({ queryKey: ['business-calendar'] });
    void qc.invalidateQueries({ queryKey: ['biz-today'] });
    void qc.invalidateQueries({ queryKey: ['biz-stats'] });
    void qc.invalidateQueries({ queryKey: ['biz-pending'] });
    void qc.invalidateQueries({ queryKey: ['business-appointments'] });
  };

  const handleFormDone = (saved: CheckoutItem) => {
    setEditingCheckout(null);
    setReceipt(saved);
    setMode('receipt');
    // Tüm randevu/takvim/istatistik query'lerini yenile —
    // randevu COMPLETED'a geçtiği için her ekran taze veri görmeli
    invalidateCheckoutData();
  };

  const handleReceiptClose = () => {
    // Borç Takibi'nden tek bir adisyon için gelindiyse kapatınca oraya dönülür;
    // adisyon listesine düşmek kullanıcıyı geldiği yerden koparıyordu.
    if (openedFromLinkRef.current) {
      openedFromLinkRef.current = false;
      router.back();
      return;
    }
    setReceipt(null);
    setEditingCheckout(null);
    setMode('list');
    router.setParams({}); // clear URL params
  };

  const handleReceiptEdit = () => {
    if (!receipt) return;
    setEditingCheckout(receipt);
    setFormKey((key) => key + 1);
    setMode('form');
  };

  const handleReceiptDelete = () => {
    if (!receipt || !businessId) return;
    Alert.alert(
      'Adisyon iptal edilsin mi?',
      'Adisyon iptal edilir ve kasa raporundan düşer. Kayıt geçmişte kalır, bağlı randevu silinmez.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await api.delete(`/api/businesses/${businessId}/checkouts/${receipt.id}`);
                invalidateCheckoutData();
                handleReceiptClose();
                Toast.show({ type: 'success', text1: 'Adisyon iptal edildi' });
              } catch (error: unknown) {
                Toast.show({
                  type: 'error',
                  text1: apiErrorMessage(error, 'Adisyon iptal edilemedi'),
                });
              }
            })();
          },
        },
      ],
    );
  };

  // ──────────────────────────────────────────────────────────────────────────
  // ── MODE: receipt ──
  // ──────────────────────────────────────────────────────────────────────────
  if (mode === 'receipt' && receipt) {
    return (
      <ReceiptView
        insetsTop={insets.top}
        checkout={receipt}
        businessName={business?.name ?? 'İşletme'}
        businessAddress={business?.address
          ? `${business.address.street ?? ''} ${business.address.district ?? ''} ${business.address.city ?? ''}`.trim()
          : undefined}
        onClose={handleReceiptClose}
        onEdit={handleReceiptEdit}
        onDelete={handleReceiptDelete}
      />
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // ── MODE: form ──
  // ──────────────────────────────────────────────────────────────────────────
  if (mode === 'form') {
    return (
      <View style={[s.container, { paddingTop: insets.top }]}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => { setEditingCheckout(null); setMode('list'); router.setParams({}); }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="x" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>{editingCheckout ? 'Adisyonu Düzenle' : 'Yeni Adisyon'}</Text>
          <View style={{ width: 22 }} />
        </View>

        <CheckoutForm
          key={formKey}
          businessId={businessId!}
          checkout={editingCheckout ?? undefined}
          appointmentId={params.appointmentId}
          staffId={params.staffId}
          customerId={params.customerId}
          prefillSubtotal={params.subtotal ? parseFloat(params.subtotal) : undefined}
          serviceName={params.serviceName}
          onDone={handleFormDone}
        />
      </View>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // ── MODE: list ──
  // ──────────────────────────────────────────────────────────────────────────
  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Adisyon & Satışlar</Text>
        <TouchableOpacity style={s.newBtn} onPress={() => { setEditingCheckout(null); setMode('form'); }}>
          <Feather name="plus" size={18} color={colors.white} />
        </TouchableOpacity>
      </View>

      <View style={s.periodRow}>
        {(['today', 'week', 'month', 'all'] as FilterPeriod[]).map((p) => (
          <TouchableOpacity
            key={p}
            style={[s.periodChip, period === p && s.periodChipActive]}
            onPress={() => setPeriod(p)}
          >
            <Text style={[s.periodChipText, period === p && s.periodChipTextActive]}>
              {{ today: 'Bugün', week: 'Hafta', month: 'Ay', all: 'Tümü' }[p]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {data?.summary && (
        <View style={s.summaryCard}>
          <View style={s.summaryItem}>
            <Text style={s.summaryLabel}>Gelir</Text>
            <Text style={s.summaryValue}>₺{(data.summary.totalRevenue / 100).toLocaleString('tr-TR')}</Text>
          </View>
          <View style={s.summaryDivider} />
          <View style={s.summaryItem}>
            <Text style={s.summaryLabel}>Bahşiş</Text>
            <Text style={[s.summaryValue, { color: '#10b981' }]}>₺{(data.summary.totalTips / 100).toLocaleString('tr-TR')}</Text>
          </View>
          <View style={s.summaryDivider} />
          <View style={s.summaryItem}>
            <Text style={s.summaryLabel}>İşlem</Text>
            <Text style={s.summaryValue}>{data.summary.count}</Text>
          </View>
        </View>
      )}

      {isLoading ? <LoadingSpinner /> : (
        <FlatList
          data={data?.checkouts ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={s.empty}>
              <Feather name="shopping-bag" size={40} color={colors.textTertiary} />
              <Text style={s.emptyText}>Bu dönemde adisyon yok</Text>
            </View>
          }
          renderItem={({ item }) => {
            const color = PAY_COLOR[item.paymentMethod];
            return (
              <TouchableOpacity
                style={s.card}
                activeOpacity={0.85}
                onPress={() => { setReceipt(item); setMode('receipt'); }}
              >
                <View style={[s.cardLeft, { backgroundColor: color + '18', borderColor: color + '44' }]}>
                  <Text style={[s.cardMethod, { color }]}>{PAY_LABEL[item.paymentMethod]}</Text>
                  {item.tipAmount > 0 && (
                    <Text style={s.cardTip}>+₺{(item.tipAmount / 100).toFixed(0)} bahşiş</Text>
                  )}
                </View>
                <View style={s.cardBody}>
                  <Text style={s.cardService} numberOfLines={1}>{checkoutTitle(item)}</Text>
                  {item.staff && (
                    <Text style={s.cardStaff}>{item.staff.firstName} {item.staff.lastName}</Text>
                  )}
                  <Text style={s.cardDate}>
                    {format(new Date(item.checkedOutAt), 'd MMM HH:mm', { locale: tr })}
                  </Text>
                </View>
                <View style={s.cardAmounts}>
                  <Text style={s.cardTotal}>₺{(item.total / 100).toLocaleString('tr-TR')}</Text>
                  {(item.dueAmount ?? 0) > 0 && (
                    <Text style={s.cardDue}>
                      ₺{((item.dueAmount ?? 0) / 100).toLocaleString('tr-TR')} kalan
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// CHECKOUT FORM
// ───────────────────────────────────────────────────────────────────────────────
function CheckoutForm({
  businessId,
  checkout,
  appointmentId,
  staffId,
  customerId,
  prefillSubtotal,
  serviceName,
  onDone,
}: {
  businessId: string;
  checkout?: CheckoutItem;
  appointmentId?: string;
  staffId?: string;
  customerId?: string;
  prefillSubtotal?: number;
  serviceName?: string;
  onDone: (c: CheckoutItem) => void;
}) {
  // Sifir degerde alani bos birak: "0" yazili kalirsa uzerine yazinca "0500" oluyor.
  const initialAmount = (value: number) => (value > 0 ? String(value) : '');
  const [subtotal, setSubtotal] = useState(
    initialAmount(checkout ? checkout.subtotal / 100 : (prefillSubtotal ?? 0)),
  );
  const [discount, setDiscount] = useState(initialAmount(checkout ? checkout.discount / 100 : 0));
  const [tipMode, setTipMode] = useState<'preset' | 'custom'>(checkout?.tipAmount ? 'custom' : 'preset');
  const [tipPreset, setTipPreset] = useState<number>(0);   // %
  const [tipCustom, setTipCustom] = useState(checkout?.tipAmount ? String(checkout.tipAmount / 100) : '');
  const [method, setMethod] = useState<PayMethod>(checkout?.paymentMethod ?? 'CASH');
  const [notes, setNotes] = useState(checkout?.notes ?? '');
  /** Kayıtlı olmayan müşteri için yalnızca ad-soyad; telefon zorunlu değil. */
  const [guestName, setGuestName] = useState('');
  /** Boş bırakılırsa tamamı tahsil edilmiş sayılır (eski davranış). */
  const [paidAmount, setPaidAmount] = useState('');
  /** Seçilen hizmetler. Doluysa toplam bunlardan hesaplanır. */
  const [lines, setLines] = useState<SaleLine[]>([]);
  /** Açık seçici: hizmet mi ürün mü. Aynı anda tek liste açılır. */
  const [picker, setPicker] = useState<'service' | 'product' | null>(null);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  /**
   * Kupon kodu. İndirim tutarı SUNUCUDA hesaplanır; burada hiçbir hesap
   * yapılmaz, kaydettikten sonra dönen adisyonun değerleri gösterilir.
   */
  const [couponCode, setCouponCode] = useState('');

  /**
   * Satisi yapan personel. Randevudan gelindiginde parametreyle dolu gelir;
   * dogrudan satista listeden secilir.
   */
  const [selectedStaffId, setSelectedStaffId] = useState<string | undefined>(staffId);
  /**
   * Kayitli musteri (isletmenin musteri defteri). Secilirse borc bu musteriye
   * yazilir ve Borc Takibi ekraninda tek satirda toplanir.
   */
  const [selectedCustomer, setSelectedCustomer] = useState<PanelCustomerLite | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [debouncedCustomerQuery, setDebouncedCustomerQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCustomerQuery(customerQuery), 300);
    return () => clearTimeout(timer);
  }, [customerQuery]);

  const { data: serviceList } = useApiQuery<PanelServiceLite[]>(
    ['biz-services-for-sale', businessId],
    `/api/businesses/${businessId}/services/manage`,
    { enabled: !!businessId },
  );

  const { data: staffList } = useApiQuery<PanelStaffLite[]>(
    ['biz-staff-for-sale', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId },
  );

  // Urun satmak ayri bir anahtar: hizmet kesebilen herkes urun satamaz
  // (stok duser ve kar marji etkilenir). Sunucu da ayni kontrolu yapiyor.
  const canSellProducts = useMyPermissions().has(PERM.PRODUCTS_SELL);

  const { data: productList } = useApiQuery<PanelProductLite[]>(
    ['biz-products-for-sale', businessId],
    `/api/businesses/${businessId}/products`,
    { enabled: !!businessId && canSellProducts, retry: false },
  );

  /**
   * Satılabilir ürünler. Sarf malzeme DIŞARIDA: boya, folyo gibi şeyler
   * müşteriye satılmaz, hizmet yapılınca stoktan düşer.
   */
  const sellableProducts = (productList ?? []).filter(
    (product) => product.isActive && !product.isConsumable,
  );

  /**
   * Kasada barkod okutma: kod satilabilir bir urune kayitliysa dogrudan sepete
   * duser. Kaynak by-barcode ucu — urun listesi o an yuklenmemis/filtreli
   * olabilir, sunucu tam gercek. Sarf malzeme ve pasif urun satilmaz.
   */
  const handleBarcodeScan = async (code: string) => {
    setBarcodeScannerOpen(false);
    if (!businessId) return;
    try {
      const { data } = await api.get(
        `/api/businesses/${businessId}/products/by-barcode/${encodeURIComponent(code)}`,
      );
      const found = data?.data as PanelProductLite | null;
      if (!found) {
        Toast.show({
          type: 'info',
          text1: 'Barkod kayıtlı değil',
          text2: 'Ürünü önce Ürünler ekranından ekleyin',
        });
        return;
      }
      if (found.isConsumable) {
        Toast.show({ type: 'error', text1: `${found.name} sarf malzemesi`, text2: 'Sarf malzeme satılamaz' });
        return;
      }
      if (!found.isActive) {
        Toast.show({ type: 'error', text1: `${found.name} arşivlenmiş`, text2: 'Pasif ürün satılamaz' });
        return;
      }
      addProductLine(found);
      Toast.show({ type: 'success', text1: found.name, text2: 'Sepete eklendi' });
    } catch (error) {
      Toast.show({ type: 'error', text1: 'Barkod sorgulanamadı', text2: getApiError(error).message });
    }
  };

  // Randevudan gelen kayitli kullanici varken musteri secicisi gosterilmez.
  const { data: customerData } = useApiQuery<{ customers: PanelCustomerLite[] }>(
    ['biz-customers-for-sale', businessId, debouncedCustomerQuery],
    `/api/businesses/${businessId}/customers${
      debouncedCustomerQuery.trim() ? `?search=${encodeURIComponent(debouncedCustomerQuery.trim())}` : ''
    }`,
    { enabled: !!businessId && customerPickerOpen && !customerId },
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

  const addProductLine = (product: PanelProductLite) =>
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
    setLines((current) => current
      .map((line) => line.key === key
        ? { ...line, quantity: Math.max(0, line.quantity + delta) }
        : line)
      .filter((line) => line.quantity > 0));
  };

  // Kalem varsa tutar alanı kilitlenir; toplam kalemlerden gelir.
  const linesSubtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const [editableServiceName, setEditableServiceName] = useState(checkout?.serviceName ?? serviceName ?? '');
  const [saving, setSaving] = useState(false);

  const PAY_METHODS: { key: PayMethod; label: string; icon: ComponentProps<typeof Feather>['name'] }[] = [
    { key: 'CASH',     label: 'Nakit',  icon: 'dollar-sign' },
    { key: 'CARD',     label: 'Kart',   icon: 'credit-card' },
    { key: 'TRANSFER', label: 'Havale', icon: 'repeat' },
    { key: 'ONLINE',   label: 'Online', icon: 'smartphone' },
    { key: 'OTHER',    label: 'Diğer',  icon: 'more-horizontal' },
  ];

  /**
   * Tutar alanlarinda bastaki gereksiz sifiri temizler: alanda "0" varken
   * 5'e basinca "05" degil "5" olur. "0.5" gibi ondalikli girisler korunur.
   */
  const amountChange = (setter: (value: string) => void) => (raw: string) => {
    const next = raw.replace(',', '.');
    setter(/^0[0-9]/.test(next) ? next.replace(/^0+/, '') : next);
  };

  const sub = lines.length > 0 ? linesSubtotal : (parseFloat(subtotal) || 0);
  const disc = parseFloat(discount) || 0;
  const tipAmt = tipMode === 'preset'
    ? Math.round(sub * tipPreset / 100 * 100) / 100
    : (parseFloat(tipCustom) || 0);
  const total = Math.max(0, sub - disc + tipAmt);

  const paidNum = paidAmount.trim() === '' ? null : parseFloat(paidAmount.replace(',', '.'));
  const totalKurus = Math.round(total * 100);
  const paidKurus = paidNum === null ? totalKurus : Math.round(paidNum * 100);
  const dueKurus = Math.max(0, totalKurus - paidKurus);

  const handleSave = async () => {
    if (sub <= 0) { Toast.show({ type: 'error', text1: 'Tutar giriniz' }); return; }
    if (paidKurus > totalKurus) {
      Toast.show({ type: 'error', text1: 'Tahsil edilen tutar toplamdan fazla olamaz' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        appointmentId: appointmentId || undefined,
        staffId: selectedStaffId || undefined,
        customerId: customerId || undefined,
        // Kayitli musteri secildiyse borc bu kayda yazilir; randevudan gelen
        // kullanici (customerId) varsa musteri secicisi zaten gosterilmez.
        manualCustomerId: !customerId ? selectedCustomer?.id : undefined,
        subtotal: Math.round(sub * 100),
        discount: Math.round(disc * 100),
        tipAmount: Math.round(tipAmt * 100),
        paymentMethod: method,
        notes: notes.trim() || undefined,
        serviceName: editableServiceName.trim() || null,
        // Kayitli olmayan musteri: yalnizca bu adisyona ait ad. Kalici musteri
        // kaydini degistirmez, telefon zorunlu degil.
        guestName: guestName.trim() || undefined,
        // Tahsil edilen tutar; kalan borc otomatik hesaplanir.
        paidAmount: paidKurus,
        // Kalem dokumu. Onceden ekranda secilen hizmetler sunucuya hic
        // gonderilmiyordu: adisyon kaydediliyor ama neyin satildigi
        // kaybediliyordu. Kalem varsa sunucu toplami BUNLARDAN hesaplar.
        // Ekranda tutarlar TL, sunucuda kurus.
        items: lines.length > 0
          ? lines.map((line) => ({
              itemType: line.itemType,
              serviceId: line.serviceId,
              // Ürün satırında sunucu alış fiyatını ve KDV'yi kendi damgalıyor;
              // istemci maliyet göndermez.
              productId: line.productId,
              nameSnapshot: line.nameSnapshot,
              unitPrice: Math.round(line.unitPrice * 100),
              quantity: line.quantity,
              discount: Math.round((line.discount ?? 0) * 100),
            }))
          : undefined,
        // Kupon kodu yalnızca kalem dökümü varken gönderilir; kalemsiz adisyonda
        // sunucu 422 döner.
        couponCode: lines.length > 0 && couponCode.trim() ? couponCode.trim() : undefined,
      };
      const res = checkout
        ? await api.patch(`/api/businesses/${businessId}/checkouts/${checkout.id}`, {
            subtotal: payload.subtotal,
            discount: payload.discount,
            tipAmount: payload.tipAmount,
            paymentMethod: payload.paymentMethod,
            notes: payload.notes || null,
            serviceName: payload.serviceName,
          })
        : await api.post(`/api/businesses/${businessId}/checkouts`, payload);
      // API response shape: { success: true, data: checkout }
      const saved = (res.data?.data ?? res.data) as CheckoutItem;
      if (payload.couponCode) {
        // İndirim ve toplam sunucudan gelir; istemcide yeniden hesaplanmaz.
        Toast.show({
          type: 'success',
          text1: 'Kupon uygulandı',
          text2: `İndirim ₺${((saved.discount ?? 0) / 100).toFixed(2)} · Toplam ₺${((saved.total ?? 0) / 100).toFixed(2)}`,
        });
      }
      onDone(saved);
    } catch (error: unknown) {
      // Kupon reddi 409 ile ve Türkçe geliyor (süresi dolmuş, hak dolmuş,
      // seçilen hizmetlerde geçerli değil); mesaj olduğu gibi gösterilir.
      Toast.show({
        type: 'error',
        text1: getApiError(error).message,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={f.scroll}
      >
        {!checkout && serviceName && (
          <View style={f.servicePill}>
            <Feather name="scissors" size={14} color={colors.primary} />
            <Text style={f.servicePillText} numberOfLines={1}>{serviceName}</Text>
            <Text style={f.servicePillPrice}>₺{sub.toFixed(2)}</Text>
          </View>
        )}

        <View style={f.section}>
          <Text style={f.sectionLabel}>HİZMET / İŞLEM ADI</Text>
          <TextInput
            style={f.nameInput}
            value={editableServiceName}
            onChangeText={setEditableServiceName}
            placeholder="Örn. Saç kesimi"
            placeholderTextColor={colors.textTertiary}
          />
        </View>

        {/* ── Kalemler ── */}
        <View style={f.section}>
          <BarcodeScannerModal
            visible={barcodeScannerOpen}
            onClose={() => setBarcodeScannerOpen(false)}
            onScanned={(code) => void handleBarcodeScan(code)}
          />
          <View style={f.lineHeaderRow}>
            <Text style={f.sectionLabel}>KALEMLER</Text>
            <View style={f.lineAddRow}>
              <TouchableOpacity
                onPress={() => setPicker((open) => (open === 'service' ? null : 'service'))}
              >
                <Text style={f.lineAdd}>
                  {picker === 'service' ? 'Kapat' : '+ Hizmet'}
                </Text>
              </TouchableOpacity>
              {canSellProducts && (
                <TouchableOpacity
                  onPress={() => setPicker((open) => (open === 'product' ? null : 'product'))}
                >
                  <Text style={f.lineAdd}>
                    {picker === 'product' ? 'Kapat' : '+ Ürün'}
                  </Text>
                </TouchableOpacity>
              )}
              {canSellProducts && (
                <TouchableOpacity
                  onPress={() => setBarcodeScannerOpen(true)}
                  hitSlop={8}
                  accessibilityLabel="Barkodla ürün ekle"
                >
                  <Feather name="camera" size={17} color={colors.primary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {picker === 'service' && (
            <View style={f.pickerBox}>
              {(serviceList ?? []).filter((service) => service.isActive).map((service) => (
                <TouchableOpacity
                  key={service.id}
                  style={f.pickerRow}
                  onPress={() => addServiceLine(service)}
                >
                  <Text style={f.pickerName} numberOfLines={1}>{service.name}</Text>
                  <Text style={f.pickerPrice}>₺{service.price.toLocaleString('tr-TR')}</Text>
                </TouchableOpacity>
              ))}
              {(serviceList ?? []).filter((service) => service.isActive).length === 0 && (
                <Text style={f.pickerEmpty}>Tanımlı aktif hizmet yok</Text>
              )}
            </View>
          )}

          {picker === 'product' && (
            <View style={f.pickerBox}>
              {sellableProducts.map((product) => (
                <TouchableOpacity
                  key={product.id}
                  style={f.pickerRow}
                  onPress={() => addProductLine(product)}
                >
                  {/* flexShrink RN'de varsayilan 0: uzun urun adi fiyati
                      satirdan atmasin diye acikca veriliyor. */}
                  <View style={{ flex: 1, flexShrink: 1 }}>
                    <Text style={f.pickerName} numberOfLines={1}>{product.name}</Text>
                    <Text
                      style={[
                        f.pickerStock,
                        product.stockQuantity <= 0 && { color: colors.error },
                      ]}
                    >
                      Stok: {product.stockQuantity} {product.unit}
                    </Text>
                  </View>
                  <Text style={f.pickerPrice}>
                    ₺{(product.salePrice / 100).toLocaleString('tr-TR')}
                  </Text>
                </TouchableOpacity>
              ))}
              {sellableProducts.length === 0 && (
                <Text style={f.pickerEmpty}>
                  Satılabilir ürün yok. Ürünler ekranından ekleyebilirsin.
                </Text>
              )}
            </View>
          )}

          {lines.map((line) => (
            <View key={line.key} style={f.lineRow}>
              <View style={{ flex: 1 }}>
                <Text style={f.lineName} numberOfLines={1}>{line.nameSnapshot}</Text>
                <Text style={f.lineMeta}>
                  ₺{line.unitPrice.toLocaleString('tr-TR')} × {line.quantity}
                  {line.itemType === 'PRODUCT' ? ' · ürün' : ''}
                </Text>
                {/* Stok eksiye düşecekse uyar ama ENGELLEME: kasada müşteri
                    beklerken satışı reddetmek, sayımı eksik olan işletmeyi
                    çalışamaz hale getirir (sunucu da izin veriyor). */}
                {line.itemType === 'PRODUCT'
                  && line.stockQuantity !== undefined
                  && line.quantity > line.stockQuantity && (
                  <Text style={f.lineWarn}>Stok yetersiz ({line.stockQuantity})</Text>
                )}
              </View>
              <TouchableOpacity onPress={() => changeQuantity(line.key, -1)} hitSlop={8}>
                <Feather name="minus-circle" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
              <Text style={f.lineQty}>{line.quantity}</Text>
              <TouchableOpacity onPress={() => changeQuantity(line.key, 1)} hitSlop={8}>
                <Feather name="plus-circle" size={20} color={colors.primary} />
              </TouchableOpacity>
              <Text style={f.lineTotal}>
                ₺{(line.unitPrice * line.quantity).toLocaleString('tr-TR')}
              </Text>
            </View>
          ))}
        </View>

        {/* ── Tutar ── */}
        <View style={f.section}>
          <Text style={f.sectionLabel}>
            {lines.length > 0 ? 'TUTAR (KALEMLERDEN HESAPLANDI)' : 'TUTAR'}
          </Text>
          <View style={f.amountInputWrap}>
            <Text style={f.currencyPrefix}>₺</Text>
            <TextInput
              style={f.amountInput}
              value={lines.length > 0 ? linesSubtotal.toFixed(2) : subtotal}
              onChangeText={amountChange(setSubtotal)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.textTertiary}
              editable={lines.length === 0}
            />
          </View>
        </View>

        {/* ── İndirim ── */}
        <View style={f.section}>
          <Text style={f.sectionLabel}>İNDİRİM</Text>
          <View style={f.smallInputWrap}>
            <Text style={f.currencyPrefix}>₺</Text>
            <TextInput
              style={f.smallInput}
              value={discount}
              onChangeText={amountChange(setDiscount)}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.textTertiary}
            />
          </View>
        </View>

        {/* ── Kupon ── */}
        {/* Düzenlemede gösterilmez: PATCH ucu kupon kabul etmiyor, kupon
            yalnızca adisyon açılırken uygulanabiliyor. */}
        {!checkout && (
          <View style={f.section}>
            <Text style={f.sectionLabel}>KUPON KODU</Text>
            {lines.length > 0 ? (
              <>
                <View style={f.smallInputWrap}>
                  <Feather
                    name="tag"
                    size={14}
                    color={colors.textTertiary}
                    style={{ marginRight: spacing[2] }}
                  />
                  <TextInput
                    style={f.smallInput}
                    value={couponCode}
                    onChangeText={(value) => setCouponCode(value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="YENI20"
                    placeholderTextColor={colors.textTertiary}
                    autoCapitalize="characters"
                    autoCorrect={false}
                  />
                  {couponCode.length > 0 && (
                    <TouchableOpacity onPress={() => setCouponCode('')} hitSlop={8}>
                      <Feather name="x" size={16} color={colors.textTertiary} />
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={f.couponHint}>
                  İndirimi sunucu hesaplar; tutar kaydettikten sonra fişte görünür.
                  Kupon yalnızca hizmet kalemlerine uygulanır, ürünlere işlemez.
                </Text>
              </>
            ) : (
              <Text style={f.couponHint}>
                Kupon uygulamak için önce yukarıdan hizmet kalemi ekle. Kalem dökümü
                olmayan adisyonda kuponun hangi hizmete uyduğu belirlenemez.
              </Text>
            )}
          </View>
        )}

        {/* ── Bahşiş ── */}
        <View style={f.section}>
          <Text style={f.sectionLabel}>BAHŞİŞ</Text>
          <View style={f.tipPresets}>
            {[0, 10, 15, 20].map((pct) => {
              const active = tipMode === 'preset' && tipPreset === pct;
              return (
                <TouchableOpacity
                  key={pct}
                  style={[f.tipChip, active && f.tipChipActive]}
                  onPress={() => { setTipMode('preset'); setTipPreset(pct); }}
                >
                  <Text style={[f.tipChipText, active && f.tipChipTextActive]}>
                    {pct === 0 ? 'Yok' : `%${pct}`}
                  </Text>
                  {pct > 0 && active && (
                    <Text style={[f.tipChipSub]}>
                      ₺{(sub * pct / 100).toFixed(2)}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[f.tipChip, tipMode === 'custom' && f.tipChipActive]}
              onPress={() => setTipMode('custom')}
            >
              <Text style={[f.tipChipText, tipMode === 'custom' && f.tipChipTextActive]}>
                Özel
              </Text>
            </TouchableOpacity>
          </View>
          {tipMode === 'custom' && (
            <View style={[f.smallInputWrap, { marginTop: spacing[2] }]}>
              <Text style={f.currencyPrefix}>₺</Text>
              <TextInput
                style={f.smallInput}
                value={tipCustom}
                onChangeText={amountChange(setTipCustom)}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.textTertiary}
                autoFocus
              />
            </View>
          )}
        </View>

        {/* ── Ödeme Yöntemi ── */}
        <View style={f.section}>
          <Text style={f.sectionLabel}>ÖDEME YÖNTEMİ</Text>
          <View style={f.methodGrid}>
            {PAY_METHODS.map((m) => {
              const active = method === m.key;
              return (
                <TouchableOpacity
                  key={m.key}
                  style={[f.methodCard, active && f.methodCardActive]}
                  onPress={() => setMethod(m.key)}
                >
                  <Feather
                    name={m.icon}
                    size={20}
                    color={active ? colors.white : colors.textSecondary}
                  />
                  <Text style={[f.methodLabel, active && f.methodLabelActive]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* ── Personel ── */}
        {(staffList?.length ?? 0) > 0 && (
          <View style={f.section}>
            <Text style={f.sectionLabel}>SATIŞI YAPAN PERSONEL</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={f.staffRow}
              keyboardShouldPersistTaps="handled"
            >
              {(staffList ?? [])
                .filter((member) => member.isActive !== false)
                .map((member) => {
                  const active = selectedStaffId === member.id;
                  return (
                    <TouchableOpacity
                      key={member.id}
                      style={[f.staffChip, active && f.staffChipActive]}
                      onPress={() => setSelectedStaffId(active ? undefined : member.id)}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[f.staffDot, { backgroundColor: member.color || colors.primary }]}
                      />
                      <Text style={[f.staffChipText, active && f.staffChipTextActive]}>
                        {member.firstName} {member.lastName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        )}

        {/* ── Not ── */}
        <View style={f.section}>
          {/* Kayıtlı müşteri seçimi — borç bu kayda yazılır. */}
          {!customerId && (
            <View style={f.section}>
              <Text style={f.sectionLabel}>MÜŞTERİ</Text>
              {selectedCustomer ? (
                <View style={f.customerSelected}>
                  <Feather name="user-check" size={16} color={colors.primary} />
                  <Text style={f.customerSelectedText} numberOfLines={1}>
                    {selectedCustomer.firstName} {selectedCustomer.lastName}
                    {selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ''}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setSelectedCustomer(null)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Feather name="x" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={f.customerPickBtn}
                    onPress={() => setCustomerPickerOpen((open) => !open)}
                    activeOpacity={0.8}
                  >
                    <Feather
                      name={customerPickerOpen ? 'chevron-up' : 'search'}
                      size={15}
                      color={colors.primary}
                    />
                    <Text style={f.customerPickBtnText}>
                      {customerPickerOpen ? 'Kapat' : 'Kayıtlı müşteri seç'}
                    </Text>
                  </TouchableOpacity>

                  {customerPickerOpen && (
                    <View style={f.pickerBox}>
                      <View style={f.customerSearchWrap}>
                        <Feather name="search" size={14} color={colors.textTertiary} />
                        <TextInput
                          style={f.customerSearchInput}
                          value={customerQuery}
                          onChangeText={setCustomerQuery}
                          placeholder="İsim veya telefon ara"
                          placeholderTextColor={colors.textTertiary}
                          autoCapitalize="words"
                        />
                      </View>
                      {(customerData?.customers ?? [])
                        .filter((person) => !person.isBlocked)
                        .slice(0, 20)
                        .map((person) => (
                          <TouchableOpacity
                            key={person.id}
                            style={f.pickerRow}
                            onPress={() => {
                              setSelectedCustomer(person);
                              setCustomerPickerOpen(false);
                              setCustomerQuery('');
                              // Kayitli musteri secilince serbest metin ad gecersiz kalir.
                              setGuestName('');
                            }}
                          >
                            <Text style={f.pickerName} numberOfLines={1}>
                              {person.firstName} {person.lastName}
                            </Text>
                            {person.phone ? (
                              <Text style={f.pickerPrice}>{person.phone}</Text>
                            ) : null}
                          </TouchableOpacity>
                        ))}
                      {(customerData?.customers ?? []).filter((p) => !p.isBlocked).length === 0 && (
                        <Text style={f.pickerEmpty}>
                          {debouncedCustomerQuery.trim() ? 'Müşteri bulunamadı' : 'Kayıtlı müşteri yok'}
                        </Text>
                      )}
                    </View>
                  )}
                </>
              )}
            </View>
          )}

          {/* Kayıtlı olmayan müşteri — telefon istenmez, kalıcı kaydı etkilemez. */}
          {!customerId && !selectedCustomer && (
            <View style={f.section}>
              <Text style={f.sectionLabel}>MÜŞTERİ ADI (KAYITLI DEĞİLSE)</Text>
              <View style={f.smallInputWrap}>
                <TextInput
                  style={f.smallInput}
                  value={guestName}
                  onChangeText={setGuestName}
                  placeholder="Ad Soyad"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="words"
                />
              </View>
            </View>
          )}

          {/* Tahsilat — boş bırakılırsa tamamı tahsil edilmiş sayılır. */}
          <View style={f.section}>
            <Text style={f.sectionLabel}>TAHSİL EDİLEN (VERESİYE İÇİN AZ GİRİN)</Text>
            <View style={f.smallInputWrap}>
              <Text style={f.currencyPrefix}>₺</Text>
              <TextInput
                style={f.smallInput}
                value={paidAmount}
                onChangeText={amountChange(setPaidAmount)}
                keyboardType="decimal-pad"
                placeholder={total.toFixed(2)}
                placeholderTextColor={colors.textTertiary}
              />
            </View>
            {dueKurus > 0 && (
              <Text style={f.dueHint}>
                Kalan borç: ₺{(dueKurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                {'  '}· Borç Takibi ekranından tahsil edebilirsiniz
              </Text>
            )}
          </View>

          <Text style={f.sectionLabel}>NOT (İSTEĞE BAĞLI)</Text>
          <TextInput
            style={f.notesInput}
            value={notes}
            onChangeText={setNotes}
            placeholder="Müşteri için not..."
            placeholderTextColor={colors.textTertiary}
            multiline
            textAlignVertical="top"
          />
        </View>

        {/* ── Detay özeti ── */}
        <View style={f.summary}>
          <View style={f.summaryRow}>
            <Text style={f.summaryRowLbl}>Ara Toplam</Text>
            <Text style={f.summaryRowVal}>₺{sub.toFixed(2)}</Text>
          </View>
          {disc > 0 && (
            <View style={f.summaryRow}>
              <Text style={f.summaryRowLbl}>İndirim</Text>
              <Text style={[f.summaryRowVal, { color: '#ef4444' }]}>-₺{disc.toFixed(2)}</Text>
            </View>
          )}
          {tipAmt > 0 && (
            <View style={f.summaryRow}>
              <Text style={f.summaryRowLbl}>Bahşiş</Text>
              <Text style={[f.summaryRowVal, { color: '#10b981' }]}>+₺{tipAmt.toFixed(2)}</Text>
            </View>
          )}
          <View style={f.summaryDivider} />
          <View style={f.summaryRow}>
            <Text style={f.totalLbl}>TOPLAM</Text>
            <Text style={f.totalVal}>₺{total.toFixed(2)}</Text>
          </View>
        </View>
      </ScrollView>

      {/* ── Sticky save button ── */}
      <View style={f.footer}>
        <TouchableOpacity
          style={[f.saveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
        >
          <Feather name="check-circle" size={18} color={colors.white} />
          <Text style={f.saveBtnText}>
            {saving
              ? 'Kaydediliyor...'
              : checkout
                ? `Değişiklikleri Kaydet • ₺${total.toFixed(2)}`
                : `Tahsil Et • ₺${total.toFixed(2)}`}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// RECEIPT VIEW (Booksy-style)
// ───────────────────────────────────────────────────────────────────────────────
function ReceiptView({
  checkout,
  businessName,
  businessAddress,
  onClose,
  onEdit,
  onDelete,
  insetsTop,
}: {
  checkout: CheckoutItem;
  businessName: string;
  businessAddress?: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  insetsTop: number;
}) {
  const subtotal = (checkout.subtotal ?? 0) / 100;
  const discount = (checkout.discount ?? 0) / 100;
  const tipAmt   = (checkout.tipAmount ?? 0) / 100;
  const total    = (checkout.total ?? 0) / 100;
  const shortId  = checkout.id.slice(0, 8).toUpperCase();
  const date     = new Date(checkout.checkedOutAt);
  const customerName = checkout.customer
    ? `${checkout.customer.firstName} ${checkout.customer.lastName}`.trim()
    : null;

  const handleShare = async () => {
    const text =
      `${businessName}\n` +
      (businessAddress ? `${businessAddress}\n` : '') +
      `\nFiş • ${shortId}\n` +
      `Tarih: ${format(date, 'd MMMM yyyy HH:mm', { locale: tr })}\n` +
      (customerName ? `Müşteri: ${customerName}\n` : '') +
      `\n${checkout.serviceName ?? 'Hizmet'} — ₺${subtotal.toFixed(2)}\n` +
      (discount ? `İndirim: -₺${discount.toFixed(2)}\n` : '') +
      (tipAmt ? `Bahşiş: +₺${tipAmt.toFixed(2)}\n` : '') +
      `Toplam: ₺${total.toFixed(2)}\n` +
      `Ödeme: ${PAY_LABEL[checkout.paymentMethod]}`;
    try {
      await Share.share({ message: text });
    } catch {
      // Paylaşım ekranının kapatılması checkout akışını etkilemez.
    }
  };

  return (
    <View style={[r.container, { paddingTop: insetsTop }]}>
      {/* ── Top bar ── */}
      <View style={r.topBar}>
        <TouchableOpacity onPress={onClose}
          style={r.topBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="x" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={r.topBtn} onPress={onEdit} accessibilityLabel="Checkout düzenle">
          <Feather name="edit-2" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity style={r.topBtn} onPress={onDelete} accessibilityLabel="Checkout sil">
          <Feather name="trash-2" size={18} color="#dc2626" />
        </TouchableOpacity>
        <TouchableOpacity style={r.topBtn} onPress={handleShare}>
          <Feather name="share" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: spacing[3], paddingBottom: 40 }}
      >
        {/* ── RECEIPT PAPER ── */}
        <View style={r.paper}>
          {/* Top zigzag */}
          <ReceiptZigzag flipped />

          <View style={r.paperBody}>
            {/* PAID badge */}
            <View style={r.paidBadge}>
              <Text style={r.paidText}>ÖDENDİ</Text>
            </View>

            {/* Receipt # / ID / Date */}
            <View style={r.headerRow}>
              <Text style={r.receiptHash}>Fiş • ID {shortId}</Text>
              <Text style={r.receiptDate}>{format(date, 'd MMM yyyy', { locale: tr })}</Text>
            </View>

            {/* Business name + address */}
            <Text style={r.bizName}>{businessName}</Text>
            {businessAddress ? <Text style={r.bizAddress}>{businessAddress}</Text> : null}

            {/* Müşteri */}
            {customerName ? (
              <View style={r.customerBox}>
                <Feather name="user" size={13} color={colors.textSecondary} />
                <Text style={r.customerTxt}>{customerName}</Text>
              </View>
            ) : null}

            <View style={r.divider} />

            {/* Tek satırlık hizmet — sade */}
            <View style={r.simpleRow}>
              <Text style={r.simpleName}>{checkout.serviceName ?? 'Hizmet'}</Text>
              <Text style={r.simplePrice}>₺{subtotal.toFixed(2)}</Text>
            </View>
            {checkout.staff ? (
              <Text style={r.simpleStaff}>
                {checkout.staff.firstName} {checkout.staff.lastName}
              </Text>
            ) : null}

            <View style={r.divider} />

            {/* Sadece dolu olanlar */}
            <View style={r.totalsCol}>
              {discount > 0 && (
                <ReceiptTotalRow label="İndirim" value={`-₺${discount.toFixed(2)}`} />
              )}
              {tipAmt > 0 && (
                <ReceiptTotalRow label="Bahşiş" value={`+₺${tipAmt.toFixed(2)}`} />
              )}
              {(discount > 0 || tipAmt > 0) && <View style={{ height: spacing[1] }} />}
              <ReceiptTotalRow label="TOPLAM" value={`₺${total.toFixed(2)}`} bold />
            </View>

            <View style={r.divider} />

            {/* Payment line */}
            <View style={r.paymentRow}>
              <Text style={r.paymentTxt}>
                Ödendi • {PAY_LABEL[checkout.paymentMethod]}
              </Text>
              <Text style={r.paymentAmount}>{format(date, 'dd/MM/yyyy HH:mm', { locale: tr })}</Text>
            </View>

            {checkout.notes ? (
              <View style={r.noteBox}>
                <Text style={r.noteLbl}>Not</Text>
                <Text style={r.noteTxt}>{checkout.notes}</Text>
              </View>
            ) : null}
          </View>

          {/* Bottom zigzag */}
          <ReceiptZigzag />
        </View>

        {/* Bottom action */}
        <TouchableOpacity style={r.doneBtn} onPress={onClose}>
          <Feather name="check" size={18} color={colors.white} />
          <Text style={r.doneBtnText}>Tamam</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function ReceiptTotalRow({ label, value, bold, faded }: { label: string; value: string; bold?: boolean; faded?: boolean }) {
  return (
    <View style={r.totalRow}>
      <Text style={[r.totalRowLbl, bold && r.totalRowBold, faded && { opacity: 0.45 }]}>{label}</Text>
      <Text style={[r.totalRowVal, bold && r.totalRowBold, faded && { opacity: 0.45 }]}>{value}</Text>
    </View>
  );
}

/** Zigzag (testere) kenar — fiş hissi için ufak üçgenler */
function ReceiptZigzag({ flipped }: { flipped?: boolean }) {
  const triangles = Array.from({ length: 28 });
  return (
    <View style={[r.zigzag, flipped && { transform: [{ rotate: '180deg' }] }]}>
      {triangles.map((_, i) => (
        <View key={i} style={r.triangle} />
      ))}
    </View>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// STYLES
// ───────────────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingBottom: spacing[3], paddingTop: spacing[2],
    backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border + '33',
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  newBtn: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  periodRow: {
    flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  periodChip: {
    paddingHorizontal: spacing[3], paddingVertical: 6, borderRadius: radius.full,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border + '44',
  },
  periodChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  periodChipText: { fontSize: fontSize.xs, color: colors.textSecondary },
  periodChipTextActive: { color: colors.white, fontWeight: fontWeight.semibold },
  summaryCard: {
    flexDirection: 'row', marginHorizontal: spacing[4], marginBottom: spacing[3],
    backgroundColor: colors.white, borderRadius: radius.xl, padding: spacing[4],
    borderWidth: 1, borderColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  summaryItem: { flex: 1, alignItems: 'center', gap: 4 },
  summaryLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  summaryValue: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  summaryDivider: { width: 1, backgroundColor: colors.border + '44', marginVertical: 4 },
  list: { paddingHorizontal: spacing[4], paddingBottom: 100 },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white,
    borderRadius: radius.lg, marginBottom: spacing[2], overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  cardLeft: {
    width: 72, padding: spacing[2], alignItems: 'center', justifyContent: 'center',
    borderRightWidth: 1, minHeight: 60, gap: 3,
  },
  cardMethod: { fontSize: 11, fontWeight: fontWeight.bold },
  cardTip: { fontSize: 9, color: '#10b981' },
  cardBody: { flex: 1, paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  cardService: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  cardStaff: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  cardDate: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  cardAmounts: { paddingRight: spacing[3], alignItems: 'flex-end' },
  cardTotal: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  cardDue: { fontSize: 11, color: '#ef4444', marginTop: 2 },
  empty: { alignItems: 'center', paddingTop: 80, gap: spacing[3] },
  emptyText: { fontSize: fontSize.sm, color: colors.textTertiary },
});

// ── Form styles ──
const f = StyleSheet.create({
  scroll: { padding: spacing[4], paddingBottom: 140 },

  servicePill: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.primaryLight + '50',
    paddingHorizontal: spacing[3], paddingVertical: spacing[2],
    borderRadius: radius.lg, marginBottom: spacing[4],
  },
  servicePillText: { flex: 1, fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  servicePillPrice: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.bold },

  section: { marginBottom: spacing[4] },
  lineHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lineAdd: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold as any },
  lineAddRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  pickerStock: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  lineWarn: { fontSize: fontSize.xs, color: colors.error, marginTop: 2 },
  pickerBox: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    marginTop: spacing[2], maxHeight: 220, overflow: 'hidden',
  },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[3], paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  pickerName: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  pickerPrice: { fontSize: fontSize.sm, color: colors.textSecondary },
  pickerEmpty: { padding: spacing[3], fontSize: fontSize.xs, color: colors.textTertiary },
  // Personel secimi
  staffRow: { gap: spacing[2], paddingVertical: 2 },
  staffChip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: 8,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.white,
  },
  staffChipActive: { borderColor: colors.primary, backgroundColor: colors.primary },
  staffDot: { width: 8, height: 8, borderRadius: 4 },
  staffChipText: { fontSize: fontSize.sm, color: colors.textSecondary },
  staffChipTextActive: { color: colors.white, fontWeight: fontWeight.semibold },
  // Musteri secimi
  customerPickBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: 11,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.white,
  },
  customerPickBtnText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.semibold },
  customerSelected: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: 11,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary,
    backgroundColor: colors.primaryLight + '22',
  },
  customerSelectedText: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary },
  customerSearchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingHorizontal: spacing[3], paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  customerSearchInput: { flex: 1, fontSize: fontSize.sm, color: colors.textPrimary, padding: 0 },
  lineRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    paddingVertical: spacing[2],
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  lineName: { fontSize: fontSize.sm, color: colors.textPrimary },
  lineMeta: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  lineQty: { minWidth: 22, textAlign: 'center', fontSize: fontSize.sm, color: colors.textPrimary },
  lineTotal: {
    minWidth: 72, textAlign: 'right',
    fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary,
  },
  dueHint: {
    fontSize: fontSize.xs, color: colors.warning,
    marginTop: spacing[2], lineHeight: 16,
  },
  couponHint: {
    fontSize: fontSize.xs, color: colors.textTertiary,
    marginTop: spacing[2], lineHeight: 16,
  },
  sectionLabel: {
    fontSize: 11, fontWeight: fontWeight.bold, color: colors.textTertiary,
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: spacing[2],
  },

  amountInputWrap: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: colors.border + '70', borderRadius: radius.lg,
    backgroundColor: colors.white, paddingHorizontal: spacing[3],
  },
  smallInputWrap: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: colors.border + '70', borderRadius: radius.md,
    backgroundColor: colors.white, paddingHorizontal: spacing[3],
  },
  currencyPrefix: { fontSize: fontSize.md, color: colors.textSecondary, marginRight: 4 },
  amountInput: {
    flex: 1, paddingVertical: 14,
    fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.textPrimary,
  },
  smallInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.sm, color: colors.textPrimary },

  tipPresets: { flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' },
  tipChip: {
    flex: 1, minWidth: 70, alignItems: 'center', paddingVertical: 10,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border + '80',
    backgroundColor: colors.white,
  },
  tipChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tipChipText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textSecondary },
  tipChipTextActive: { color: colors.white },
  tipChipSub: { fontSize: 10, color: colors.white, opacity: 0.85, marginTop: 2 },

  methodGrid: { flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' },
  methodCard: {
    flex: 1, minWidth: '22%', alignItems: 'center', gap: 6, paddingVertical: spacing[3],
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border + '80',
    backgroundColor: colors.white,
  },
  methodCardActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  methodLabel: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.semibold },
  methodLabelActive: { color: colors.white },

  notesInput: {
    backgroundColor: colors.white, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border + '70',
    paddingHorizontal: spacing[3], paddingVertical: spacing[3],
    fontSize: fontSize.sm, color: colors.textPrimary, minHeight: 70,
  },
  nameInput: {
    backgroundColor: colors.white, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border + '70',
    paddingHorizontal: spacing[3], paddingVertical: 12,
    fontSize: fontSize.sm, color: colors.textPrimary,
  },

  summary: {
    backgroundColor: colors.surface, borderRadius: radius.lg,
    padding: spacing[4], marginTop: spacing[2],
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  summaryRowLbl: { fontSize: fontSize.sm, color: colors.textSecondary },
  summaryRowVal: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.semibold },
  summaryDivider: { height: 1, backgroundColor: colors.border + '60', marginVertical: spacing[2] },
  totalLbl: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  totalVal: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.primary },

  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.white, padding: spacing[4],
    borderTopWidth: 1, borderTopColor: colors.border + '40',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], backgroundColor: colors.textPrimary,
    borderRadius: radius.lg, paddingVertical: 16,
  },
  saveBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.white },
});

// ── Receipt styles ──
const TRIANGLE_W = 14;
const r = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#e5e7eb' },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingVertical: spacing[2], gap: spacing[2],
  },
  topBtn: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },

  paper: {
    marginHorizontal: spacing[2],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 12 },
      android: { elevation: 6 },
    }),
  },
  paperBody: { backgroundColor: colors.white, padding: spacing[5] },

  zigzag: {
    flexDirection: 'row', backgroundColor: 'transparent',
    height: TRIANGLE_W / 2, overflow: 'hidden',
  },
  triangle: {
    width: TRIANGLE_W, height: TRIANGLE_W,
    backgroundColor: colors.white,
    transform: [{ rotate: '45deg' }],
    marginLeft: -TRIANGLE_W / 2, marginTop: -TRIANGLE_W / 2,
  },

  paidBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#d1fae5', borderRadius: radius.full,
    paddingHorizontal: 12, paddingVertical: 4, marginBottom: spacing[4],
  },
  paidText: { fontSize: 11, color: '#059669', fontWeight: fontWeight.bold, letterSpacing: 0.6 },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[3] },
  receiptHash: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  receiptDate: { fontSize: fontSize.xs, color: colors.textTertiary },

  bizName: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  bizAddress: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },

  // Müşteri kutusu
  customerBox: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.surface, borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 6,
    alignSelf: 'flex-start', marginTop: spacing[3],
  },
  customerTxt: { fontSize: fontSize.xs, color: colors.textPrimary, fontWeight: fontWeight.semibold },

  // Sade hizmet satırı
  simpleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  simpleName: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  simplePrice: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary, marginLeft: spacing[3] },
  simpleStaff: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 3 },

  itemHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: colors.border + '60',
    paddingBottom: 6, marginBottom: spacing[2],
  },
  itemHeaderTxt: { fontSize: 10, color: colors.textTertiary, fontWeight: fontWeight.semibold, letterSpacing: 0.5 },

  itemRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing[2] },
  itemName: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.semibold },
  itemMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 4, lineHeight: 16 },
  itemRight: { alignItems: 'flex-end', marginLeft: spacing[3] },
  itemQty: { fontSize: 11, color: colors.textTertiary },
  itemPrice: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textPrimary, marginTop: 2 },

  divider: { height: 1, backgroundColor: colors.border + '60', marginVertical: spacing[3] },

  taxTableHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6 },
  taxTh: { flex: 1, fontSize: 10, color: colors.textTertiary, textAlign: 'right' },
  taxTableRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 },
  taxTd: { flex: 1, fontSize: 12, color: colors.textPrimary, textAlign: 'right' },

  totalsCol: { gap: 2 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
  totalRowLbl: { fontSize: fontSize.sm, color: colors.textSecondary },
  totalRowVal: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.semibold },
  totalRowBold: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },

  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  paymentTxt: { fontSize: 11, color: colors.textTertiary, flex: 1, marginRight: spacing[2] },
  paymentAmount: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },

  totalPaidRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: spacing[3], paddingTop: spacing[2],
    borderTopWidth: 1, borderTopColor: colors.border + '60',
  },
  totalPaidLbl: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.textPrimary },
  totalPaidVal: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },

  noteBox: {
    marginTop: spacing[4], padding: spacing[3], borderRadius: radius.md,
    backgroundColor: '#fff7ed', borderWidth: 1, borderColor: '#fed7aa',
  },
  noteLbl: { fontSize: 10, color: '#9a3412', fontWeight: fontWeight.bold, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  noteTxt: { fontSize: fontSize.xs, color: '#7c2d12', lineHeight: 18 },

  doneBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], backgroundColor: colors.textPrimary, borderRadius: radius.lg,
    paddingVertical: 16, marginTop: spacing[5], marginHorizontal: spacing[2],
  },
  doneBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.white },
});

// Yetki kapisi — ekran bileseni sarmalanir, icine kosul konmaz
// (erken donus ekranin kendi hook'larindan once gelmeli).
export default withPermission(CheckoutScreen, {
  any: [PERM.CHECKOUTS_VIEW_OWN, PERM.CHECKOUTS_CREATE],
  title: 'Adisyon & Satışlar',
});
