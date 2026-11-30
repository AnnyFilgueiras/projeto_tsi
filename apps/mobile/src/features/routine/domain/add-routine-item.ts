import type {
  OnRoutineChanged,
  RoutineGateway,
  RoutineItemRecord,
  RoutineLocalStore,
  RoutineProblem,
} from './routine-types';

export interface AddRoutineItemRetry {
  readonly itemId: string;
  readonly idempotencyKey: string;
}

export interface AddRoutineItemInput {
  readonly planId: string;
  readonly dishId: string;
  readonly prepDate: string;
  /** Hand back the `retry` token from an `offline` result to resend with the same itemId and key. */
  readonly retry?: AddRoutineItemRetry;
}

export type AddRoutineItemResult =
  | { readonly status: 'added'; readonly item: RoutineItemRecord }
  | { readonly status: 'offline'; readonly retry: AddRoutineItemRetry }
  | { readonly status: 'rejected'; readonly problem: RoutineProblem | undefined }
  | { readonly status: 'failed' };

export interface AddRoutineItemDeps {
  readonly gateway: RoutineGateway;
  readonly store: RoutineLocalStore;
  readonly newId: () => string;
  readonly onRoutineChanged: OnRoutineChanged;
}

export type AddRoutineItem = (input: AddRoutineItemInput) => Promise<AddRoutineItemResult>;

/**
 * Adds a candidate dish to a routine plan online (`POST /v1/plans/{planId}/items`, UC05, RN12).
 * Uses the creation `opId` (UUID v7) as both `itemId` and default `Idempotency-Key` (ADR-008 2.5).
 */
export function createAddRoutineItem(deps: AddRoutineItemDeps): AddRoutineItem {
  return async ({ planId, dishId, prepDate, retry }) => {
    const itemId = retry?.itemId ?? deps.newId();
    const idempotencyKey = retry?.idempotencyKey ?? itemId;

    const response = await deps.gateway.createRoutineItem(
      planId,
      { id: itemId, dishId, prepDate },
      idempotencyKey,
    );

    if (response.status === 'offline') {
      return { status: 'offline', retry: { itemId, idempotencyKey } };
    }
    if (response.status === 'rejected') {
      return { status: 'rejected', problem: response.problem };
    }
    if (response.status === 'failed') {
      return { status: 'failed' };
    }

    await deps.store.saveItem(planId, response.value);
    await deps.onRoutineChanged();

    return { status: 'added', item: response.value };
  };
}
