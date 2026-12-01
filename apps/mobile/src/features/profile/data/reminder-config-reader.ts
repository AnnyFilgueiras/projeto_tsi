import type { LocalDatabase, SqlExecutor } from '../../../core/local-db/local-database';
import type { components } from '../../../core/network/openapi.generated';
import type { ClientOperation } from '../../../core/sync/operation-enqueuer';

type RemindersPayload = components['schemas']['RemindersPayload'];

export interface ReminderSettings {
  readonly active: boolean;
  readonly types: readonly RemindersPayload['types'][number][];
  readonly frequency: readonly RemindersPayload['frequency'][number][];
  readonly time: string;
}

/** Contract defaults (ADR-009), turned off until the user switches reminders on. */
export const DEFAULT_REMINDER_CONFIG: ReminderSettings = Object.freeze({
  active: false,
  types: Object.freeze(['preparation'] as const),
  frequency: Object.freeze(['on_day'] as const),
  time: '09:00',
});

const TYPES: readonly string[] = ['purchase', 'preparation'];
const MOMENTS: readonly string[] = ['on_day', 'day_before', 'two_days_before'];

/**
 * Reminder settings from the local copy (`profile_local.reminders`, owned by `profile`). The
 * reminders feature receives this through the composition root, never by reading the table (A1).
 */
export function createReminderConfigReader(db: LocalDatabase): {
  read(): Promise<ReminderSettings>;
} {
  return {
    async read() {
      const [row] = await db.query<{ reminders: string | null }>(
        'SELECT reminders FROM profile_local WHERE id = 1',
      );
      if (!row?.reminders) return DEFAULT_REMINDER_CONFIG;
      try {
        const parsed: unknown = JSON.parse(row.reminders);
        return isReminderSettings(parsed) ? parsed : DEFAULT_REMINDER_CONFIG;
      } catch {
        // A corrupt value turns reminders off rather than scheduling from a guess.
        return DEFAULT_REMINDER_CONFIG;
      }
    },
  };
}

type Projector = (tx: SqlExecutor, operation: ClientOperation) => Promise<void>;

/**
 * Local effect of a confirmed `reminders.set` on `profile_local.reminders` (P04). The enqueuer
 * runs it inside its transaction only after the server confirms (ADR-008 Stage 1), so an offline
 * or rejected save never changes what the scheduler reads.
 *
 * Shaped like core/sync's LocalOperationProjectors without importing it (A4); the composition
 * root registers it by operation type (A8).
 */
export const remindersProjectors: { readonly 'reminders.set': Projector } = {
  'reminders.set': async (tx, operation) => {
    if (operation.type !== 'reminders.set') return;
    // Upsert: before the first download set or onboarding write, the single row may not exist.
    await tx.execute(
      `INSERT INTO profile_local (id, reminders) VALUES (1, ?)
       ON CONFLICT (id) DO UPDATE SET reminders = excluded.reminders`,
      [JSON.stringify(operation.payload)],
    );
  },
};

function isReminderSettings(value: unknown): value is ReminderSettings {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.active === 'boolean' &&
    isListOf(candidate.types, TYPES) &&
    isListOf(candidate.frequency, MOMENTS) &&
    typeof candidate.time === 'string'
  );
}

function isListOf(value: unknown, allowed: readonly string[]): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && allowed.includes(item))
  );
}
