export const AUTH_INVALIDATED_EVENT = 'appointly:auth-invalidated';

interface ValidatePersistedSessionOptions<T> {
  fetchMe: () => Promise<T>;
  isValid?: (user: T) => boolean;
  shouldLogoutOnError?: (error: unknown) => boolean;
  setUser: (user: T) => void;
  logout: () => void;
  onSettled?: () => void;
}

export async function validatePersistedSession<T>({
  fetchMe,
  isValid = () => true,
  shouldLogoutOnError = () => true,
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
  } catch (error) {
    // Gecici ag/RSC hatasi oturumu silmemeli. Yalnizca cagiran tarafin
    // kesin kimlik dogrulama hatasi saydigi cevaplarda logout yap.
    if (shouldLogoutOnError(error)) logout();
  } finally {
    onSettled?.();
  }
}

export function notifyAuthInvalidated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_INVALIDATED_EVENT));
  }
}
