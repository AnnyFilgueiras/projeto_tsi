import type { ClientOperation, OperationEnqueuer } from '../../../core/sync/operation-enqueuer';
import type { ReminderMoment } from './reminder-scheduler';

/** What the Reminders screen edits; `types` is not a choice yet (preparation only). */
export interface ReminderChoice {
  readonly active: boolean;
  readonly frequency: readonly ReminderMoment[];
  /** Local `HH:MM`, 24 h. */
  readonly time: string;
}

export interface SetRemindersInput {
  readonly settings: ReminderChoice;
  /** Hand back the `retry` of an `unavailable` result to resend the same operation. */
  readonly retry?: SetRemindersRetry;
}

/** Opaque to the UI: it only keeps it and passes it back on "Tentar novamente". */
export interface SetRemindersRetry {
  readonly operation: ClientOperation;
}

export type SetRemindersResult =
  | { readonly status: 'saved' }
  | { readonly status: 'unavailable'; readonly retry: SetRemindersRetry }
  | { readonly status: 'rejected' };

export interface SetRemindersDeps {
  readonly enqueuer: OperationEnqueuer;
}

export type SetReminders = (input: SetRemindersInput) => Promise<SetRemindersResult>;

/**
 * Saves the whole reminder configuration as one `reminders.set` through the OperationEnqueuer
 * (US08, A4). The local copy changes only when the server confirms (P04, ADR-008 Stage 1), so an
 * offline attempt leaves the saved settings, and the scheduled notifications, as they were.
 */
export function createSetReminders(deps: SetRemindersDeps): SetReminders {
  return async ({ settings, retry }) => {
    // A retry reuses the same opId (idempotency key) so the server never applies it twice.
    const result = await deps.enqueuer.enqueue(
      retry?.operation ?? {
        type: 'reminders.set',
        payload: {
          active: settings.active,
          // The purchase reminder is out of scope for Onda 1B (#127).
          types: ['preparation'],
          frequency: [...settings.frequency],
          time: settings.time,
        },
      },
    );
    if (result.status === 'unavailable') {
      return { status: 'unavailable', retry: { operation: result.operation } };
    }
    if (result.status === 'rejected') return { status: 'rejected' };
    // `queued` (Stage 2 outbox) is as good as saved for the user.
    return { status: 'saved' };
  };
}
