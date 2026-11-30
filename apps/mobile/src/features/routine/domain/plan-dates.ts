import type { PlanPeriod } from './routine-types';

/**
 * Computes the inclusive end date for a routine plan (UC05):
 * `week` spans 7 days (`startDate..startDate+6`) and `fortnight` spans 14 (`startDate..startDate+13`).
 */
export function computePlanEndDate(startDate: string, period: PlanPeriod): string {
  const [yearStr, monthStr, dayStr] = startDate.split('-');
  const shifted = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + (period === 'week' ? 6 : 13)),
  );
  const year = String(shifted.getUTCFullYear()).padStart(4, '0');
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Formats a Date as a local calendar date (`YYYY-MM-DD`) in the device's timezone. */
export function toLocalIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
