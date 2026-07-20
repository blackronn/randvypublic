import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePersistedSession } from './auth-session';

test('refreshes the cached user from the server', async () => {
  const serverUser = { id: 'current-user' };
  let cachedUser: unknown = null;
  let logoutCalls = 0;

  await validatePersistedSession({
    fetchMe: async () => serverUser,
    setUser: (user) => {
      cachedUser = user;
    },
    logout: () => {
      logoutCalls += 1;
    },
  });

  assert.equal(cachedUser, serverUser);
  assert.equal(logoutCalls, 0);
});

test('clears the persisted session when server validation fails', async () => {
  let logoutCalls = 0;

  await validatePersistedSession({
    fetchMe: async () => {
      throw new Error('user no longer exists');
    },
    setUser: () => {
      throw new Error('setUser must not run');
    },
    logout: () => {
      logoutCalls += 1;
    },
  });

  assert.equal(logoutCalls, 1);
});

test('clears a persisted session when the server user is inactive', async () => {
  let logoutCalls = 0;
  let setUserCalls = 0;

  await validatePersistedSession({
    fetchMe: async () => ({ id: 'disabled-user', isActive: false }),
    isValid: (user) => user.isActive,
    setUser: () => {
      setUserCalls += 1;
    },
    logout: () => {
      logoutCalls += 1;
    },
  });

  assert.equal(logoutCalls, 1);
  assert.equal(setUserCalls, 0);
});

test('marks validation complete after the server check settles', async () => {
  let settled = false;

  await validatePersistedSession({
    fetchMe: async () => {
      throw new Error('expired');
    },
    setUser: () => undefined,
    logout: () => undefined,
    onSettled: () => {
      settled = true;
    },
  });

  assert.equal(settled, true);
});

test('keeps the persisted session on a transient network error', async () => {
  let logoutCalls = 0;

  await validatePersistedSession({
    fetchMe: async () => {
      throw new TypeError('Load failed');
    },
    shouldLogoutOnError: () => false,
    setUser: () => undefined,
    logout: () => {
      logoutCalls += 1;
    },
  });

  assert.equal(logoutCalls, 0);
});
