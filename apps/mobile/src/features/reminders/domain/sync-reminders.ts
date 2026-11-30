import { formatReminderNotification } from './reminder-notification-text';
import {
  scheduleReminders,
  type ReminderConfig,
  type ReminderRoutineItem,
} from './reminder-scheduler';

export interface ReminderNotification {
  readonly fireAt: Date;
  readonly title: string;
  readonly body: string;
}

/** Local notification port; the expo-notifications adapter is its only implementation (A5). */
export interface ReminderNotifier {
  hasPermission(): Promise<boolean>;
  /** Cancels every notification this app has pending. */
  cancelAll(): Promise<void>;
  schedule(notification: ReminderNotification): Promise<void>;
}

/** Owned by `profile` (`profile_local.reminders`); wired by the composition root (A1, A8). */
export interface ReminderConfigSource {
  read(): Promise<ReminderConfig>;
}

/** Owned by `routine`; wired by the composition root (A1, A8). */
export interface PlannedItemsSource {
  list(): Promise<readonly ReminderRoutineItem[]>;
}

export interface SyncRemindersDeps {
  readonly config: ReminderConfigSource;
  readonly items: PlannedItemsSource;
  readonly notifier: ReminderNotifier;
  readonly now: () => Date;
  /** ISO sign convention, as `ScheduleRemindersInput.utcOffsetMinutes`. */
  readonly utcOffsetMinutes: (now: Date) => number;
  readonly onFailure: (error: unknown) => void;
}

export type SyncRemindersResult =
  | { readonly status: 'scheduled'; readonly count: number }
  | { readonly status: 'disabled' }
  | { readonly status: 'permission-missing' }
  | { readonly status: 'failed' };

export type SyncReminders = () => Promise<SyncRemindersResult>;

/**
 * Replaces the pending notifications with the ones the Plan and the reminder settings call for
 * (US08, ADR-009). Never throws: a failure is reported and the app keeps working (A13).
 */
export function createSyncReminders(deps: SyncRemindersDeps): SyncReminders {
  const runOnce = async (): Promise<SyncRemindersResult> => {
    try {
      // Cancelling first means a removed dish or a turned-off setting never leaves a stale
      // notification behind, whatever happens next.
      await deps.notifier.cancelAll();

      const config = await deps.config.read();
      if (!config.active) return { status: 'disabled' };
      if (!(await deps.notifier.hasPermission())) return { status: 'permission-missing' };

      const items = await deps.items.list();
      const now = deps.now();
      const reminders = scheduleReminders({
        items,
        config,
        now,
        utcOffsetMinutes: deps.utcOffsetMinutes(now),
      });
      for (const reminder of reminders) {
        await deps.notifier.schedule({
          fireAt: reminder.fireAt,
          ...formatReminderNotification(reminder),
        });
      }
      return { status: 'scheduled', count: reminders.length };
    } catch (error) {
      deps.onFailure(error);
      return { status: 'failed' };
    }
  };

  // Two interleaved runs could cancel each other's freshly scheduled notifications, so runs never
  // overlap. Calls made during a run share one follow-up run, which reads the latest state.
  let current: Promise<SyncRemindersResult> | null = null;
  let next: Promise<SyncRemindersResult> | null = null;

  const start = (): Promise<SyncRemindersResult> => {
    const run: Promise<SyncRemindersResult> = runOnce().finally(() => {
      if (current === run) current = null;
    });
    current = run;
    return run;
  };

  return () => {
    if (!current) return start();
    if (!next) {
      next = current.then(() => {
        next = null;
        return start();
      });
    }
    return next;
  };
}
