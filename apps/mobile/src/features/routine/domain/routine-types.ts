import type { components } from '../../../core/network/openapi.generated';

export type PlanPeriod = components['schemas']['RoutinePlan']['period'];
export type RoutineItemStatus = components['schemas']['RoutineItem']['status'];
export type RoutineProblem = components['schemas']['Problem'];

export interface RoutineItemRecord {
  readonly id: string;
  readonly dishId: string;
  readonly prepDate: string;
  readonly status: RoutineItemStatus;
}

export interface RoutineItemView extends RoutineItemRecord {
  readonly planId: string;
  /** Resolved from `catalog_index_local` / `recipes_local` so reminders and UI never cross-import features (A1). */
  readonly dishName: string;
  /** Local cached photo URI resolved from `recipes_local` or `candidates_local`; `null` when unavailable. */
  readonly photoUri?: string | null;
}

export interface PlanCandidate {
  readonly dishId: string;
  readonly name: string;
  readonly photoUri: string | null;
}

export interface RoutinePlanView {
  readonly id: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
  readonly endDate: string;
  readonly items: readonly RoutineItemView[];
}

export type RoutineGatewayResult<T> =
  | { readonly status: 'ok'; readonly value: T }
  | { readonly status: 'offline' }
  | {
      readonly status: 'rejected';
      readonly statusCode: number;
      readonly problem: RoutineProblem | undefined;
    }
  | { readonly status: 'failed' };

export interface CreatedPlanPayload {
  readonly id: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
}

export interface RoutineGateway {
  createPlan(
    input: { readonly id: string; readonly period: PlanPeriod; readonly startDate: string },
    idempotencyKey: string,
  ): Promise<RoutineGatewayResult<CreatedPlanPayload>>;
  createRoutineItem(
    planId: string,
    input: { readonly id: string; readonly dishId: string; readonly prepDate: string },
    idempotencyKey: string,
  ): Promise<RoutineGatewayResult<RoutineItemRecord>>;
}

export interface RoutineLocalStore {
  savePlan(plan: {
    readonly id: string;
    readonly period: PlanPeriod;
    readonly startDate: string;
    readonly endDate: string;
  }): Promise<void>;
  saveItem(planId: string, item: RoutineItemRecord): Promise<void>;
  listPlansWithItems(): Promise<readonly RoutinePlanView[]>;
}

/**
 * Callback injected by the composition root so confirmed routine writes can trigger
 * reminder rescheduling without `features/routine` importing `features/reminders` (A1, A8).
 */
export type OnRoutineChanged = () => void | Promise<void>;
