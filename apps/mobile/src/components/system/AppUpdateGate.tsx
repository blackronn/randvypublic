import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { LoadingSpinner } from '@/components/ui';
import { ForceUpdateScreen } from './ForceUpdateScreen';
import { RecommendedUpdateModal } from './RecommendedUpdateModal';
import { fetchAppUpdatePolicy, type AppUpdatePolicy } from '@/services/app-update.service';
import { useAppUpdateStore } from '@/stores/app-update.store';

const FOREGROUND_RECHECK_MS = 15 * 60 * 1000;

export function AppUpdateGate({ children }: { children: ReactNode }) {
  const blocking = useAppUpdateStore((state) => state.blocking);
  const setBlocking = useAppUpdateStore((state) => state.setBlocking);
  const clearBlocking = useAppUpdateStore((state) => state.clearBlocking);
  const [checking, setChecking] = useState(true);
  const [recommendedPolicy, setRecommendedPolicy] = useState<AppUpdatePolicy | null>(null);
  const [recommendedVisible, setRecommendedVisible] = useState(false);
  const lastCheckedAt = useRef(0);

  const check = useCallback(async () => {
    const policy = await fetchAppUpdatePolicy();
    lastCheckedAt.current = Date.now();

    if (!policy) {
      setChecking(false);
      return;
    }
    if (policy.maintenanceMode) {
      setBlocking({
        kind: 'maintenance',
        title: 'Kısa süreli bakımdayız',
        message: 'Randvy üzerinde kısa bir bakım yapıyoruz. Lütfen biraz sonra tekrar dene.',
        storeUrl: null,
      });
      setChecking(false);
      return;
    }
    if (policy.updateRequired) {
      setBlocking({
        kind: 'update',
        title: policy.title,
        message: policy.message,
        storeUrl: policy.storeUrl,
        minimumVersion: policy.minimumVersion,
      });
      setChecking(false);
      return;
    }

    clearBlocking();
    setRecommendedPolicy(policy.updateRecommended ? policy : null);
    setRecommendedVisible(policy.updateRecommended);
    setChecking(false);
  }, [clearBlocking, setBlocking]);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    const onAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active' && Date.now() - lastCheckedAt.current >= FOREGROUND_RECHECK_MS) {
        void check();
      }
    };
    const subscription = AppState.addEventListener('change', onAppStateChange);
    return () => subscription.remove();
  }, [check]);

  if (checking && !blocking) {
    return <LoadingSpinner fullScreen message="Sürüm kontrol ediliyor…" />;
  }

  if (blocking) {
    return <ForceUpdateScreen blocking={blocking} onRetry={check} />;
  }

  return (
    <>
      {children}
      <RecommendedUpdateModal
        policy={recommendedPolicy}
        visible={recommendedVisible}
        onClose={() => setRecommendedVisible(false)}
      />
    </>
  );
}
