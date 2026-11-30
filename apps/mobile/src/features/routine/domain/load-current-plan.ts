import { toLocalIsoDate } from './plan-dates';
import type { RoutineLocalStore, RoutinePlanView } from './routine-types';

export interface LoadCurrentPlanDeps {
  readonly store: Pick<RoutineLocalStore, 'listPlansWithItems'>;
  readonly now: () => Date;
}

export type LoadCurrentPlan = () => Promise<RoutinePlanView | null>;

/**
 * Loads the active routine plan from the local offline copy (UC05, RN12):
 * 1. The plan containing the device's local today (`startDate <= today <= endDate`).
 * 2. Otherwise the earliest upcoming plan (`startDate > today`).
 * 3. Otherwise `null`.
 */
export function createLoadCurrentPlan(deps: LoadCurrentPlanDeps): LoadCurrentPlan {
  return async () => {
    const plans = await deps.store.listPlansWithItems();
    const today = toLocalIsoDate(deps.now());

    const ongoing = plans.find((plan) => plan.startDate <= today && today <= plan.endDate);
    if (ongoing) return ongoing;

    const upcoming = plans.find((plan) => plan.startDate > today);
    return upcoming ?? null;
  };
}
