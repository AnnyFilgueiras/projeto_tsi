import type { PlanPeriod } from './schema.js';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));

  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() + 1 !== month ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function formatUtcDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  return parseIsoDateParts(value) !== null;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    throw new RangeError(`Invalid ISO calendar date: ${isoDate}`);
  }
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return formatUtcDate(shifted);
}

// UC05: week spans 7 inclusive days (startDate..startDate+6); fortnight spans 14 (startDate..startDate+13).
export function computePlanEndDate(startDate: string, period: PlanPeriod): string {
  return addDaysToIsoDate(startDate, period === 'week' ? 6 : 13);
}

export function dateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  return startA <= endB && endA >= startB;
}

export function isDateWithinRange(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate;
}

export function utcDateMinusDays(now: Date, days: number): string {
  const shifted = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days),
  );
  return formatUtcDate(shifted);
}
