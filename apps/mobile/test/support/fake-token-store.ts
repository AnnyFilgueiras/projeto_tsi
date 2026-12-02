import type { TokenPair, TokenStore } from '../../src/core/network/token-store';

export function createFakeTokenStore(initial: TokenPair | null = null, { lost = false } = {}) {
  let current = initial;
  let isLost = lost;
  const store: TokenStore & { readonly current: TokenPair | null; readonly lost: boolean } = {
    get current() {
      return current;
    },
    get lost() {
      return isLost;
    },
    read: async () => (isLost ? null : current),
    write: async (pair) => {
      current = pair;
      isLost = false;
    },
    clear: async () => {
      current = null;
      isLost = false;
    },
    markLost: async () => {
      current = null;
      isLost = true;
    },
    isLost: async () => isLost,
  };
  return store;
}

export function tokenPair(suffix: string, expiresAt = '2099-01-01T00:00:00.000Z'): TokenPair {
  return {
    accessToken: `access-${suffix}`,
    expiresAt,
    refreshToken: `refresh-${suffix}`,
    refreshExpiresAt: '2099-12-01T00:00:00.000Z',
  };
}
