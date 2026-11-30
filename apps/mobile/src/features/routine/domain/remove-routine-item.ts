import type { ClientOperation, OperationEnqueuer } from '../../../core/sync/operation-enqueuer';
import type { OnRoutineChanged, RoutineProblem } from './routine-types';

export interface RemoveRoutineItemRetry {
  readonly operation: ClientOperation;
}

export interface RemoveRoutineItemInput {
  readonly itemId: string;
  /** Hand back the `retry` token from an `offline` result to resend the same `opId`. */
  readonly retry?: RemoveRoutineItemRetry;
}

export type RemoveRoutineItemResult =
  | { readonly status: 'removed' }
  | { readonly status: 'offline'; readonly retry: RemoveRoutineItemRetry }
  | { readonly status: 'rejected'; readonly problem: RoutineProblem | undefined };

export interface RemoveRoutineItemDeps {
  readonly enqueuer: OperationEnqueuer;
  readonly onRoutineChanged: OnRoutineChanged;
}

export type RemoveRoutineItem = (input: RemoveRoutineItemInput) => Promise<RemoveRoutineItemResult>;

/**
 * Removes a routine item via `OperationEnqueuer` (`item.remove`, UC05, RN12, P04).
 * The local projector deletes the row only after server confirmation (Stage 1).
 */
export function createRemoveRoutineItem(deps: RemoveRoutineItemDeps): RemoveRoutineItem {
  return async ({ itemId, retry }) => {
    const result = await deps.enqueuer.enqueue(
      retry?.operation ?? {
        type: 'item.remove',
        payload: { itemId },
      },
    );

    if (result.status === 'unavailable') {
      return { status: 'offline', retry: { operation: result.operation } };
    }
    if (result.status === 'rejected') {
      return { status: 'rejected', problem: result.problem };
    }

    await deps.onRoutineChanged();
    return { status: 'removed' };
  };
}
