export const AUTH_INVALIDATED_EVENT = 'appointly:auth-invalidated';

interface ValidatePersistedSessionOptions<T> {
  fetchMe: () => Promise<T>;
  isValid?: (user: T) => boolean;
  setUser: (user: T) => void;
  logout: () => void;
  onSettled?: () => void;
}

export async function validatePersistedSession<T>({
  fetchMe,
  isValid = () => true,
  setUser,
  logout,
  onSettled,
}: ValidatePersistedSessionOptions<T>): Promise<void> {
  try {
    const user = await fetchMe();
    if (!isValid(user)) {
      logout();
      return;
    }
    setUser(user);
  } catch {
    logout();
  } finally {
    onSettled?.();
  }
}

export function notifyAuthInvalidated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_INVALIDATED_EVENT));
  }
}
