import { getSecureItem, setSecureItem } from '@/utils/secure-storage';

const ONBOARDING_SEEN_KEY = 'onboarding_seen';

export async function hasSeenOnboarding(): Promise<boolean> {
  const value = await getSecureItem(ONBOARDING_SEEN_KEY);
  return value === 'true';
}

export async function markOnboardingSeen(): Promise<void> {
  await setSecureItem(ONBOARDING_SEEN_KEY, 'true');
}
