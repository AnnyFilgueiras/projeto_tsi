// A6: pure TypeScript only (zero imports from React, Expo, or core/*).
import type { ReminderOffsetDays, ScheduledReminder } from './reminder-scheduler';

export interface ReminderNotificationText {
  readonly title: string;
  readonly body: string;
}

const DAY_LABELS: Readonly<Record<ReminderOffsetDays, string>> = {
  0: 'Hoje',
  1: 'Amanhã',
  2: 'Em 2 dias',
};

/**
 * Title and body of one preparation notification (ux-onda1b §3). The input only carries dish
 * names and relative days, so a restriction or allergen can never reach the text (A05).
 */
export function formatReminderNotification(reminder: ScheduledReminder): ReminderNotificationText {
  const count = reminder.entries.length;
  const title = count === 1 ? 'Prato do Plano' : `${count} pratos do Plano`;

  const namesByDay = new Map<ReminderOffsetDays, string[]>();
  for (const entry of reminder.entries) {
    const names = namesByDay.get(entry.offsetDays) ?? [];
    names.push(entry.dishName);
    namesByDay.set(entry.offsetDays, names);
  }

  // Catalog names already use "e" ("Legumes e Tofu"), so same-day dishes join with commas and
  // different days with "·", nearest first.
  const body = [...namesByDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([offsetDays, names]) => `${DAY_LABELS[offsetDays]}: ${names.join(', ')}`)
    .join(' · ');

  return { title, body };
}
