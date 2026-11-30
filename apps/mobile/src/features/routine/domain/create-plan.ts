import { computePlanEndDate } from './plan-dates';
import type {
  OnRoutineChanged,
  PlanPeriod,
  RoutineGateway,
  RoutineLocalStore,
  RoutinePlanView,
  RoutineProblem,
} from './routine-types';

export interface CreatePlanRetry {
  readonly planId: string;
  readonly idempotencyKey: string;
}

export interface CreatePlanInput {
  readonly period: PlanPeriod;
  readonly startDate: string;
  /** Hand back the `retry` token from an `offline` result to resend with the same id and key. */
  readonly retry?: CreatePlanRetry;
}

export type CreatePlanResult =
  | { readonly status: 'created'; readonly plan: RoutinePlanView }
  | { readonly status: 'offline'; readonly retry: CreatePlanRetry }
  | { readonly status: 'rejected'; readonly problem: RoutineProblem | undefined }
  | { readonly status: 'failed' };

export interface CreatePlanDeps {
  readonly gateway: RoutineGateway;
  readonly store: RoutineLocalStore;
  readonly newId: () => string;
  readonly onRoutineChanged: OnRoutineChanged;
}

export type CreatePlan = (input: CreatePlanInput) => Promise<CreatePlanResult>;

/**
 * Creates a weekly or fortnightly routine plan online (`POST /v1/plans`, UC05, ADR-008 Stage 1).
 * The local copy is updated and `onRoutineChanged` fires only after server confirmation.
 */
export function createCreatePlan(deps: CreatePlanDeps): CreatePlan {
  return async ({ period, startDate, retry }) => {
    const planId = retry?.planId ?? deps.newId();
    const idempotencyKey = retry?.idempotencyKey ?? deps.newId();

    const response = await deps.gateway.createPlan(
      { id: planId, period, startDate },
      idempotencyKey,
    );

    if (response.status === 'offline') {
      return { status: 'offline', retry: { planId, idempotencyKey } };
    }
    if (response.status === 'rejected') {
      return { status: 'rejected', problem: response.problem };
    }
    if (response.status === 'failed') {
      return { status: 'failed' };
    }

    const endDate = computePlanEndDate(response.value.startDate, response.value.period);
    await deps.store.savePlan({
      id: response.value.id,
      period: response.value.period,
      startDate: response.value.startDate,
      endDate,
    });
    await deps.onRoutineChanged();

    return {
      status: 'created',
      plan: {
        id: response.value.id,
        period: response.value.period,
        startDate: response.value.startDate,
        endDate,
        items: [],
      },
    };
  };
}
