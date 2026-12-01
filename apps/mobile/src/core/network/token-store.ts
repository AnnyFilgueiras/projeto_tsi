import type { components } from './openapi.generated';

export type TokenPair = components['schemas']['TokenPair'];

/** Persists the session tokens (ADR-007). The concrete adapter keeps them in expo-secure-store (A5). */
export interface TokenStore {
  /** `null` when there is no session, including while it is marked lost. */
  read(): Promise<TokenPair | null>;
  /** Stores a new pair and drops the lost mark: only a freshly created account calls it after a loss. */
  write(pair: TokenPair): Promise<void>;
  clear(): Promise<void>;
  /**
   * Drops the pair and remembers that the server ended this account (#168). The mark survives an
   * app restart, so the "session ended" notice and the restart resume until onboarding runs again.
   */
  markLost(): Promise<void>;
  isLost(): Promise<boolean>;
}
