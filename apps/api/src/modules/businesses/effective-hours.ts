type Hours = { openTime: string; closeTime: string; isClosed: boolean };

export function resolveEffectiveHours(
  business: Hours | null,
  personal: Hours | null,
): { openTime: string; closeTime: string } | null {
  if (!business || business.isClosed || personal?.isClosed) return null;
  const openTime = personal ? (personal.openTime > business.openTime ? personal.openTime : business.openTime) : business.openTime;
  const closeTime = personal ? (personal.closeTime < business.closeTime ? personal.closeTime : business.closeTime) : business.closeTime;
  return openTime < closeTime ? { openTime, closeTime } : null;
}
