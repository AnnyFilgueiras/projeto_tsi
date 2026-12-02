import type {
  ReminderNotification,
  ReminderNotifier,
} from '../../src/features/reminders/domain/sync-reminders';

/**
 * In-memory stand-in for the expo-notifications adapter: keeps what Android would have pending,
 * so a test can read the notifications the app left scheduled (ADR-009).
 */
export interface FakeNotifier extends ReminderNotifier {
  requestPermission(): Promise<boolean>;
  onOpened(listener: (url: string) => void): () => void;
  /** Notifications still waiting to fire, in scheduling order. */
  pending(): readonly ReminderNotification[];
  /** Simulates the user tapping a notification whose data carries `url`. */
  tap(url: string): void;
}

export function createFakeNotifier(options: { grant?: boolean } = {}): FakeNotifier {
  let granted = false;
  let scheduled: ReminderNotification[] = [];
  const listeners = new Set<(url: string) => void>();
  return {
    hasPermission: async () => granted,
    requestPermission: async () => {
      granted = options.grant ?? true;
      return granted;
    },
    cancelAll: async () => {
      scheduled = [];
    },
    schedule: async (notification) => {
      scheduled.push(notification);
    },
    onOpened: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    pending: () => scheduled,
    tap: (url) => listeners.forEach((listener) => listener(url)),
  };
}
