import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type {
  HttpIdempotencyRecord,
  HttpIdempotencyStore,
  SaveHttpIdempotencyInput,
} from '../../../shared/http-idempotency.js';
import type { Tx } from '../../../shared/tx.js';
import type { RoutineItemDto, RoutinePlanDto, SuggestionRecord } from '../public/routine-public.js';
import type {
  InsertRoutineItemInput,
  InsertRoutinePlanInput,
  RoutineItemWithPlan,
  RoutinePlanStore,
  StoredRoutineItem,
  StoredRoutinePlan,
} from './plan-service.js';
import {
  routineIdempotencyKeys,
  routineItems,
  routinePlans,
  routineSuggestions,
  type SuggestionStatus,
} from './schema.js';

export interface InsertSuggestionInput {
  readonly id: string;
  readonly userId: string;
  readonly dishId: string;
  readonly status: SuggestionStatus;
  readonly sessionKey: string;
  readonly presentedAt: Date;
}

export interface RoutineSuggestionStore extends HttpIdempotencyStore {
  listCandidateSuggestions(accountId: string): Promise<readonly SuggestionRecord[]>;
  listDiscardedDishIdsInSession(accountId: string, sessionKey: string): Promise<readonly string[]>;
  findPresentedInSessionByDishIds(
    accountId: string,
    sessionKey: string,
    dishIds: readonly string[],
    tx?: Tx,
  ): Promise<readonly SuggestionRecord[]>;
  insertSuggestions(rows: readonly InsertSuggestionInput[], tx?: Tx): Promise<void>;
  findSuggestionByIdForUser(
    accountId: string,
    suggestionId: string,
    tx?: Tx,
  ): Promise<SuggestionRecord | null>;
  findCandidateByDishForUser(
    accountId: string,
    dishId: string,
    tx?: Tx,
  ): Promise<SuggestionRecord | null>;
  updateSuggestionStatus(
    accountId: string,
    suggestionId: string,
    status: SuggestionStatus,
    sessionKey: string | undefined,
    decidedAt: Date,
    tx: Tx,
  ): Promise<SuggestionRecord | null>;
  deleteData(accountId: string, tx: Tx): Promise<void>;
}

function asDb(tx: Tx): NodePgDatabase {
  return tx as unknown as NodePgDatabase;
}

function toSuggestionRecord(row: typeof routineSuggestions.$inferSelect): SuggestionRecord {
  return {
    id: row.id,
    userId: row.userId,
    dishId: row.dishId,
    status: row.status,
    sessionKey: row.sessionKey,
    presentedAt: row.presentedAt.toISOString(),
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
  };
}

function toStoredPlan(row: typeof routinePlans.$inferSelect): StoredRoutinePlan {
  return {
    id: row.id,
    userId: row.userId,
    period: row.period,
    startDate: row.startDate,
    endDate: row.endDate,
  };
}

function toStoredItem(row: typeof routineItems.$inferSelect): StoredRoutineItem {
  return {
    id: row.id,
    planId: row.planId,
    userId: row.userId,
    dishId: row.dishId,
    prepDate: row.prepDate,
    status: row.status,
  };
}

/**
 * Drizzle repository strictly scoped to `routine_*` tables (S8, P05).
 */
export class DrizzleRoutineRepository implements RoutineSuggestionStore, RoutinePlanStore {
  constructor(private readonly db: NodePgDatabase) {}

  async acquireIdempotencyLock(accountId: string, idempotencyKey: string, tx: Tx): Promise<void> {
    const dbTx = asDb(tx);
    const lockKey = `routine:${accountId}:${idempotencyKey}`;
    await dbTx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
  }

  async findIdempotencyKey(
    accountId: string,
    idempotencyKey: string,
    tx?: Tx,
  ): Promise<HttpIdempotencyRecord | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routineIdempotencyKeys)
      .where(
        and(
          eq(routineIdempotencyKeys.accountId, accountId),
          eq(routineIdempotencyKeys.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      accountId: row.accountId,
      idempotencyKey: row.idempotencyKey,
      endpoint: row.endpoint,
      payloadHash: row.payloadHash,
      statusCode: row.statusCode,
      responseBody: row.responseBody,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  async saveIdempotencyKey(input: SaveHttpIdempotencyInput, tx: Tx): Promise<void> {
    const dbTx = asDb(tx);
    await dbTx.insert(routineIdempotencyKeys).values({
      accountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      endpoint: input.endpoint,
      payloadHash: input.payloadHash,
      statusCode: input.statusCode,
      responseBody: input.responseBody,
      createdAt: input.now,
      expiresAt: input.expiresAt,
    });
  }

  async deleteIdempotencyKey(accountId: string, idempotencyKey: string, tx: Tx): Promise<void> {
    const dbTx = asDb(tx);
    await dbTx
      .delete(routineIdempotencyKeys)
      .where(
        and(
          eq(routineIdempotencyKeys.accountId, accountId),
          eq(routineIdempotencyKeys.idempotencyKey, idempotencyKey),
        ),
      );
  }

  async listCandidateSuggestions(accountId: string): Promise<readonly SuggestionRecord[]> {
    const rows = await this.db
      .select()
      .from(routineSuggestions)
      .where(
        and(eq(routineSuggestions.userId, accountId), eq(routineSuggestions.status, 'candidate')),
      )
      .orderBy(asc(routineSuggestions.decidedAt), asc(routineSuggestions.id));

    return rows.map(toSuggestionRecord);
  }

  async listDiscardedDishIdsInSession(
    accountId: string,
    sessionKey: string,
  ): Promise<readonly string[]> {
    const rows = await this.db
      .selectDistinct({ dishId: routineSuggestions.dishId })
      .from(routineSuggestions)
      .where(
        and(
          eq(routineSuggestions.userId, accountId),
          eq(routineSuggestions.status, 'discarded'),
          eq(routineSuggestions.sessionKey, sessionKey),
        ),
      );

    return rows.map((row) => row.dishId);
  }

  async findPresentedInSessionByDishIds(
    accountId: string,
    sessionKey: string,
    dishIds: readonly string[],
    tx?: Tx,
  ): Promise<readonly SuggestionRecord[]> {
    if (dishIds.length === 0) {
      return [];
    }

    const executor = tx ? asDb(tx) : this.db;
    const rows = await executor
      .select()
      .from(routineSuggestions)
      .where(
        and(
          eq(routineSuggestions.userId, accountId),
          eq(routineSuggestions.sessionKey, sessionKey),
          eq(routineSuggestions.status, 'presented'),
          inArray(routineSuggestions.dishId, [...dishIds]),
        ),
      );

    return rows.map(toSuggestionRecord);
  }

  async insertSuggestions(rows: readonly InsertSuggestionInput[], tx?: Tx): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    const executor = tx ? asDb(tx) : this.db;
    await executor.insert(routineSuggestions).values(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        dishId: row.dishId,
        status: row.status,
        sessionKey: row.sessionKey,
        presentedAt: row.presentedAt,
        decidedAt: null,
      })),
    );
  }

  async findSuggestionByIdForUser(
    accountId: string,
    suggestionId: string,
    tx?: Tx,
  ): Promise<SuggestionRecord | null> {
    const executor = tx ? asDb(tx) : this.db;
    const baseQuery = executor
      .select()
      .from(routineSuggestions)
      .where(and(eq(routineSuggestions.id, suggestionId), eq(routineSuggestions.userId, accountId)))
      .limit(1);
    // Lock the suggestion row inside `tx` so concurrent approve/discard requests serialize cleanly.
    const [row] = tx ? await baseQuery.for('update') : await baseQuery;

    return row ? toSuggestionRecord(row) : null;
  }

  async findCandidateByDishForUser(
    accountId: string,
    dishId: string,
    tx?: Tx,
  ): Promise<SuggestionRecord | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routineSuggestions)
      .where(
        and(
          eq(routineSuggestions.userId, accountId),
          eq(routineSuggestions.dishId, dishId),
          eq(routineSuggestions.status, 'candidate'),
        ),
      )
      .limit(1);

    return row ? toSuggestionRecord(row) : null;
  }

  async updateSuggestionStatus(
    accountId: string,
    suggestionId: string,
    status: SuggestionStatus,
    sessionKey: string | undefined,
    decidedAt: Date,
    tx: Tx,
  ): Promise<SuggestionRecord | null> {
    const dbTx = asDb(tx);
    const [row] = await dbTx
      .update(routineSuggestions)
      .set({
        status,
        decidedAt,
        ...(sessionKey !== undefined ? { sessionKey } : {}),
      })
      .where(and(eq(routineSuggestions.id, suggestionId), eq(routineSuggestions.userId, accountId)))
      .returning();

    return row ? toSuggestionRecord(row) : null;
  }

  /**
   * UC10 / UC10 FA2 (#183): a saved rating turns the dish's candidate into `cooked` (keeping
   * `decided_at`) and completes the plan item the app tied to it. The item must belong to the
   * user, be the same dish and still be `planned`; anything else is ignored so the plan can never
   * make a rating fail. Without a candidate (or on a repeat, already `cooked`) nothing changes.
   */
  async completeDish(
    accountId: string,
    input: { readonly dishId: string; readonly itemId: string | null },
    tx: Tx,
  ): Promise<void> {
    const dbTx = asDb(tx);
    await dbTx
      .update(routineSuggestions)
      .set({ status: 'cooked' })
      .where(
        and(
          eq(routineSuggestions.userId, accountId),
          eq(routineSuggestions.dishId, input.dishId),
          eq(routineSuggestions.status, 'candidate'),
        ),
      );

    if (input.itemId === null) return;
    await dbTx
      .update(routineItems)
      .set({ status: 'completed' })
      .where(
        and(
          eq(routineItems.id, input.itemId),
          eq(routineItems.userId, accountId),
          eq(routineItems.dishId, input.dishId),
          eq(routineItems.status, 'planned'),
        ),
      );
  }

  async acquirePlanLock(accountId: string, tx: Tx): Promise<void> {
    const dbTx = asDb(tx);
    const lockKey = `routine:plans:${accountId}`;
    await dbTx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
  }

  async findPlanById(planId: string, tx?: Tx): Promise<StoredRoutinePlan | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routinePlans)
      .where(eq(routinePlans.id, planId))
      .limit(1);

    return row ? toStoredPlan(row) : null;
  }

  async findPlanByIdForUser(
    accountId: string,
    planId: string,
    tx?: Tx,
  ): Promise<StoredRoutinePlan | null> {
    const executor = tx ? asDb(tx) : this.db;
    const baseQuery = executor
      .select()
      .from(routinePlans)
      .where(and(eq(routinePlans.id, planId), eq(routinePlans.userId, accountId)))
      .limit(1);
    const [row] = tx ? await baseQuery.for('update') : await baseQuery;

    return row ? toStoredPlan(row) : null;
  }

  async findOverlappingPlan(
    accountId: string,
    startDate: string,
    endDate: string,
    tx?: Tx,
  ): Promise<StoredRoutinePlan | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routinePlans)
      .where(
        and(
          eq(routinePlans.userId, accountId),
          lte(routinePlans.startDate, endDate),
          gte(routinePlans.endDate, startDate),
        ),
      )
      .limit(1);

    return row ? toStoredPlan(row) : null;
  }

  async insertPlan(input: InsertRoutinePlanInput, tx: Tx): Promise<StoredRoutinePlan> {
    const dbTx = asDb(tx);
    const [row] = await dbTx
      .insert(routinePlans)
      .values({
        id: input.id,
        userId: input.userId,
        period: input.period,
        startDate: input.startDate,
        endDate: input.endDate,
        createdAt: input.createdAt,
      })
      .returning();

    if (!row) {
      throw new Error('Failed to insert routine plan.');
    }

    return toStoredPlan(row);
  }

  async findItemById(itemId: string, tx?: Tx): Promise<StoredRoutineItem | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routineItems)
      .where(eq(routineItems.id, itemId))
      .limit(1);

    return row ? toStoredItem(row) : null;
  }

  async findItemByPlanAndDish(
    planId: string,
    dishId: string,
    tx?: Tx,
  ): Promise<StoredRoutineItem | null> {
    const executor = tx ? asDb(tx) : this.db;
    const [row] = await executor
      .select()
      .from(routineItems)
      .where(and(eq(routineItems.planId, planId), eq(routineItems.dishId, dishId)))
      .limit(1);

    return row ? toStoredItem(row) : null;
  }

  async insertItem(input: InsertRoutineItemInput, tx: Tx): Promise<StoredRoutineItem> {
    const dbTx = asDb(tx);
    const [row] = await dbTx
      .insert(routineItems)
      .values({
        id: input.id,
        planId: input.planId,
        userId: input.userId,
        dishId: input.dishId,
        prepDate: input.prepDate,
        status: input.status,
        createdAt: input.createdAt,
      })
      .returning();

    if (!row) {
      throw new Error('Failed to insert routine item.');
    }

    return toStoredItem(row);
  }

  async findItemWithPlanForUser(
    accountId: string,
    itemId: string,
    tx: Tx,
  ): Promise<RoutineItemWithPlan | null> {
    const dbTx = asDb(tx);
    const [itemRow] = await dbTx
      .select()
      .from(routineItems)
      .where(and(eq(routineItems.id, itemId), eq(routineItems.userId, accountId)))
      .limit(1)
      .for('update');

    if (!itemRow) {
      return null;
    }

    const [planRow] = await dbTx
      .select()
      .from(routinePlans)
      .where(and(eq(routinePlans.id, itemRow.planId), eq(routinePlans.userId, accountId)))
      .limit(1);

    if (!planRow) {
      return null;
    }

    return {
      item: toStoredItem(itemRow),
      plan: toStoredPlan(planRow),
    };
  }

  async updateItemPrepDate(
    accountId: string,
    itemId: string,
    prepDate: string,
    tx: Tx,
  ): Promise<StoredRoutineItem | null> {
    const dbTx = asDb(tx);
    const [row] = await dbTx
      .update(routineItems)
      .set({ prepDate })
      .where(and(eq(routineItems.id, itemId), eq(routineItems.userId, accountId)))
      .returning();

    return row ? toStoredItem(row) : null;
  }

  async deleteItemForUser(accountId: string, itemId: string, tx: Tx): Promise<boolean> {
    const dbTx = asDb(tx);
    const rows = await dbTx
      .delete(routineItems)
      .where(and(eq(routineItems.id, itemId), eq(routineItems.userId, accountId)))
      .returning({ id: routineItems.id });

    return rows.length > 0;
  }

  async listActivePlansWithItems(
    accountId: string,
    minEndDate: string,
  ): Promise<readonly RoutinePlanDto[]> {
    const planRows = await this.db
      .select()
      .from(routinePlans)
      .where(and(eq(routinePlans.userId, accountId), gte(routinePlans.endDate, minEndDate)))
      .orderBy(asc(routinePlans.startDate), asc(routinePlans.id));

    if (planRows.length === 0) {
      return [];
    }

    const planIds = planRows.map((plan) => plan.id);
    const itemRows = await this.db
      .select()
      .from(routineItems)
      .where(and(eq(routineItems.userId, accountId), inArray(routineItems.planId, planIds)))
      .orderBy(asc(routineItems.prepDate), asc(routineItems.id));

    const itemsByPlanId = new Map<string, RoutineItemDto[]>();
    for (const item of itemRows) {
      const list = itemsByPlanId.get(item.planId) ?? [];
      list.push({
        id: item.id,
        dishId: item.dishId,
        prepDate: item.prepDate,
        status: item.status,
      });
      itemsByPlanId.set(item.planId, list);
    }

    return planRows.map((plan) => ({
      id: plan.id,
      period: plan.period,
      startDate: plan.startDate,
      items: itemsByPlanId.get(plan.id) ?? [],
      shoppingList: null,
    }));
  }

  async deleteData(accountId: string, tx: Tx): Promise<void> {
    const dbTx = asDb(tx);
    await dbTx.delete(routineItems).where(eq(routineItems.userId, accountId));
    await dbTx.delete(routinePlans).where(eq(routinePlans.userId, accountId));
    await dbTx
      .delete(routineIdempotencyKeys)
      .where(eq(routineIdempotencyKeys.accountId, accountId));
    await dbTx.delete(routineSuggestions).where(eq(routineSuggestions.userId, accountId));
  }
}
