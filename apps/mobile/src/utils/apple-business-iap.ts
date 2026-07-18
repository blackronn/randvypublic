import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import Toast from 'react-native-toast-message';
import { api } from '@/services/api';

import type { ProductOrSubscription, Purchase } from 'expo-iap';

export const APPLE_BUSINESS_PRODUCT_IDS = {
  MONTHLY: 'com.randvy.business.monthly',
  QUARTERLY: 'com.randvy.business.quarterly',
  BIANNUAL: 'com.randvy.business.biannual',
  ANNUAL: 'com.randvy.business.annual',
} as const;

export type AppleBusinessPlanKey = keyof typeof APPLE_BUSINESS_PRODUCT_IDS;

type ExpoIapModule = typeof import('expo-iap');

type UseAppleBusinessIapInput = {
  businessId?: string | null;
  agreementAccepted: boolean;
  agreementVersion: string;
  onVerified: () => Promise<void> | void;
};

type AppleIapLoadError = {
  title: string;
  message: string;
};

function isExpoGo() {
  return Constants.appOwnership === 'expo';
}

function transactionIdOf(purchase: Purchase) {
  const candidate = purchase as {
    transactionId?: string | null;
    id?: string | null;
    purchaseToken?: string | null;
  };
  return candidate.transactionId ?? candidate.id ?? candidate.purchaseToken ?? null;
}

async function fetchAppleProducts(iap: ExpoIapModule, productIds: string[]) {
  const fetched = await iap.fetchProducts({ skus: productIds, type: 'subs' });
  const products = Array.isArray(fetched) ? fetched : [];
  if (products.length > 0 || productIds.length <= 1) return products;

  const bySku = await Promise.all(
    productIds.map(async (sku) => {
      try {
        const result = await iap.fetchProducts({ skus: [sku], type: 'subs' });
        return Array.isArray(result) ? result : [];
      } catch {
        return [];
      }
    }),
  );
  return bySku.flat();
}

export function useAppleBusinessIap({
  businessId,
  agreementAccepted,
  agreementVersion,
  onVerified,
}: UseAppleBusinessIapInput) {
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [products, setProducts] = useState<ProductOrSubscription[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loadError, setLoadError] = useState<AppleIapLoadError | null>(null);
  const iapRef = useRef<ExpoIapModule | null>(null);
  const processingRef = useRef(false);

  const productIds = useMemo(() => Object.values(APPLE_BUSINESS_PRODUCT_IDS), []);

  const verifyPurchase = useCallback(async (purchase: Purchase) => {
    if (!businessId) return false;
    const transactionId = transactionIdOf(purchase);
    if (!transactionId) {
      Toast.show({ type: 'error', text1: 'Apple işlem bilgisi alınamadı' });
      return false;
    }

    await api.post(`/api/businesses/${businessId}/subscription/apple/verify`, {
      transactionId,
      agreementAccepted,
      agreementVersion,
    });
    await onVerified();
    Toast.show({ type: 'success', text1: 'Apple aboneliği aktif', text2: 'Aboneliğiniz doğrulandı' });
    return true;
  }, [agreementAccepted, agreementVersion, businessId, onVerified]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || isExpoGo()) {
      setAvailable(false);
      setConnected(false);
      setLoadError(null);
      return;
    }

    let mounted = true;
    let purchaseSub: { remove: () => void } | null = null;
    let errorSub: { remove: () => void } | null = null;

    const start = async () => {
      try {
        setAvailable(true);
        setLoadingProducts(true);
        setLoadError(null);
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const iap = require('expo-iap') as ExpoIapModule;
        iapRef.current = iap;

        await iap.initConnection();
        if (!mounted) return;
        setConnected(true);

        purchaseSub = iap.purchaseUpdatedListener(async (purchase) => {
          if (processingRef.current) return;
          processingRef.current = true;
          setProcessing(true);
          try {
            const ok = await verifyPurchase(purchase);
            if (ok) {
              await iap.finishTransaction({ purchase, isConsumable: false });
            }
          } catch (error: any) {
            Toast.show({ type: 'error', text1: error?.message ?? 'Apple ödeme doğrulanamadı' });
          } finally {
            processingRef.current = false;
            setProcessing(false);
          }
        });

        errorSub = iap.purchaseErrorListener((error) => {
          Toast.show({ type: 'error', text1: error.message ?? 'Apple ödeme iptal edildi' });
        });

        const loadedProducts = await fetchAppleProducts(iap, productIds);
        if (mounted) {
          setProducts(loadedProducts);
          if (loadedProducts.length === 0) {
            setLoadError({
              title: 'Apple ürünleri yüklenemedi',
              message: `StoreKit hiçbir abonelik ürünü döndürmedi. İstenen SKU'lar: ${productIds.join(', ')}. App Store Connect ürün durumlarını, DSA/Paid Apps ayarlarını ve TestFlight build eşleşmesini kontrol et.`,
            });
          } else if (loadedProducts.length < productIds.length) {
            const loadedIds = loadedProducts.map((product) => product.id);
            const missingIds = productIds.filter((id) => !loadedIds.includes(id as any));
            setLoadError({
              title: 'Bazı Apple ürünleri yüklenemedi',
              message: `Gelen SKU: ${loadedIds.join(', ')}. Gelmeyen SKU: ${missingIds.join(', ')}.`,
            });
          } else {
            setLoadError(null);
          }
        }
      } catch (error: any) {
        if (mounted) {
          setAvailable(false);
          setConnected(false);
          setLoadError({
            title: 'Apple ürünleri yüklenemedi',
            message: error?.message ?? 'StoreKit bağlantısı kurulamadı. TestFlight veya development build gerekir.',
          });
        }
      } finally {
        if (mounted) setLoadingProducts(false);
      }
    };

    void start();

    return () => {
      mounted = false;
      purchaseSub?.remove();
      errorSub?.remove();
      void iapRef.current?.endConnection?.();
    };
  }, [productIds, verifyPurchase]);

  const productForPlan = useCallback((plan: string) => {
    const productId = APPLE_BUSINESS_PRODUCT_IDS[plan as AppleBusinessPlanKey];
    return products.find((p) => p.id === productId) ?? null;
  }, [products]);

  const purchasePlan = useCallback(async (plan: string) => {
    if (!agreementAccepted) {
      Toast.show({ type: 'error', text1: 'Abonelik sözleşmesini kabul etmelisiniz' });
      return;
    }
    const iap = iapRef.current;
    const productId = APPLE_BUSINESS_PRODUCT_IDS[plan as AppleBusinessPlanKey];
    if (!iap || !productId) {
      Toast.show({ type: 'error', text1: 'Apple abonelik ürünü hazır değil' });
      return;
    }
    // NOT: processingRef'i burada set ETME. Kilit satın alma listener'ına ait;
    // burada true yaparsak listener purchaseUpdated olayında erken return eder
    // ve doğrulama hiç çalışmaz. Buton zaten `processing` state'i ile kilitleniyor.
    setProcessing(true);
    try {
      const purchaseResult = await iap.requestPurchase({
        type: 'subs',
        request: {
          apple: { sku: productId },
          google: { skus: [productId] },
        },
      });
      const purchases = (Array.isArray(purchaseResult)
        ? purchaseResult
        : purchaseResult
          ? [purchaseResult]
          : []) as Purchase[];
      const matchingPurchase =
        purchases.find((purchase) => purchase.productId === productId)
        ?? purchases.find((purchase) => productIds.includes(purchase.productId as any))
        ?? null;

      if (matchingPurchase) {
        processingRef.current = true;
        const ok = await verifyPurchase(matchingPurchase);
        if (ok) await iap.finishTransaction({ purchase: matchingPurchase, isConsumable: false });
        processingRef.current = false;
        setProcessing(false);
        return;
      }

      setTimeout(() => {
        void (async () => {
          try {
            const purchases = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
            const activePurchase = purchases.find((purchase) => purchase.productId === productId);
            if (!activePurchase) {
              setProcessing(false);
              return;
            }
            processingRef.current = true;
            const ok = await verifyPurchase(activePurchase);
            if (ok) await iap.finishTransaction({ purchase: activePurchase, isConsumable: false });
          } catch (error: any) {
            Toast.show({ type: 'error', text1: error?.message ?? 'Apple aboneliği doğrulanamadı' });
          } finally {
            processingRef.current = false;
            setProcessing(false);
          }
        })();
      }, 3500);
    } catch (error: any) {
      processingRef.current = false;
      setProcessing(false);
      Toast.show({ type: 'error', text1: error?.message ?? 'Apple ödeme başlatılamadı' });
    }
  }, [agreementAccepted, productIds, verifyPurchase]);

  const restore = useCallback(async () => {
    const iap = iapRef.current;
    if (!iap) return;
    setProcessing(true);
    processingRef.current = true;
    try {
      await iap.restorePurchases();
      const purchases = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
      const active = purchases.filter((p) => productIds.includes(p.productId as any));
      if (active.length === 0) {
        Toast.show({ type: 'info', text1: 'Aktif Apple aboneliği bulunamadı' });
        return;
      }
      for (const purchase of active) {
        const ok = await verifyPurchase(purchase);
        if (ok) await iap.finishTransaction({ purchase, isConsumable: false });
      }
    } catch (error: any) {
      Toast.show({ type: 'error', text1: error?.message ?? 'Satın alımlar geri yüklenemedi' });
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }, [productIds, verifyPurchase]);

  const manage = useCallback(async () => {
    const iap = iapRef.current;
    if (!iap) return;
    await iap.deepLinkToSubscriptions({
      skuAndroid: APPLE_BUSINESS_PRODUCT_IDS.MONTHLY,
      packageNameAndroid: 'com.randvy.app',
    });
  }, []);

  return {
    available,
    connected,
    products,
    loadingProducts,
    processing,
    loadError,
    productForPlan,
    purchasePlan,
    restore,
    manage,
  };
}
