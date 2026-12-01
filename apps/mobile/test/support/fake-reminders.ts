import type { ReminderDependencies } from '../../src/app/composition';

export interface FakeReminders extends ReminderDependencies {
  /** How many times the app asked to reschedule. */
  syncCount(): number;
  /** Simulates the user tapping a reminder whose data carries `url`. */
  tap(url: string): void;
}

export function createFakeReminders(): FakeReminders {
  let syncs = 0;
  const listeners = new Set<(url: string) => void>();
  return {
    sync: async () => {
      syncs += 1;
      return { status: 'disabled' };
    },
    requestPermission: async () => false,
    hasPermission: async () => false,
    readSettings: async () => ({ active: false, frequency: ['on_day'], time: '09:00' }),
    readSummary: async () => 'Desligados',
    save: async () => ({ status: 'saved' }),
    openSettings: () => undefined,
    onNotificationOpened: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    syncCount: () => syncs,
    tap: (url) => listeners.forEach((listener) => listener(url)),
  };
}
