// A6: pure TypeScript only (zero imports from React, Expo, or core/*).
import type { ReminderMoment } from './reminder-scheduler';

export interface ReminderSummaryInput {
  readonly active: boolean;
  readonly frequency: readonly ReminderMoment[];
  readonly time: string;
}

// Nearest first, so the summary reads the same whatever order the moments were ticked.
const MOMENT_ORDER: readonly ReminderMoment[] = ['on_day', 'day_before', 'two_days_before'];

const FIRST: Readonly<Record<ReminderMoment, string>> = {
  on_day: 'No dia',
  day_before: 'Na véspera',
  two_days_before: '2 dias antes',
};

// Lower case after "e": "No dia e na véspera".
const SECOND: Readonly<Record<ReminderMoment, string>> = {
  on_day: 'no dia',
  day_before: 'na véspera',
  two_days_before: '2 dias antes',
};

/** One-line state of the "Lembretes" row on the Profile (ux-onda1b §2.1). */
export function formatReminderSummary({ active, frequency, time }: ReminderSummaryInput): string {
  if (!active) return 'Desligados';
  const moments = MOMENT_ORDER.filter((moment) => frequency.includes(moment));
  const [first, second] = moments;
  if (!first) return 'Desligados';
  if (moments.length >= 3) return `${moments.length} avisos, ${time}`;
  if (second) return `${FIRST[first]} e ${SECOND[second]}, ${time}`;
  return `${FIRST[first]}, ${time}`;
}
