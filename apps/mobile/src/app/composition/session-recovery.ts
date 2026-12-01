/**
 * "Your session ended" notice for the UI (#168). Same `useSyncExternalStore` contract as
 * KitchenNews: the tabs leave for onboarding when it rises, onboarding shows the line.
 */
export interface SessionNotice {
  ended(): boolean;
  /** Onboarding finished with the new account: lower the notice. */
  acknowledge(): void;
  /** Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export interface SessionRecovery extends SessionNotice {
  /**
   * Starts over after the server ended the anonymous account. Single-flight, a no-op while the
   * notice is up, and retried from scratch by the next caller when a step fails.
   */
  restart(): Promise<void>;
}

export interface SessionRecoveryDeps {
  /** Keeps the lost mark even when the restart came from the legacy state (no mark yet). */
  readonly markLost: () => Promise<void>;
  readonly clearAccountCopy: () => Promise<void>;
  /** With no profile row the settings read as inactive, so this cancels every reminder. */
  readonly syncReminders: () => Promise<unknown>;
  /** In-memory state of the old account: the suggestion round, the Kitchen "news" dot. */
  readonly resetMemory: () => void;
}

export function createSessionRecovery(deps: SessionRecoveryDeps): SessionRecovery {
  let ended = false;
  let running: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: boolean) => {
    if (ended === next) return;
    ended = next;
    for (const listener of listeners) listener();
  };

  return {
    restart() {
      if (ended) return Promise.resolve();
      running ??= (async () => {
        await deps.markLost();
        await deps.clearAccountCopy();
        // Reminders read the (now empty) copy, so they go after it.
        await deps.syncReminders();
        deps.resetMemory();
        set(true);
      })().finally(() => {
        running = null;
      });
      return running;
    },
    ended: () => ended,
    acknowledge: () => set(false),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
