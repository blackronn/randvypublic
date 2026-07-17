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

function isExpoGo() {
  return Constants.appOwnership === 'expo';
}

function transactionIdOf(purchase: Purchase) {
  return (purchase as { transactionId?: string | null }).transactionId ?? null;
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
      return;
    }

    let mounted = true;
    let purchaseSub: { remove: () => void } | null = null;
    let errorSub: { remove: () => void } | null = null;

    const start = async () => {
      try {
        setAvailable(true);
        setLoadingProducts(true);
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

        const loaded = await iap.fetchProducts({ skus: productIds, type: 'subs' });
        if (mounted) setProducts(Array.isArray(loaded) ? loaded : []);
      } catch {
        if (mounted) {
          setAvailable(false);
          setConnected(false);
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
    setProcessing(true);
    processingRef.current = true;
    try {
      await iap.requestPurchase({
        type: 'subs',
        request: {
          apple: { sku: productId },
          google: { skus: [productId] },
        },
      });
    } catch (error: any) {
      processingRef.current = false;
      setProcessing(false);
      Toast.show({ type: 'error', text1: error?.message ?? 'Apple ödeme başlatılamadı' });
    }
  }, [agreementAccepted]);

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
    productForPlan,
    purchasePlan,
    restore,
    manage,
  };
}
