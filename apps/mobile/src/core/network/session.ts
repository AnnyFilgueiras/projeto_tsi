import type { HttpClient } from './http-client';
import { SessionExpiredError, SessionLostError } from './http-errors';
import type { TokenStore } from './token-store';

export interface SessionGate {
  /**
   * For every remote call outside onboarding: resolves when a session exists. Never creates an
   * account (A06, RN08/RN09: a new account only starts with onboarding's consent). Throws
   * `SessionLostError` (and starts the restart) when the account is gone, `SessionExpiredError`
   * on a first launch that has not been through onboarding yet.
   */
  requireSession(): Promise<void>;
  /**
   * Onboarding's "Começar" only: creates the anonymous account (RNF02, ADR-007); no-op when a
   * session exists. After a lost session it finishes the restart first (#168).
   */
  createAccount(): Promise<void>;
}

export interface SessionGateDeps {
  readonly http: HttpClient;
  readonly tokens: TokenStore;
  /** Whether the local copy still holds an account (a profile row). */
  readonly hasAccountCopy: () => Promise<boolean>;
  /** The restart flow (clears the local copy and memory); idempotent. */
  readonly recover: () => Promise<void>;
  /** Starts the restart without waiting for it. */
  readonly onSessionLost: () => void;
}

export function createSessionGate(deps: SessionGateDeps): SessionGate {
  const { http, tokens } = deps;
  let pending: Promise<void> | null = null;

  // Devices hit by the bug before #168 have neither tokens nor the mark, but still hold the old
  // account's copy; treating them as first use would leave them stuck with SessionExpiredError.
  const isLost = async () => (await tokens.isLost()) || (await deps.hasAccountCopy());

  return {
    async requireSession() {
      if (await tokens.read()) {
        return;
      }
      if (await isLost()) {
        deps.onSessionLost();
        throw new SessionLostError();
      }
      throw new SessionExpiredError();
    },

    createAccount() {
      // Two taps (or a retry) at once must not create two anonymous accounts.
      pending ??= (async () => {
        if (await tokens.read()) {
          return;
        }
        if (await isLost()) {
          await deps.recover();
        }
        const { data } = await http.call('createAnonymousAccount', {});
        if (!data) {
          throw new Error('Anonymous account creation returned no tokens.');
        }
        await tokens.write(data.tokens);
      })().finally(() => {
        pending = null;
      });
      return pending;
    },
  };
}
