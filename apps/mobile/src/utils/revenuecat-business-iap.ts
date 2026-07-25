import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import Toast from 'react-native-toast-message';

import type { PurchasesPackage, PurchasesStoreProduct } from 'react-native-purchases';

/**
 * RevenueCat tabanlı iOS ve Android işletme aboneliği.
 *
 * Neden RevenueCat: Apple'ın sunucu bildirimlerini (yenileme, iptal, iade,
 * deneme dönüşümü) RevenueCat bizim adımıza alıp backend'e webhook olarak
 * yolluyor. Böylece uygulama açılmasa da abonelik durumu güncel kalıyor —
 * eski expo-iap akışında bu senkron yoktu.
 *
 * ÖNEMLİ: appUserID olarak businessId kullanılıyor. Backend webhook'u
 * (`/api/webhooks/revenuecat`) gelen `app_user_id` alanını businessId olarak
 * yorumluyor. Bu eşleşme bozulursa abonelikler yanlış işletmeye yazılır.
 */

export const BUSINESS_STORE_PRODUCT_IDS = {
  MONTHLY: 'com.randvy.business.monthly',
  QUARTERLY: 'com.randvy.business.quarterly',
  BIANNUAL: 'com.randvy.business.biannual',
  ANNUAL: 'com.randvy.business.annual',
} as const;

export type BusinessStorePlanKey = keyof typeof BUSINESS_STORE_PRODUCT_IDS;

/** RevenueCat panelindeki entitlement identifier'ı */
const ENTITLEMENT_ID = 'business_subscription';

type PurchasesModule = typeof import('react-native-purchases').default;

type UseBusinessIapInput = {
  businessId?: string | null;
  agreementAccepted: boolean;
  /** Sözleşme sürümü — RevenueCat akışında backend'e mobilden gönderilmiyor,
   *  kabul kaydı satın alma öncesi ayrıca tutulur. İmza uyumu için korunuyor. */
  agreementVersion: string;
  onVerified: () => Promise<void> | void;
};

type IapLoadError = { title: string; message: string };

/**
 * Google Play RevenueCat ürün kimliklerini `productId:basePlanId` biçiminde
 * döndürebilir. iOS kimlikleri ve eski Android yanıtları yalnızca productId'dir.
 */
function storeProductId(identifier: string): string {
  return identifier.split(':', 1)[0];
}

function isExpoGo() {
  return Constants.appOwnership === 'expo';
}

function apiKey() {
  const value = Platform.select({
    ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
    android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
    default: '',
  });
  return value?.trim() ?? '';
}

export function useBusinessStoreIap({
  businessId,
  agreementAccepted,
  onVerified,
}: UseBusinessIapInput) {
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [packages, setPackages] = useState<PurchasesPackage[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loadError, setLoadError] = useState<IapLoadError | null>(null);
  const purchasesRef = useRef<PurchasesModule | null>(null);

  const productIds = useMemo(() => Object.values(BUSINESS_STORE_PRODUCT_IDS), []);

  useEffect(() => {
    if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || isExpoGo() || !businessId) {
      setAvailable(false);
      setConnected(false);
      setLoadError(null);
      return;
    }

    const key = apiKey();
    if (!key) {
      setAvailable(false);
      setLoadError({
        title: 'Ödeme yapılandırılmamış',
        message: Platform.OS === 'android'
          ? 'EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY tanımlı değil.'
          : 'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY tanımlı değil.',
      });
      return;
    }

    let mounted = true;

    const start = async () => {
      try {
        setAvailable(true);
        setLoadingProducts(true);
        setLoadError(null);

        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const Purchases = (require('react-native-purchases') as { default: PurchasesModule }).default;
        purchasesRef.current = Purchases;

        // appUserID = businessId → webhook'ta app_user_id olarak geri gelir
        await Purchases.configure({ apiKey: key, appUserID: businessId });
        if (!mounted) return;
        setConnected(true);

        const offerings = await Purchases.getOfferings();
        const available = offerings.current?.availablePackages ?? [];
        if (!mounted) return;

        setPackages(available);
        if (available.length === 0) {
          setLoadError({
            title: 'Abonelik paketleri yüklenemedi',
            message:
              'RevenueCat hiçbir paket döndürmedi. Offering yapılandırmasını, ürün durumlarını ve Paid Apps sözleşmesini kontrol et.',
          });
        } else {
          const loadedIds = available.map((p) => p.product.identifier);
          const loadedProductIds = loadedIds.map(storeProductId);
          const missing = productIds.filter((id) => !loadedProductIds.includes(id));
          setLoadError(
            missing.length > 0
              ? {
                title: 'Bazı paketler yüklenemedi',
                message: `Gelen: ${loadedIds.join(', ')}. Gelmeyen: ${missing.join(', ')}.`,
              }
              : null,
          );
        }
      } catch (error: any) {
        if (mounted) {
          setAvailable(false);
          setConnected(false);
          setLoadError({
            title: 'Abonelik paketleri yüklenemedi',
            message: error?.message
              ?? (Platform.OS === 'android'
                ? 'RevenueCat bağlantısı kurulamadı. Uygulamayı Google Play test kanalından yükleyin.'
                : 'RevenueCat bağlantısı kurulamadı. TestFlight veya development build gerekir.'),
          });
        }
      } finally {
        if (mounted) setLoadingProducts(false);
      }
    };

    void start();
    return () => {
      mounted = false;
    };
  }, [businessId, productIds]);

  const packageForPlan = useCallback((plan: string) => {
    const productId = BUSINESS_STORE_PRODUCT_IDS[plan as BusinessStorePlanKey];
    return packages.find((p) => storeProductId(p.product.identifier) === productId) ?? null;
  }, [packages]);

  /** abonelik.tsx fiyat etiketleri için ürün nesnesi döndürür (priceString taşır) */
  const productForPlan = useCallback((plan: string): PurchasesStoreProduct | null => {
    return packageForPlan(plan)?.product ?? null;
  }, [packageForPlan]);

  /**
   * Satın alma sonrası backend'i tazele. Abonelik durumunu RevenueCat webhook'u
   * yazdığı için küçük bir gecikme olabilir; birkaç kez deneriz.
   */
  const refreshWithRetry = useCallback(async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      await onVerified();
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500));
    }
  }, [onVerified]);

  const purchasePlan = useCallback(async (plan: string) => {
    if (!agreementAccepted) {
      Toast.show({ type: 'error', text1: 'Abonelik sözleşmesini kabul etmelisiniz' });
      return;
    }
    const Purchases = purchasesRef.current;
    const pkg = packageForPlan(plan);
    if (!Purchases || !pkg) {
      Toast.show({ type: 'error', text1: 'Abonelik paketi hazır değil' });
      return;
    }

    setProcessing(true);
    try {
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      const isActive = !!customerInfo.entitlements.active[ENTITLEMENT_ID];
      if (isActive) {
        Toast.show({ type: 'success', text1: 'Abonelik aktif', text2: 'Satın alma doğrulandı' });
        await refreshWithRetry();
      } else {
        Toast.show({ type: 'error', text1: 'Abonelik doğrulanamadı', text2: 'Lütfen tekrar deneyin' });
      }
    } catch (error: any) {
      // Kullanıcı iptal ettiyse hata gösterme
      if (!error?.userCancelled) {
        Toast.show({ type: 'error', text1: error?.message ?? 'Ödeme tamamlanamadı' });
      }
    } finally {
      setProcessing(false);
    }
  }, [agreementAccepted, packageForPlan, refreshWithRetry]);

  const restore = useCallback(async () => {
    const Purchases = purchasesRef.current;
    if (!Purchases) return;
    setProcessing(true);
    try {
      const customerInfo = await Purchases.restorePurchases();
      if (customerInfo.entitlements.active[ENTITLEMENT_ID]) {
        Toast.show({ type: 'success', text1: 'Abonelik geri yüklendi' });
        await refreshWithRetry();
      } else {
        Toast.show({ type: 'info', text1: 'Aktif abonelik bulunamadı' });
      }
    } catch (error: any) {
      Toast.show({ type: 'error', text1: error?.message ?? 'Satın alımlar geri yüklenemedi' });
    } finally {
      setProcessing(false);
    }
  }, [refreshWithRetry]);

  const manage = useCallback(async () => {
    const Purchases = purchasesRef.current;
    if (!Purchases) return;
    try {
      await Purchases.showManageSubscriptions();
    } catch (error: any) {
      Toast.show({ type: 'error', text1: error?.message ?? 'Abonelik yönetimi açılamadı' });
    }
  }, []);

  return {
    available,
    connected,
    products: packages.map((p) => p.product),
    loadingProducts,
    processing,
    loadError,
    productForPlan,
    purchasePlan,
    restore,
    manage,
  };
}
