import type { LocalDatabase } from '../../../core/local-db/local-database';
import type { components } from '../../../core/network/openapi.generated';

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
