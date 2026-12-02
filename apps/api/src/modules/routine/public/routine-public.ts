import type { Tx } from '../../../shared/tx.js';
import type { PlanPeriod, RoutineItemStatus, SuggestionStatus } from '../internal/schema.js';

export type { PlanPeriod, RoutineItemStatus, SuggestionStatus };

export interface SuggestionRecord {
  readonly id: string;
  readonly userId: string;
  readonly dishId: string;
  readonly status: SuggestionStatus;
  readonly sessionKey: string;
  readonly presentedAt: string;
  readonly decidedAt: string | null;
}

export interface SuggestionExclusions {
  readonly candidateDishIds: readonly string[];
  readonly discardedDishIdsInSession: readonly string[];
}

export interface RoutineItemDto {
  readonly id: string;
  readonly dishId: string;
  readonly prepDate: string;
  readonly status: RoutineItemStatus;
}

export interface RoutinePlanDto {
  readonly id: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
  readonly items: readonly RoutineItemDto[];
  readonly shoppingList: null;
}

/**
 * Public facade for the routine module (P06, S1, RN11, RN12).
 */
export interface RoutinePublicPort {
  getSuggestionExclusions(accountId: string, sessionKey: string): Promise<SuggestionExclusions>;
  registerPresentedSuggestions(
    accountId: string,
    dishIds: readonly string[],
    sessionKey: string,
  ): Promise<readonly SuggestionRecord[]>;
  approveSuggestion(
    accountId: string,
    suggestionId: string,
    idempotencyKey: string,
  ): Promise<SuggestionRecord>;
  discardSuggestion(
    accountId: string,
    suggestionId: string,
    sessionKey: string,
    idempotencyKey: string,
  ): Promise<void>;
  listCandidateSuggestions(accountId: string): Promise<readonly SuggestionRecord[]>;
  listActivePlans(accountId: string, referenceNow?: Date): Promise<readonly RoutinePlanDto[]>;
  /** A saved rating's routine effect (UC10 FA2, #183); writes only inside the rating's `tx` (T01). */
  completeDish(
    accountId: string,
    input: { readonly dishId: string; readonly itemId: string | null },
    tx: Tx,
  ): Promise<void>;
  deleteData(accountId: string, tx: Tx): Promise<void>;
}
