import type { Tx } from '../../../shared/tx.js';

export interface DishCompletionInput {
  readonly dishId: string;
  /** Plan item the app tied to this rating (UC10 FA2); `null` when none is due today. */
  readonly itemId: string | null;
}

/**
 * What a newly saved rating means outside `progress` (UC10 FA2, RN11).
 *
 * S2 keeps `progress` from importing `routine`, so `progress` owns this port and the composition
 * root (`app.ts`) plugs the routine module in. Called once per new rating, inside the rating's
 * transaction (T01): a replayed `opId` never calls it again.
 */
export interface DishCompletionPort {
  onDishCompleted(accountId: string, input: DishCompletionInput, tx: Tx): Promise<void>;
}
