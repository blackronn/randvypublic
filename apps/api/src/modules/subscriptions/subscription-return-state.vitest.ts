import { afterEach, describe, expect, it } from 'vitest';
import { createSubscriptionReturnState, verifySubscriptionReturnState } from './subscription-return-state.js';

describe('subscription return state', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  it('accepts allowlisted web, localhost and app-scheme targets', () => {
    process.env.JWT_SECRET = 'subscription-return-secret';

    for (const returnTarget of [
      'https://randvy.com/business-panel/subscription',
      'http://localhost:3001/business-panel/subscription',
      'randvy://subscription/success',
      'appointly://subscription/success',
      'exp://127.0.0.1:8081/--/subscription/success',
      'exp+appointly://subscription/success',
    ]) {
      const token = createSubscriptionReturnState({ attemptId: 'attempt-1', returnTarget });
      expect(verifySubscriptionReturnState(token)).toEqual({
        attemptId: 'attempt-1',
        returnTarget,
      });
    }
  });

  it('rejects non-allowlisted or scriptable return targets', () => {
    process.env.JWT_SECRET = 'subscription-return-secret';

    expect(() =>
      createSubscriptionReturnState({
        attemptId: 'attempt-1',
        returnTarget: 'javascript:alert(1)',
      }),
    ).toThrow(/return target/i);

    expect(() =>
      createSubscriptionReturnState({
        attemptId: 'attempt-1',
        returnTarget: 'https://evil.example.com/steal',
      }),
    ).toThrow(/return target/i);
  });

  it('rejects tampered tokens', () => {
    process.env.JWT_SECRET = 'subscription-return-secret';

    const token = createSubscriptionReturnState({
      attemptId: 'attempt-1',
      returnTarget: 'https://randvy.com/business-panel/subscription',
    });
    const parts = token.split('.');
    parts[1] = Buffer.from(JSON.stringify({
      attemptId: 'attempt-2',
      returnTarget: 'https://randvy.com/business-panel/subscription',
    })).toString('base64url');

    expect(() => verifySubscriptionReturnState(parts.join('.'))).toThrow();
  });

  it('rejects development-only return targets in production', () => {
    process.env.JWT_SECRET = 'subscription-return-secret';
    process.env.NODE_ENV = 'production';

    expect(() => createSubscriptionReturnState({
      attemptId: 'attempt-1',
      returnTarget: 'exp://127.0.0.1:8081/--/subscription/success',
    })).toThrow(/return target/i);
    expect(() => createSubscriptionReturnState({
      attemptId: 'attempt-1',
      returnTarget: 'http://localhost:3001/business-panel/subscription',
    })).toThrow(/return target/i);
  });
});
