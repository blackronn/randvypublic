import { describe, expect, it } from 'vitest';
import { resolveSessionBoundPushTokens } from './push-token-policy.js';

describe('push token session policy', () => {
  it('does not deliver notifications to a logged-out session', () => {
    const result = resolveSessionBoundPushTokens(
      [
        { id: 'current', token: 'token-current', sessionId: 'session-current' },
        { id: 'logged-out', token: 'token-old', sessionId: 'session-logged-out' },
      ],
      new Set(['session-current']),
    );

    expect(result.deliverable.map((item) => item.id)).toEqual(['current']);
    expect(result.staleIds).toEqual(['logged-out']);
  });

  it('keeps legacy unbound tokens until the client registers them again', () => {
    const result = resolveSessionBoundPushTokens(
      [{ id: 'legacy', token: 'token-legacy', sessionId: null }],
      new Set(),
    );
    expect(result.deliverable.map((item) => item.id)).toEqual(['legacy']);
    expect(result.staleIds).toEqual([]);
  });
});
