import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import type { PurchasesStoreProduct } from 'react-native-purchases';
import { useApiQuery } from '@/hooks/useApi';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { LoadingSpinner } from '@/components/ui';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { differenceInDays, format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { resolveAttemptId, supportsRecurring } from '@/utils/payment-checkout';
import { useBusinessStoreIap } from '@/utils/revenuecat-business-iap';
import { RandvyLogo } from '@/components/brand/RandvyLogo';

// ─── Tipler ───────────────────────────────────────────────────────────────────
type SubStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'TRIALING';
type PlanKey   = 'MONTHLY' | 'QUARTERLY' | 'BIANNUAL' | 'ANNUAL' | 'CUSTOM';
type SubscriptionSource = 'APPLE' | 'GOOGLE_PLAY' | 'IYZICO' | 'ADMIN_GRANT' | 'STRIPE' | 'TAMI';
const BUSINESS_SUBSCRIPTION_VERSION = '2026-07-10';
const APP_STORE_PLAN_PRICES_KURUS: Record<'MONTHLY' | 'QUARTERLY' | 'BIANNUAL' | 'ANNUAL', number> = {
  MONTHLY: 115900,
  QUARTERLY: 329900,
  BIANNUAL: 619900,
  ANNUAL: 1149900,
};

interface Payment {
  id: string;
  amount: number;
  currency: string;
  method: 'CARD' | 'CASH';
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  paidAt: string | null;
  createdAt: string;
}

interface Subscription {
  id: string;
  plan: PlanKey;
  status: SubStatus;
  startDate: string;
  endDate: string;
  price: number;
  isRecurring: boolean;
  source: SubscriptionSource;
  payments: Payment[];
}

interface Plan {
  key: string;
  label: string;
  months: number;
  amountKurus: number;
}

interface PlanResponse {
  plans: Plan[];
  provider: 'stripe' | 'tami' | 'iyzico';
  capabilities?: { oneTime: boolean; recurring: boolean };
}

// ─── Yardımcılar ──────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<SubStatus, { label: string; color: string; bg: string }> = {
  ACTIVE:    { label: 'Aktif',         color: '#059669', bg: '#d1fae5' },
  TRIALING:  { label: 'Deneme',        color: '#d97706', bg: '#fef3c7' },
  EXPIRED:   { label: 'Süresi Doldu',  color: '#dc2626', bg: '#fee2e2' },
  CANCELLED: { label: 'İptal Edildi',  color: '#6b7280', bg: '#f3f4f6' },
};

function fmtDate(d: string) { return format(new Date(d), 'd MMMM yyyy', { locale: tr }); }
function fmtTL(kurus: number) { return `₺${(kurus / 100).toLocaleString('tr-TR')}`; }
function fmtCurrency(amount: number, currency: string) {
  const sym = currency.toUpperCase() === 'TRY' ? '₺' : currency.toUpperCase();
  return `${sym}${amount.toLocaleString('tr-TR')}`;
}

type TrialInfo = {
  label: string;
  description: string;
};

function applePeriodLabel(months: number) {
  if (months === 1) return 'ay';
  if (months === 12) return 'yıl';
  return `${months} ay`;
}

function introPeriodLabel(product: PurchasesStoreProduct): string {
  const intro = product.introPrice;
  if (!intro) return 'deneme süresi';

  const count = intro.periodNumberOfUnits || 1;
  const unit = intro.periodUnit?.toUpperCase();

  if (unit === 'DAY') return `${count} gün`;
  if (unit === 'WEEK') return `${count} hafta`;
  if (unit === 'MONTH') return `${count} ay`;
  if (unit === 'YEAR') return `${count} yıl`;
  if (intro.period === 'P1M') return '1 ay';
  return 'deneme süresi';
}

function freeTrialInfo(product: PurchasesStoreProduct | null, plan: Plan, priceLabel: string): TrialInfo | null {
  const intro = product?.introPrice;
  if (!intro || intro.price > 0) return null;

  const period = introPeriodLabel(product);
  const renewalPeriod = applePeriodLabel(plan.months);
  return {
    label: `İlk ${period} ücretsiz`,
    description: `Uygun yeni aboneler için ilk ${period} ücret alınmaz; sonra ${priceLabel}/${renewalPeriod} olarak yenilenir.`,
  };
}

// ─── Plan Seçimi ──────────────────────────────────────────────────────────────
function PlanSelector({ plans, selected, onSelect, applePriceLabels, trialInfos }: {
  plans: Plan[];
  selected: string;
  onSelect: (key: string) => void;
  applePriceLabels?: Record<string, string>;
  trialInfos?: Record<string, TrialInfo | null>;
}) {
  const monthlyKurus = plans.find((p) => p.key === 'MONTHLY')?.amountKurus ?? APP_STORE_PLAN_PRICES_KURUS.MONTHLY;

  return (
    <View style={s.planGrid}>
      {plans.map((plan) => {
        const isActive  = selected === plan.key;
        const perMonth  = Math.round(plan.amountKurus / plan.months);
        const saving    = Math.round(100 - (perMonth / monthlyKurus) * 100);
        const showBadge = saving > 0;
        const priceLabel = applePriceLabels?.[plan.key] ?? fmtTL(plan.amountKurus);
        const trialInfo = trialInfos?.[plan.key] ?? null;

        return (
          <TouchableOpacity
            key={plan.key}
            style={[s.planCard, isActive && s.planCardActive]}
            onPress={() => onSelect(plan.key)}
            activeOpacity={0.8}
          >
            <View style={s.planCardMain}>
              <View style={s.planCardCopy}>
                <View style={s.planCardTopRow}>
                  <Text style={[s.planCardLabel, isActive && s.planCardLabelActive]}>{plan.label}</Text>
                  {showBadge && (
                    <View style={s.savingBadge}>
                      <Text style={s.savingBadgeText}>%{saving} tasarruf</Text>
                    </View>
                  )}
                </View>
                {trialInfo ? (
                  <View style={s.planTrialPill}>
                    <Feather name="gift" size={12} color="#047857" />
                    <Text style={s.planTrialPillText}>{trialInfo.label}</Text>
                  </View>
                ) : null}
                <Text style={[s.planCardSub, isActive && s.planCardSubActive]}>
                  {trialInfo
                    ? trialInfo.description
                    : plan.months > 1
                      ? `${fmtTL(perMonth)}/ay ortalama`
                      : 'Aylık otomatik yenilenir'}
                </Text>
              </View>
              <View style={s.planPriceCol}>
                <Text style={[s.planCardPrice, isActive && s.planCardPriceActive]}>
                  {priceLabel}
                </Text>
                <Text style={[s.planPeriodText, isActive && s.planCardSubActive]}>
                  /{applePeriodLabel(plan.months)}
                </Text>
              </View>
            </View>
            {isActive && (
              <View style={s.planCheck}>
                <Feather name="check" size={12} color="#fff" />
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Ana Ekran ────────────────────────────────────────────────────────────────
export default function AbonelikScreen() {
  const router       = useRouter();
  const insets       = useSafeAreaInsets();
  const qc           = useQueryClient();
  const { businessId } = useOwnedBusiness();

  const [selectedPlan, setSelectedPlan] = useState(
    Platform.OS === 'ios' || Platform.OS === 'android' ? 'MONTHLY' : 'QUARTERLY',
  );
  const [billingType, setBillingType]   = useState<'one_time' | 'recurring'>('one_time');
  const [paying, setPaying]             = useState(false);
  const [cancelling, setCancelling]     = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);

  useEffect(() => {
    setAgreementAccepted(false);
  }, [selectedPlan, billingType]);

  const { data: sub, isLoading, error: subError, refetch: refetchSub } = useApiQuery<Subscription | null>(
    ['business-subscription', businessId],
    `/api/businesses/${businessId}/subscription`,
    { enabled: !!businessId },
  );

  const { data: plansData, isLoading: plansLoading, refetch: refetchPlans } = useApiQuery<PlanResponse>(
    ['subscription-plans', businessId],
    `/api/businesses/${businessId}/subscription/plans`,
    { enabled: !!businessId },
  );

  // Fallback planlar — backend yanıt vermezse kullanıcı en azından planları görür
  const FALLBACK_PLANS: Plan[] = [
    { key: 'MONTHLY',   label: 'Aylık',    months: 1,  amountKurus: APP_STORE_PLAN_PRICES_KURUS.MONTHLY },
    { key: 'QUARTERLY', label: '3 Aylık',  months: 3,  amountKurus: APP_STORE_PLAN_PRICES_KURUS.QUARTERLY },
    { key: 'BIANNUAL',  label: '6 Aylık',  months: 6,  amountKurus: APP_STORE_PLAN_PRICES_KURUS.BIANNUAL },
    { key: 'ANNUAL',    label: 'Yıllık',   months: 12, amountKurus: APP_STORE_PLAN_PRICES_KURUS.ANNUAL },
  ];
  const useStoreCheckout = Platform.OS === 'ios' || Platform.OS === 'android';
  const storeName = Platform.OS === 'android' ? 'Google Play' : 'Apple App Store';
  const storeSource: SubscriptionSource = Platform.OS === 'android' ? 'GOOGLE_PLAY' : 'APPLE';
  const rawPlans = (plansData?.plans?.length ?? 0) > 0 ? plansData!.plans : FALLBACK_PLANS;
  const plans = useStoreCheckout
    ? rawPlans.map((plan) => ({
      ...plan,
      amountKurus: APP_STORE_PLAN_PRICES_KURUS[plan.key as keyof typeof APP_STORE_PLAN_PRICES_KURUS] ?? plan.amountKurus,
    }))
    : rawPlans;
  const recurringSupported = !useStoreCheckout && supportsRecurring(plansData?.capabilities);
  const monthlyKurus = plans.find((p) => p.key === 'MONTHLY')?.amountKurus ?? APP_STORE_PLAN_PRICES_KURUS.MONTHLY;
  const daysLeft = sub ? differenceInDays(new Date(sub.endDate), new Date()) : 0;
  const isExpiring = sub?.status === 'ACTIVE' && daysLeft <= 7 && daysLeft >= 0;
  // Mevcut paid period var mı? (status ne olursa olsun, ödenen gün varsa korunur)
  const hasPaidDaysLeft = !!sub && sub.status !== 'EXPIRED' && daysLeft > 0;
  const managedOutsideStore = useStoreCheckout && hasPaidDaysLeft && sub?.source !== storeSource;
  const showRenew = !managedOutsideStore;
  const cfg        = sub ? STATUS_CONFIG[sub.status] : null;

  const refreshSubscription = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ['business-subscription', businessId] });
    await refetchSub();
  }, [businessId, qc, refetchSub]);

  const storeIap = useBusinessStoreIap({
    businessId,
    agreementAccepted,
    agreementVersion: BUSINESS_SUBSCRIPTION_VERSION,
    onVerified: refreshSubscription,
  });
  const selectedStoreProduct = storeIap.productForPlan(selectedPlan);
  const isStorePlanReady = !useStoreCheckout || (!managedOutsideStore && !!selectedStoreProduct);
  const selectedStorePrice = selectedStoreProduct?.priceString ?? null;
  const storePriceLabels = useMemo(() => {
    if (!useStoreCheckout) return {};
    return plans.reduce<Record<string, string>>((acc, plan) => {
      const product = storeIap.productForPlan(plan.key);
      const price = product?.priceString ?? null;
      if (price) acc[plan.key] = price;
      return acc;
    }, {});
  }, [plans, storeIap, useStoreCheckout]);
  const storeTrialInfos = useMemo(() => {
    if (!useStoreCheckout) return {};
    return plans.reduce<Record<string, TrialInfo | null>>((acc, plan) => {
      const product = storeIap.productForPlan(plan.key);
      const price = product?.priceString ?? fmtTL(plan.amountKurus);
      acc[plan.key] = freeTrialInfo(product, plan, price);
      return acc;
    }, {});
  }, [plans, storeIap, useStoreCheckout]);
  const selectedStoreTrialInfo = storeTrialInfos[selectedPlan] ?? null;

  const handleCancel = () => {
    Alert.alert(
      'Aboneliği İptal Et',
      'Aboneliğiniz dönem sonunda sona erecek. Mevcut dönem boyunca erişiminiz devam eder.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'İptal Et',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              await api.post(`/api/businesses/${businessId}/subscription/cancel`);
              await qc.invalidateQueries({ queryKey: ['business-subscription', businessId] });
              Toast.show({ type: 'info', text1: 'Abonelik iptal edildi', text2: 'Dönem sonunda sona erecek' });
            } catch (e: any) {
              Toast.show({ type: 'error', text1: e?.message ?? 'Hata oluştu' });
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  const handleReactivate = async () => {
    setReactivating(true);
    try {
      await api.post(`/api/businesses/${businessId}/subscription/renew`);
      await qc.invalidateQueries({ queryKey: ['business-subscription', businessId] });
      Toast.show({ type: 'success', text1: 'Abonelik yeniden aktifleştirildi' });
    } catch (e: any) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? e?.message ?? 'Hata oluştu';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setReactivating(false);
    }
  };

  const verifyAndActivate = async (attemptId: string) => {
    await api.post(`/api/businesses/${businessId}/subscription/verify`, {
      attemptId,
    });
    await qc.invalidateQueries({ queryKey: ['business-subscription', businessId] });
    Toast.show({ type: 'success', text1: '✓ Ödeme tamamlandı', text2: 'Aboneliğiniz aktifleştirildi' });
  };

  const handlePay = async () => {
    if (!businessId || paying) return;
    if (!agreementAccepted) {
      Toast.show({ type: 'error', text1: 'Abonelik sözleşmesini kabul etmelisiniz' });
      return;
    }
    if (useStoreCheckout) {
      if (!storeIap.available) {
        Toast.show({
          type: 'error',
          text1: `${storeName} ödemesi bu build’de hazır değil`,
          text2: Platform.OS === 'android'
            ? 'Uygulamayı Google Play test kanalından yükleyin.'
            : 'StoreKit için development build veya TestFlight gerekir.',
        });
        return;
      }
      await storeIap.purchasePlan(selectedPlan);
      return;
    }
    setPaying(true);
    try {
      // Expo Go'da exp://..., production'da appointly:// — ortama göre otomatik
      const successBase = Linking.createURL('subscription/success');

      // 1. Backend'den checkout URL al
      const payPlan = recurringSupported && billingType === 'recurring' ? 'MONTHLY' : selectedPlan;
      const res = await api.post<{ data: { checkoutUrl: string; attemptId: string; sessionId: string } }>(
        `/api/businesses/${businessId}/subscription/checkout`,
        {
          plan: payPlan,
          billingType: recurringSupported ? billingType : 'one_time',
          agreementAccepted: true,
          agreementVersion: BUSINESS_SUBSCRIPTION_VERSION,
          returnTarget: successBase,
        },
      );
      const { checkoutUrl, attemptId } = res.data.data;

      // 2. Sistem tarayıcısında Stripe Checkout aç
      const result = await WebBrowser.openAuthSessionAsync(checkoutUrl, successBase);

      if (result.type === 'success') {
        // URL'den session_id parse et (yoksa checkout'tan geleni kullan)
        await verifyAndActivate(resolveAttemptId({
          callbackUrl: result.url,
          checkoutAttemptId: attemptId,
        }));

      } else if (result.type === 'cancel' || result.type === 'dismiss') {
        // Tarayıcı kapandı ama ödeme gerçekleşmiş olabilir — Stripe'a sor
        try {
          await verifyAndActivate(attemptId);
        } catch {
          // Gerçekten iptal edildi
          Toast.show({ type: 'info', text1: 'Ödeme tamamlanmadı veya iptal edildi' });
        }
      }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? 'Ödeme başlatılamadı';
      Toast.show({ type: 'error', text1: msg });
    } finally {
      setPaying(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Abonelik</Text>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <LoadingSpinner fullScreen />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>

          {/* ── API hatası ── */}
          {subError && (
            <View style={s.errorBox}>
              <Feather name="wifi-off" size={16} color={colors.error} />
              <View style={{ flex: 1 }}>
                <Text style={s.errorTitle}>Abonelik bilgileri yüklenemedi</Text>
                <Text style={s.errorSub}>Sunucuya bağlanılamadı veya yetki sorunu olabilir.</Text>
              </View>
              <TouchableOpacity onPress={() => { void refetchSub(); void refetchPlans(); }} style={s.retryBtn}>
                <Text style={s.retryBtnText}>Tekrar dene</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── Abonelik kaydı yok — yeni satın al ── */}
          {!subError && !sub && (
            <View style={s.emptySubBox}>
              <View style={s.emptySubIcon}>
                <Feather name="credit-card" size={28} color={colors.primary} />
              </View>
              <Text style={s.emptySubTitle}>Henüz aktif aboneliğin yok</Text>
              <Text style={s.emptySubText}>
                Aşağıdan bir plan seçerek aboneliğini başlat. İstediğin zaman iptal edebilirsin.
              </Text>
            </View>
          )}

          {useStoreCheckout && (
            <View style={s.appleHero}>
              <View style={s.appleHeroIcon}>
                <RandvyLogo size={24} markOnly />
              </View>
              <View style={s.appleHeroCopy}>
                <Text style={s.appleHeroTitle}>Randvy İşletme aboneliği</Text>
                <Text style={s.appleHeroText}>
                  {managedOutsideStore
                    ? sub?.source === 'ADMIN_GRANT'
                      ? 'Bu abonelik Randvy tarafından hediye edildi. Süre bitene kadar yeni ödeme alınmaz.'
                      : 'Aboneliğiniz web üzerinden devam ediyor. Ödeme alanı mevcut aboneliğiniz sona erene kadar kapalıdır.'
                    : `Ödeme ${storeName} üzerinden güvenle alınır. Aboneliğinizi mağaza hesabınızdan istediğiniz zaman yönetebilirsiniz.`}
                </Text>
              </View>
            </View>
          )}

          {useStoreCheckout && !managedOutsideStore && storeIap.loadError && (
            <View style={s.appleIapErrorBox}>
              <Feather name="alert-circle" size={16} color={colors.error} />
              <View style={{ flex: 1 }}>
                <Text style={s.appleIapErrorTitle}>{storeIap.loadError.title}</Text>
                <Text style={s.appleIapErrorText}>{storeIap.loadError.message}</Text>
              </View>
            </View>
          )}

          {/* ── Mevcut abonelik durumu ── */}
          {sub && (
            <View style={s.statusCard}>
              <View style={s.statusTop}>
                <View>
                  <Text style={s.planLabel}>
                    {{ MONTHLY: 'Aylık', QUARTERLY: '3 Aylık', BIANNUAL: '6 Aylık', ANNUAL: 'Yıllık', CUSTOM: 'Özel' }[sub.plan]} Plan
                  </Text>
                  {sub.isRecurring && (
                    <View style={s.recurringBadge}>
                      <Feather name="refresh-cw" size={10} color={colors.primary} />
                      <Text style={s.recurringText}>Otomatik yenileme</Text>
                    </View>
                  )}
                </View>
                {cfg && (
                  <View style={[s.statusBadge, { backgroundColor: cfg.bg }]}>
                    <Text style={[s.statusBadgeText, { color: cfg.color }]}>{cfg.label}</Text>
                  </View>
                )}
              </View>

              {(sub.status === 'ACTIVE' || (sub.status === 'CANCELLED' && daysLeft > 0)) && (
                <View style={s.expiryRow}>
                  <View style={s.expiryItem}>
                    <Text style={s.expiryLabel}>Başlangıç</Text>
                    <Text style={s.expiryValue}>{fmtDate(sub.startDate)}</Text>
                  </View>
                  <View style={s.expiryDivider} />
                  <View style={s.expiryItem}>
                    <Text style={s.expiryLabel}>{sub.status === 'CANCELLED' ? 'İptal Tarihi' : 'Bitiş'}</Text>
                    <Text style={s.expiryValue}>{fmtDate(sub.endDate)}</Text>
                  </View>
                  <View style={s.expiryDivider} />
                  <View style={s.expiryItem}>
                    <Text style={s.expiryLabel}>Kalan</Text>
                    <Text style={[s.expiryValue, (isExpiring || sub.status === 'CANCELLED') && { color: '#dc2626' }]}>
                      {daysLeft < 0 ? '—' : `${daysLeft} gün`}
                    </Text>
                  </View>
                </View>
              )}

              {sub.status === 'EXPIRED' && (
                <Text style={s.expiredNote}>Aboneliğiniz {fmtDate(sub.endDate)} tarihinde sona erdi.</Text>
              )}

              {sub.isRecurring && sub.status === 'ACTIVE' && (
                <View style={s.autoRenewNote}>
                  <Feather name="check-circle" size={14} color="#059669" />
                  <Text style={s.autoRenewText}>
                    {fmtDate(sub.endDate)} tarihinde otomatik olarak yenilenecek.
                  </Text>
                </View>
              )}

              {/* Cancel button for active subscriptions */}
              {sub.status === 'ACTIVE' && !useStoreCheckout && sub.source === 'STRIPE' && sub.isRecurring && (
                <TouchableOpacity
                  style={s.cancelBtn}
                  onPress={handleCancel}
                  disabled={cancelling}
                >
                  {cancelling ? <ActivityIndicator size="small" color={colors.error} /> : (
                    <>
                      <Feather name="x-circle" size={14} color={colors.error} />
                      <Text style={s.cancelBtnText}>Aboneliği İptal Et</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {sub.status === 'ACTIVE' && useStoreCheckout && sub.source === storeSource && (
                <TouchableOpacity
                  style={s.appleManageBtn}
                  onPress={() => void storeIap.manage()}
                  disabled={!storeIap.available}
                >
                  <Feather name="external-link" size={14} color={colors.primary} />
                  <Text style={s.reactivateBtnText}>{storeName} aboneliğini yönet</Text>
                </TouchableOpacity>
              )}

              {/* Info: cancelled but still within period */}
              {sub.status === 'CANCELLED' && daysLeft > 0 && !useStoreCheckout && (
                <View style={s.autoRenewNote}>
                  <Feather name="info" size={14} color="#d97706" />
                  <Text style={[s.autoRenewText, { color: '#92400e' }]}>
                    Abonelik iptal edildi. {fmtDate(sub.endDate)} tarihine kadar erişiminiz devam ediyor.
                  </Text>
                </View>
              )}

              {sub.status === 'CANCELLED' && daysLeft > 0 && useStoreCheckout && sub.source === storeSource && (
                <TouchableOpacity
                  style={s.appleManageBtn}
                  onPress={() => void storeIap.manage()}
                  disabled={!storeIap.available}
                >
                  <Feather name="external-link" size={14} color={colors.primary} />
                  <Text style={s.reactivateBtnText}>{storeName} aboneliğini yeniden etkinleştir</Text>
                </TouchableOpacity>
              )}

              {/* Reactivate button for cancelled subscriptions (still within period) */}
              {sub.status === 'CANCELLED' && daysLeft > 0 && !useStoreCheckout && sub.source === 'STRIPE' && (
                <TouchableOpacity
                  style={s.reactivateBtn}
                  onPress={handleReactivate}
                  disabled={reactivating}
                >
                  {reactivating ? <ActivityIndicator size="small" color={colors.primary} /> : (
                    <>
                      <Feather name="refresh-cw" size={14} color={colors.primary} />
                      <Text style={s.reactivateBtnText}>Yeniden Aktifleştir</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* ── Yaklaşan bitiş uyarısı ── */}
          {isExpiring && (
            <View style={s.warningBox}>
              <Feather name="alert-triangle" size={16} color="#d97706" />
              <Text style={s.warningText}>
                Aboneliğiniz <Text style={{ fontWeight: fontWeight.bold as any }}>{daysLeft} gün</Text> içinde sona erecek.
              </Text>
            </View>
          )}

          {/* ── Yenile / Satın Al bölümü — HER ZAMAN gözükür ── */}
          {showRenew && plans.length > 0 && (
            <View style={s.renewSection}>
              <Text style={s.sectionTitle}>
                {hasPaidDaysLeft
                  ? 'Aboneliği Uzat'
                  : sub?.status === 'EXPIRED'
                    ? 'Yeni Plan Al'
                    : 'Plan Seç'}
              </Text>

              {/* Ödenen günler korunduğunu açıkça göster — Apple aboneliklerinde dönem eklenmez. */}
              {hasPaidDaysLeft && !useStoreCheckout && (
                <View style={s.creditBox}>
                  <Feather name="shield" size={14} color="#059669" />
                  <View style={{ flex: 1 }}>
                    <Text style={s.creditTitle}>Mevcut {daysLeft} gününüz GARANTİ korunur</Text>
                    <Text style={s.creditText}>
                      Seçtiğiniz planın süresi mevcut bitiş tarihinin üzerine eklenir.
                      Hiçbir gününüzü kaybetmezsiniz.
                    </Text>
                  </View>
                </View>
              )}

              {recurringSupported && (
                <View style={s.billingToggle}>
                  <TouchableOpacity
                    style={[s.billingTab, billingType === 'one_time' && s.billingTabActive]}
                    onPress={() => setBillingType('one_time')}
                    activeOpacity={0.8}
                  >
                    <Text style={[s.billingTabText, billingType === 'one_time' && s.billingTabTextActive]}>
                      Tek Seferlik
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.billingTab, billingType === 'recurring' && s.billingTabActive]}
                    onPress={() => setBillingType('recurring')}
                    activeOpacity={0.8}
                  >
                    <Text style={[s.billingTabText, billingType === 'recurring' && s.billingTabTextActive]}>
                      Aylık Otomatik
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {billingType === 'recurring' ? (
                <View style={s.recurringCard}>
                  <Text style={s.recurringCardTitle}>Aylık Otomatik Abonelik</Text>
                  <Text style={s.recurringCardPrice}>
                    {fmtTL(monthlyKurus)}<Text style={s.recurringCardPer}>/ay</Text>
                  </Text>
                  <Text style={s.recurringCardDesc}>
                    Her ay otomatik çekilir. İstediğin zaman iptal edebilirsin; iptal edersen ödediğin dönem sonuna kadar erişimin devam eder.
                  </Text>
                </View>
              ) : (
              <>
              {useStoreCheckout && selectedStoreTrialInfo && (
                <View style={s.trialBanner}>
                  <View style={s.trialIcon}>
                    <Feather name="gift" size={16} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.trialTitle}>{selectedStoreTrialInfo.label}</Text>
                    <Text style={s.trialText}>
                      {selectedStoreTrialInfo.description}
                    </Text>
                  </View>
                </View>
              )}
              <PlanSelector
                plans={plans}
                selected={selectedPlan}
                onSelect={setSelectedPlan}
                applePriceLabels={storePriceLabels}
                trialInfos={storeTrialInfos}
              />

              {/* Önizleme: ödedikten sonra ne olacak? */}
              {(!useStoreCheckout) && (() => {
                const selectedPlanData = plans.find((p) => p.key === selectedPlan);
                if (!selectedPlanData) return null;
                const monthsToAdd = selectedPlanData.months;
                const baseDate = hasPaidDaysLeft && sub ? new Date(sub.endDate) : new Date();
                const newEnd = new Date(baseDate);
                newEnd.setMonth(newEnd.getMonth() + monthsToAdd);
                return (
                  <View style={s.previewBox}>
                    <Text style={s.previewLabel}>Yeni bitiş tarihi</Text>
                    <Text style={s.previewDate}>{fmtDate(newEnd.toISOString())}</Text>
                    {hasPaidDaysLeft && (
                      <Text style={s.previewMeta}>
                        ({daysLeft} mevcut + {monthsToAdd * 30} yeni = {daysLeft + monthsToAdd * 30} gün)
                      </Text>
                    )}
                  </View>
                );
              })()}
              </>
              )}

              <View style={s.agreementBox}>
                <Text style={s.providerText}>
                  {useStoreCheckout
                    ? selectedStoreTrialInfo
                      ? `Ödeme ${storeName} hesabınızdan alınır. ${selectedStoreTrialInfo.description} Aboneliğinizi mağaza hesabınızdan istediğiniz zaman iptal edebilirsiniz.`
                      : `Ödeme ${storeName} hesabınızdan alınır. Abonelik dönem sonunda otomatik olarak yenilenir ve mağaza hesabınızdan yönetilir.`
                    : 'Tutar KDV dâhildir. Ödeme Tami / Garanti Ödeme ve Elektronik Para Hizmetleri A.Ş. altyapısıyla alınır.'}
                </Text>
                <TouchableOpacity
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agreementAccepted }}
                  style={s.agreementRow}
                  onPress={() => setAgreementAccepted((value) => !value)}
                >
                  <Feather
                    name={agreementAccepted ? 'check-square' : 'square'}
                    size={20}
                    color={agreementAccepted ? colors.primary : colors.textTertiary}
                  />
                  <Text style={s.agreementText}>
                    <Text
                      style={s.agreementLink}
                      onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/distance-sales')}
                    >
                      Abonelik ve Mesafeli Hizmet Sözleşmesi
                    </Text>
                    &apos;ni,{' '}
                    <Text
                      style={s.agreementLink}
                      onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/terms')}
                    >
                      Kullanım Koşulları / EULA
                    </Text>
                    &apos;yı ve{' '}
                    <Text
                      style={s.agreementLink}
                      onPress={() => void WebBrowser.openBrowserAsync('https://randvy.com/legal/privacy')}
                    >
                      Gizlilik Politikası&apos;nı
                    </Text>{' '}
                    okudum ve kabul ediyorum.
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[s.payBtn, (paying || storeIap.processing || !agreementAccepted || !isStorePlanReady) && s.payBtnDisabled]}
                onPress={handlePay}
                disabled={paying || storeIap.processing || !agreementAccepted || !isStorePlanReady}
                activeOpacity={0.85}
              >
                {paying || storeIap.processing ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Feather name="credit-card" size={17} color="#fff" />
                    <Text style={s.payBtnText}>
                      {useStoreCheckout
                        ? selectedStoreTrialInfo
                          ? `Ücretsiz denemeyi başlat${selectedStorePrice ? ` · sonra ${selectedStorePrice}/${applePeriodLabel(plans.find((p) => p.key === selectedPlan)?.months ?? 1)}` : ''}`
                          : `${Platform.OS === 'android' ? 'Google Play' : 'Apple'} ile devam et${selectedStorePrice ? ` · ${selectedStorePrice}` : ''}`
                        : billingType === 'recurring'
                        ? `${fmtTL(monthlyKurus)}/ay · Öde ve Başlat`
                        : `${fmtTL(plans.find((p) => p.key === selectedPlan)?.amountKurus ?? 0)} · Öde ve Başlat`}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <Text style={s.payNote}>
                {useStoreCheckout
                  ? `Güvenli ödeme · ${storeName} · İptal ve yönetim mağaza hesabınızdan yapılır`
                  : 'Güvenli ödeme · Tami altyapısı · Hiçbir gün kaybolmaz'}
              </Text>

              {useStoreCheckout && (
                <View style={s.appleActions}>
                  <TouchableOpacity style={s.appleActionBtn} onPress={() => void storeIap.restore()} disabled={storeIap.processing}>
                    <Text style={s.appleActionText}>Satın alımları geri yükle</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.appleActionBtn} onPress={() => void storeIap.manage()} disabled={!storeIap.available}>
                    <Text style={s.appleActionText}>{storeName} aboneliğini yönet</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* ── Ödeme geçmişi ── (Apple'da gizli: gösterilen tutar App Store'un
               tahsil ettiğiyle uyuşmuyor — backend plan fiyatını yazıyoruz) */}
          {sub && sub.payments.length > 0 && sub.source !== 'APPLE' && sub.source !== 'GOOGLE_PLAY' && (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Ödeme Geçmişi</Text>
              <View style={s.paymentList}>
                {sub.payments.map((p, i) => (
                  <View key={p.id}>
                    <View style={s.paymentRow}>
                      <View style={[s.paymentIcon, { backgroundColor: p.status === 'SUCCESS' ? '#d1fae5' : '#fee2e2' }]}>
                        <Feather name={p.status === 'SUCCESS' ? 'check' : 'x'} size={13}
                          color={p.status === 'SUCCESS' ? '#059669' : '#dc2626'} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.paymentAmount}>{fmtCurrency(p.amount, p.currency)}</Text>
                        <Text style={s.paymentMeta}>
                          {p.method === 'CARD' ? 'Kart' : 'Nakit'} · {fmtDate(p.paidAt ?? p.createdAt)}
                        </Text>
                      </View>
                      <View style={[s.paymentStatus, {
                        backgroundColor: p.status === 'SUCCESS' ? '#d1fae5' : p.status === 'FAILED' ? '#fee2e2' : '#fef3c7',
                      }]}>
                        <Text style={[s.paymentStatusText, {
                          color: p.status === 'SUCCESS' ? '#059669' : p.status === 'FAILED' ? '#dc2626' : '#d97706',
                        }]}>
                          {p.status === 'SUCCESS' ? 'Başarılı' : p.status === 'FAILED' ? 'Başarısız' : 'Bekliyor'}
                        </Text>
                      </View>
                    </View>
                    {i < sub.payments.length - 1 && <View style={s.paymentDivider} />}
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* ── Destek ── */}
          <View style={s.supportBox}>
            <Feather name="headphones" size={16} color={colors.primary} />
            <Text style={s.supportText}>Abonelikle ilgili sorun yaşarsanız temsilcinizle iletişime geçin.</Text>
          </View>

        </ScrollView>
      )}
    </View>
  );
}

// ─── Stiller ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingBottom: spacing[3],
    backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border + '33',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  content: { padding: spacing[4], paddingBottom: 60, gap: spacing[3] },

  // Apple abonelik özeti
  appleHero: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3],
    backgroundColor: colors.primary + '0b', borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.primary + '2b', padding: spacing[4],
  },
  appleHeroIcon: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: colors.primary + '18', alignItems: 'center', justifyContent: 'center',
  },
  appleHeroCopy: { flex: 1, gap: 3 },
  appleHeroTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  appleHeroText: { fontSize: fontSize.xs, lineHeight: 18, color: colors.textSecondary },
  appleIapErrorBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: '#fef2f2', borderRadius: radius.lg,
    borderWidth: 1, borderColor: '#fecaca', padding: spacing[3],
  },
  appleIapErrorTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: colors.error },
  appleIapErrorText: { fontSize: fontSize.xs, lineHeight: 17, color: '#991b1b', marginTop: 2 },

  // Durum kartı
  statusCard: {
    backgroundColor: colors.white, borderRadius: radius.xl, padding: spacing[4],
    borderWidth: 1, borderColor: colors.border + '33', gap: spacing[3],
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  statusTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  planLabel: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  recurringBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  recurringText: { fontSize: fontSize.xs, color: colors.primary },

  // Tek seferlik / Aylık otomatik toggle
  billingToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 4,
    gap: 4,
    marginBottom: spacing[4],
  },
  billingTab: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billingTabActive: {
    backgroundColor: colors.white,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  billingTabText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textTertiary },
  billingTabTextActive: { color: colors.primary },

  // Recurring (aylık otomatik) kart
  recurringCard: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.primary + '0d',
    borderRadius: radius.lg,
    padding: spacing[4],
    marginBottom: spacing[4],
  },
  recurringCardTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.primary },
  recurringCardPrice: { fontSize: 28, fontWeight: fontWeight.bold as any, color: colors.primary, marginTop: 4 },
  recurringCardPer: { fontSize: fontSize.sm, fontWeight: fontWeight.medium as any, color: colors.textSecondary },
  recurringCardDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 8, lineHeight: 18 },
  statusBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold as any },
  expiryRow: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing[2], borderTopWidth: 1, borderTopColor: colors.border + '33' },
  expiryItem: { flex: 1, alignItems: 'center', gap: 2 },
  expiryLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  expiryValue: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  expiryDivider: { width: 1, height: 28, backgroundColor: colors.border + '55' },
  expiredNote: { fontSize: fontSize.sm, color: '#dc2626', textAlign: 'center' },
  autoRenewNote: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], backgroundColor: '#d1fae5', borderRadius: radius.md, padding: spacing[2] },
  autoRenewText: { flex: 1, fontSize: fontSize.xs, color: '#065f46' },

  // Uyarı
  warningBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a',
    borderRadius: radius.lg, padding: spacing[3],
  },
  warningText: { flex: 1, fontSize: fontSize.sm, color: '#92400e', lineHeight: 20 },

  // Plan seçimi
  renewSection: { gap: spacing[3] },
  sectionTitle: { fontSize: fontSize.md, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  planGrid: { gap: spacing[3] },
  planCard: {
    width: '100%', borderRadius: radius.lg, padding: spacing[4],
    borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.white,
    position: 'relative', minHeight: 112,
  },
  planCardActive: { borderColor: colors.primary, backgroundColor: colors.primary + '08' },
  planCardMain: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  planCardCopy: { flex: 1, gap: spacing[1] },
  planCardTopRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingRight: 28 },
  planCardLabel: { fontSize: fontSize.md, color: colors.textPrimary, fontWeight: fontWeight.semibold as any },
  planCardLabelActive: { color: colors.primary, fontWeight: fontWeight.semibold as any },
  planCardPrice: { fontSize: fontSize.xl, fontWeight: fontWeight.bold as any, color: colors.textPrimary, textAlign: 'right' },
  planCardPriceActive: { color: colors.primary },
  planCardSub: { fontSize: fontSize.xs, color: colors.textSecondary, lineHeight: 17 },
  planCardSubActive: { color: colors.primary + 'aa' },
  planPriceCol: { alignItems: 'flex-end', minWidth: 94 },
  planPeriodText: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  planCheck: {
    position: 'absolute', top: 8, right: 8,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
  },
  savingBadge: {
    backgroundColor: '#059669', borderRadius: 8,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  savingBadgeText: { fontSize: 9, color: '#fff', fontWeight: fontWeight.bold as any },
  planTrialPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  planTrialPillText: { fontSize: 11, color: '#047857', fontWeight: fontWeight.bold as any },
  trialBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2],
    backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0',
    borderRadius: radius.lg, padding: spacing[3],
  },
  trialIcon: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: '#d1fae5', alignItems: 'center', justifyContent: 'center',
  },
  trialTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.bold as any, color: '#065f46' },
  trialText: { fontSize: fontSize.xs, lineHeight: 17, color: '#047857', marginTop: 2 },

  // Ödeme butonu
  payBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing[2], backgroundColor: colors.primary,
    borderRadius: radius.lg, paddingVertical: spacing[4],
    ...Platform.select({
      ios: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  payBtnDisabled: { opacity: 0.7 },
  payBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: fontWeight.bold as any },
  payNote: { textAlign: 'center', fontSize: fontSize.xs, color: colors.textSecondary },
  agreementBox: {
    gap: spacing[2], padding: spacing[3], borderRadius: radius.lg,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  providerText: { fontSize: fontSize.xs, lineHeight: 18, color: colors.textSecondary },
  agreementRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
  agreementText: { flex: 1, fontSize: fontSize.xs, lineHeight: 18, color: colors.textSecondary },
  agreementLink: { color: colors.primary, fontWeight: fontWeight.semibold as any },

  // Ödeme geçmişi
  section: { gap: spacing[2] },
  paymentList: { backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border + '33', overflow: 'hidden' },
  paymentRow: { flexDirection: 'row', alignItems: 'center', padding: spacing[3], gap: spacing[3] },
  paymentIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  paymentAmount: { fontSize: fontSize.md, fontWeight: fontWeight.semibold as any, color: colors.textPrimary },
  paymentMeta: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 1 },
  paymentStatus: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  paymentStatusText: { fontSize: 10, fontWeight: fontWeight.semibold as any },
  paymentDivider: { height: 1, backgroundColor: colors.border + '33', marginLeft: 52 },

  cancelBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.error + '44',
    backgroundColor: '#fee2e2', justifyContent: 'center',
  },
  cancelBtnText: { fontSize: fontSize.sm, color: colors.error, fontWeight: fontWeight.medium },
  reactivateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary + '44',
    backgroundColor: colors.primaryLight + '33', justifyContent: 'center',
  },
  reactivateBtnText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
  appleManageBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: spacing[3],
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary + '44',
    backgroundColor: colors.primaryLight + '33', justifyContent: 'center',
  },

  // Destek
  supportBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: colors.primaryLight + '22', borderRadius: radius.lg, padding: spacing[3],
  },
  supportText: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary },

  // Hata kutusu
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2],
    backgroundColor: '#fee2e2', borderRadius: radius.lg, padding: spacing[3],
    borderWidth: 1, borderColor: '#fca5a5',
  },
  errorTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold as any, color: '#991b1b' },
  errorSub: { fontSize: fontSize.xs, color: '#991b1b', marginTop: 2 },
  retryBtn: {
    backgroundColor: '#fff', borderRadius: radius.md,
    paddingHorizontal: spacing[3], paddingVertical: 6,
    borderWidth: 1, borderColor: '#fca5a5',
  },
  retryBtnText: { fontSize: fontSize.xs, color: '#991b1b', fontWeight: fontWeight.semibold as any },

  // Kalan gün koruma kutusu (billing güvencesi)
  creditBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#d1fae5',
    borderWidth: 1.5,
    borderColor: '#86efac',
    borderRadius: radius.lg,
    padding: spacing[3],
  },
  creditTitle: { fontSize: fontSize.sm, color: '#065f46', fontWeight: fontWeight.bold as any, marginBottom: 3 },
  creditText: { fontSize: 12, color: '#065f46', lineHeight: 17 },

  // Ödeme önizleme kutusu
  previewBox: {
    backgroundColor: colors.primaryLight + '22',
    borderRadius: radius.md,
    padding: spacing[3],
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: colors.primary + '33',
  },
  previewLabel: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: fontWeight.medium },
  previewDate: { fontSize: fontSize.lg, color: colors.primary, fontWeight: fontWeight.bold as any },
  previewMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  appleActions: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  appleActionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: spacing[2],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  appleActionText: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    fontWeight: fontWeight.semibold as any,
    textAlign: 'center',
  },

  // Boş abonelik
  emptySubBox: {
    backgroundColor: colors.white, borderRadius: radius.xl, padding: spacing[4],
    alignItems: 'center', gap: spacing[2],
    borderWidth: 1, borderColor: colors.border + '33',
  },
  emptySubIcon: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: colors.primary + '15',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing[1],
  },
  emptySubTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  emptySubText: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
});
