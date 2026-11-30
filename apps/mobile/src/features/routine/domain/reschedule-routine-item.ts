import type { ClientOperation, OperationEnqueuer } from '../../../core/sync/operation-enqueuer';
import type { OnRoutineChanged, RoutineProblem } from './routine-types';

export interface RescheduleRoutineItemRetry {
  readonly operation: ClientOperation;
}

export interface RescheduleRoutineItemInput {
  readonly itemId: string;
  readonly newDate: string;
  /** Hand back the `retry` token from an `offline` result to resend the same `opId`. */
  readonly retry?: RescheduleRoutineItemRetry;
}

export type RescheduleRoutineItemResult =
  | { readonly status: 'rescheduled' }
  | { readonly status: 'offline'; readonly retry: RescheduleRoutineItemRetry }
  | { readonly status: 'rejected'; readonly problem: RoutineProblem | undefined };

export interface RescheduleRoutineItemDeps {
  readonly enqueuer: OperationEnqueuer;
  readonly onRoutineChanged: OnRoutineChanged;
}

export type RescheduleRoutineItem = (
  input: RescheduleRoutineItemInput,
) => Promise<RescheduleRoutineItemResult>;

/**
 * Reschedules a routine item via `OperationEnqueuer` (`item.reschedule`, UC05, RN12, P04).
 * The local projector updates `routine_items_local` only after server confirmation (Stage 1).
 */
export function createRescheduleRoutineItem(
  deps: RescheduleRoutineItemDeps,
): RescheduleRoutineItem {
  return async ({ itemId, newDate, retry }) => {
    const result = await deps.enqueuer.enqueue(
      retry?.operation ?? {
        type: 'item.reschedule',
        payload: { itemId, newDate },
      },
    );

    if (result.status === 'unavailable') {
      return { status: 'offline', retry: { operation: result.operation } };
    }
    if (result.status === 'rejected') {
      return { status: 'rejected', problem: result.problem };
    }

    await deps.onRoutineChanged();
    return { status: 'rescheduled' };
  };
}
