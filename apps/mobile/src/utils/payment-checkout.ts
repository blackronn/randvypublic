export function supportsRecurring(capabilities: { recurring: boolean } | null | undefined) {
  return Boolean(capabilities?.recurring);
}

export function resolveAttemptId(input: {
  callbackUrl?: string;
  checkoutAttemptId: string;
}) {
  const attemptIdFromUrl = input.callbackUrl
    ? new URL(input.callbackUrl).searchParams.get('attempt_id')?.trim()
    : null;

  const resolved = attemptIdFromUrl || input.checkoutAttemptId.trim();
  if (!resolved) {
    throw new Error('attempt id gerekli');
  }
  return resolved;
}
