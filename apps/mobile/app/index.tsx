import { Redirect } from 'expo-router';
import { useAuthStore } from '@/stores/auth.store';

const BUSINESS_ROLES = new Set(['BUSINESS_OWNER', 'STAFF']);

export default function Index() {
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const role = useAuthStore((s) => s.user?.role);

  if (!isHydrated) return null;

  if (role && BUSINESS_ROLES.has(role)) {
    return <Redirect href="/business-panel" />;
  }

  return <Redirect href="/(tabs)" />;
}
