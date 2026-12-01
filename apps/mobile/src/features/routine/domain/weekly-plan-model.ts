import type { RoutineItemView, RoutinePlanView } from './routine-types';

const MAX_PLAN_DAYS = 14;
const START_DATE_OPTIONS = 7;

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const WEEKDAYS_LONG = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function formatIsoUtc(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Shifts a `YYYY-MM-DD` calendar date by `days` using UTC arithmetic (DST-safe). */
export function addCalendarDays(iso: string, days: number): string {
  const date = parseIsoUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatIsoUtc(date);
}

/** Inclusive list of `YYYY-MM-DD` dates from `start` to `end`, capped at `maxDays`. */
export function listDateRange(
  startIso: string,
  endIso: string,
  maxDays = MAX_PLAN_DAYS,
): readonly string[] {
  if (startIso > endIso) return [];
  const days: string[] = [];
  let cursor = startIso;
  while (cursor <= endIso && days.length < maxDays) {
    days.push(cursor);
    cursor = addCalendarDays(cursor, 1);
  }
  return days;
}

/**
 * Visible days in the weekly plan strip and date pickers (`ux-onda1b.md` §1.2):
 * starts at the later of `today` and `plan.startDate`, up to `plan.endDate` (at most 14 days).
 */
export function listPlanDays(plan: RoutinePlanView, todayIso: string): readonly string[] {
  const start = plan.startDate > todayIso ? plan.startDate : todayIso;
  return listDateRange(start, plan.endDate, MAX_PLAN_DAYS);
}

/** Start-date options for "Novo plano": today plus the next 6 days (`ux-onda1b.md` §1.4). */
export function listStartDateOptions(todayIso: string): readonly string[] {
  return listDateRange(todayIso, addCalendarDays(todayIso, START_DATE_OPTIONS - 1), 7);
}

/**
 * Past-day items still `planned` (`ux-onda1b.md` §1.2, RN12, RNF09).
 * Displayed in a neutral "Pendentes" entry without overdue styling or counters.
 */
export function listPendingItems(
  plan: RoutinePlanView,
  todayIso: string,
): readonly RoutineItemView[] {
  return plan.items.filter((item) => item.prepDate < todayIso && item.status === 'planned');
}

/**
 * Single predicate enforcing the temporary API rule of one occurrence per dish in a plan.
 * Keep all UI checks routed through here so #147 (`MVP-05J`) can relax it in one place.
 */
export function findDishInPlan(
  plan: RoutinePlanView | null,
  dishId: string,
): RoutineItemView | null {
  if (!plan) return null;
  return plan.items.find((item) => item.dishId === dishId) ?? null;
}

/** Day number without leading zero (`"1"`, `"30"`). */
export function dayNumber(iso: string): string {
  return String(parseIsoUtc(iso).getUTCDate());
}

/** Short strip/chip label: `"Hoje"`, `"Amanhã"`, or abbreviated weekday (`"Seg"`..`"Dom"`). */
export function shortDayLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return 'Hoje';
  if (iso === addCalendarDays(todayIso, 1)) return 'Amanhã';
  return WEEKDAYS_SHORT[parseIsoUtc(iso).getUTCDay()]!;
}

/** Long date header in PT-BR without `Intl` (Hermes-safe): `"Segunda, 30 de novembro"`. */
export function longDateLabel(iso: string): string {
  const date = parseIsoUtc(iso);
  const weekday = WEEKDAYS_LONG[date.getUTCDay()]!;
  const day = date.getUTCDate();
  const month = MONTHS_LONG[date.getUTCMonth()]!;
  return `${weekday}, ${day} de ${month}`;
}

/** Full spoken label for screen readers: `"Hoje, segunda, 30 de novembro"` or `"Quinta, 3 de dezembro"`. */
export function spokenDateLabel(iso: string, todayIso: string): string {
  const long = longDateLabel(iso);
  if (iso === todayIso) return `Hoje, ${long.toLowerCase()}`;
  if (iso === addCalendarDays(todayIso, 1)) return `Amanhã, ${long.toLowerCase()}`;
  return long;
}

/** Relative announcement target: `"hoje"`, `"amanhã"`, or `"quarta, 2"`. */
export function dayReferenceLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return 'hoje';
  if (iso === addCalendarDays(todayIso, 1)) return 'amanhã';
  const date = parseIsoUtc(iso);
  const weekday = WEEKDAYS_LONG[date.getUTCDay()]!.toLowerCase();
  return `${weekday}, ${date.getUTCDate()}`;
}
