// A6: pure TypeScript only (zero imports from React, Expo, or core/*).
// ADR-009 / A07: the 2-per-day cap is enforced solely on the client, so this
// scheduler must stay deterministic and testable without native modules or Intl.

export const REMINDER_WINDOW_DAYS = 14;
export const MAX_REMINDERS_PER_DAY = 2;

export type ReminderType = 'purchase' | 'preparation';
export type ScheduledReminderType = 'preparation';
export type ReminderMoment = 'on_day' | 'day_before' | 'two_days_before';
export type ReminderOffsetDays = 0 | 1 | 2;
export type RoutineItemStatus = 'planned' | 'completed';

export interface ReminderRoutineItem {
  readonly itemId: string;
  readonly dishName: string;
  readonly prepDate: string;
  readonly status: RoutineItemStatus;
}

export interface ReminderConfig {
  readonly active: boolean;
  readonly types: readonly ReminderType[];
  readonly frequency: readonly ReminderMoment[];
  readonly time: string;
}

export interface ScheduleRemindersInput {
  readonly items: readonly ReminderRoutineItem[];
  readonly config: ReminderConfig;
  readonly now: Date;
  /**
   * Local UTC offset in minutes using ISO 8601 sign convention:
   * localTime = utcTime + utcOffsetMinutes (e.g. UTC-3 = -180, UTC+5:30 = +330).
   */
  readonly utcOffsetMinutes: number;
}

export interface ScheduledReminderEntry {
  readonly itemId: string;
  readonly dishName: string;
  readonly prepDate: string;
  readonly offsetDays: ReminderOffsetDays;
}

export interface ScheduledReminder {
  readonly fireAt: Date;
  readonly type: ScheduledReminderType;
  readonly entries: readonly ScheduledReminderEntry[];
}

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

interface LocalTime {
  readonly hours: number;
  readonly minutes: number;
}

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled reminder moment: ${JSON.stringify(value)}`);
}

function momentToOffsetDays(moment: ReminderMoment): ReminderOffsetDays {
  switch (moment) {
    case 'on_day':
      return 0;
    case 'day_before':
      return 1;
    case 'two_days_before':
      return 2;
    default:
      return assertNever(moment);
  }
}

function uniqueOffsets(frequency: readonly ReminderMoment[]): ReminderOffsetDays[] {
  const seen = new Set<ReminderOffsetDays>();
  for (const moment of frequency) {
    seen.add(momentToOffsetDays(moment));
  }
  return [...seen].sort((a, b) => a - b);
}

function parseTime(value: string): LocalTime | null {
  const match = TIME_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  return {
    hours: Number(match[1]),
    minutes: Number(match[2]),
  };
}

function parseCalendarDate(value: string): CalendarDate | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Round-trip via UTC calendar to reject impossible dates such as 2026-02-30.
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toDayNumber(date: CalendarDate): number {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / MS_PER_DAY);
}

function localDayNumberOfInstant(instantMs: number, utcOffsetMinutes: number): number {
  const shifted = new Date(instantMs + utcOffsetMinutes * MS_PER_MINUTE);
  return Math.floor(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) / MS_PER_DAY,
  );
}

function toFireAtMs(dayNumber: number, time: LocalTime, utcOffsetMinutes: number): number {
  const minutesOfDay = time.hours * 60 + time.minutes;
  return dayNumber * MS_PER_DAY + (minutesOfDay - utcOffsetMinutes) * MS_PER_MINUTE;
}

function compareEntries(a: ScheduledReminderEntry, b: ScheduledReminderEntry): number {
  if (a.offsetDays !== b.offsetDays) {
    return a.offsetDays - b.offsetDays;
  }
  // Lexicographic ASCII comparison avoids Intl/localeCompare variance on Hermes.
  if (a.itemId < b.itemId) {
    return -1;
  }
  if (a.itemId > b.itemId) {
    return 1;
  }
  return 0;
}

/**
 * Computes the local preparation reminders to schedule within the 14-day horizon
 * (US08, RN13, RNF07, RNF09, A07, ADR-009). Inputs are never mutated.
 */
export function scheduleReminders(input: ScheduleRemindersInput): ScheduledReminder[] {
  const { items, config, now, utcOffsetMinutes } = input;

  if (!config.active || !config.types.includes('preparation') || config.frequency.length === 0) {
    return [];
  }

  const nowMs = now.getTime();
  const parsedTime = parseTime(config.time);
  if (!parsedTime || Number.isNaN(nowMs) || !Number.isFinite(utcOffsetMinutes)) {
    return [];
  }

  const offsets = uniqueOffsets(config.frequency);
  const todayDayNumber = localDayNumberOfInstant(nowMs, utcOffsetMinutes);
  const horizonEndDayNumber = todayDayNumber + REMINDER_WINDOW_DAYS;

  // RNF07 / ADR-009: group all preparation entries by local day so at most one
  // preparation notification fires per local day (leaving room for at most one
  // purchase notification in the future, structurally enforcing <= 2/day).
  const groupedByDay = new Map<
    number,
    { fireAtMs: number; entriesByItemId: Map<string, ScheduledReminderEntry> }
  >();

  for (const item of items) {
    if (item.status !== 'planned') {
      continue;
    }
    const parsedPrep = parseCalendarDate(item.prepDate);
    if (!parsedPrep) {
      continue;
    }
    const prepDayNumber = toDayNumber(parsedPrep);

    for (const offsetDays of offsets) {
      const fireDayNumber = prepDayNumber - offsetDays;
      if (fireDayNumber > horizonEndDayNumber) {
        continue;
      }

      const fireAtMs = toFireAtMs(fireDayNumber, parsedTime, utcOffsetMinutes);
      // ADR-009: past (or exact-now) triggers are discarded rather than firing late.
      if (fireAtMs <= nowMs) {
        continue;
      }

      let group = groupedByDay.get(fireDayNumber);
      if (!group) {
        group = { fireAtMs, entriesByItemId: new Map() };
        groupedByDay.set(fireDayNumber, group);
      }

      if (!group.entriesByItemId.has(item.itemId)) {
        group.entriesByItemId.set(item.itemId, {
          itemId: item.itemId,
          dishName: item.dishName,
          prepDate: item.prepDate,
          offsetDays,
        });
      }
    }
  }

  return [...groupedByDay.entries()]
    .sort(([dayA], [dayB]) => dayA - dayB)
    .map(([, group]) => ({
      fireAt: new Date(group.fireAtMs),
      type: 'preparation',
      entries: [...group.entriesByItemId.values()].sort(compareEntries),
    }));
}
