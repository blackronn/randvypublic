export type SessionBoundPushToken = {
  id: string;
  token: string;
  sessionId: string | null;
};

export function resolveSessionBoundPushTokens(
  tokens: SessionBoundPushToken[],
  activeSessionIds: Set<string>,
): { deliverable: SessionBoundPushToken[]; staleIds: string[] } {
  const staleIds = tokens
    .filter((item) => item.sessionId && !activeSessionIds.has(item.sessionId))
    .map((item) => item.id);
  const deliverable = tokens.filter(
    (item) => !item.sessionId || activeSessionIds.has(item.sessionId),
  );
  return { deliverable, staleIds };
}
