import * as SecureStore from 'expo-secure-store';
import type { TokenPair, TokenStore } from './token-store';

const TOKENS_KEY = 'panelada.session.tokens.v1';
const LOST_KEY = 'panelada.session.lost.v1';

/** Session tokens in expo-secure-store, kept off backups and other devices (ADR-007, A5). */
export function createSecureStoreTokenStore(): TokenStore {
  const options: SecureStore.SecureStoreOptions = {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  };
  const isLost = async () => (await SecureStore.getItemAsync(LOST_KEY, options)) !== null;

  return {
    async read() {
      if (await isLost()) {
        return null;
      }
      const raw = await SecureStore.getItemAsync(TOKENS_KEY, options);
      if (!raw) {
        return null;
      }
      try {
        return JSON.parse(raw) as TokenPair;
      } catch {
        // A corrupt entry is equivalent to no session; the app signs in again anonymously.
        return null;
      }
    },
    async write(pair) {
      await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(pair), options);
      await SecureStore.deleteItemAsync(LOST_KEY, options);
    },
    async clear() {
      await SecureStore.deleteItemAsync(TOKENS_KEY, options);
      await SecureStore.deleteItemAsync(LOST_KEY, options);
    },
    async markLost() {
      // Mark first: if the app dies in between, read() already reports no session.
      await SecureStore.setItemAsync(LOST_KEY, '1', options);
      await SecureStore.deleteItemAsync(TOKENS_KEY, options);
    },
    isLost,
  };
}
