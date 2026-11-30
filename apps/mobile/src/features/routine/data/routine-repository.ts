import type { LocalDatabase, SqlExecutor } from '../../../core/local-db/local-database';
import type { ClientOperation } from '../../../core/sync/operation-enqueuer';
import type {
  PlanPeriod,
  RoutineItemStatus,
  RoutineItemView,
  RoutineLocalStore,
  RoutinePlanView,
} from '../domain/routine-types';

type Projector = (tx: SqlExecutor, operation: ClientOperation) => Promise<void>;

interface PlanRow {
  readonly id: string;
  readonly period: PlanPeriod;
  readonly start_date: string;
  readonly end_date: string;
}

interface ItemRow {
  readonly id: string;
  readonly plan_id: string;
  readonly dish_id: string;
  readonly prep_date: string;
  readonly status: RoutineItemStatus;
}

interface CatalogDishIndex {
  readonly dishes?: readonly { readonly id: string; readonly name: string }[];
}

interface StoredRecipeName {
  readonly name?: string;
}

/**
 * Local SQLite persistence for `plans_local` and `routine_items_local` (A3, ADR-008 Stage 1).
 * Reads `catalog_index_local` and `recipes_local` in the same transaction to resolve `dishName`
 * for the UI and the reminder scheduler without cross-feature imports (A1).
 */
export function createRoutineRepository(db: LocalDatabase): RoutineLocalStore {
  return {
    async savePlan(plan) {
      await db.execute(
        `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list)
         VALUES (?, ?, ?, ?, NULL)
         ON CONFLICT (id) DO UPDATE SET
           period = excluded.period,
           start_date = excluded.start_date,
           end_date = excluded.end_date`,
        [plan.id, plan.period, plan.startDate, plan.endDate],
      );
    },

    async saveItem(planId, item) {
      await db.execute(
        `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           prep_date = excluded.prep_date,
           status = excluded.status`,
        [item.id, planId, item.dishId, item.prepDate, item.status],
      );
    },

    listPlansWithItems() {
      return db.transaction((tx) => readPlansWithItems(tx));
    },
  };
}

/**
 * Local effect of confirmed routine sync operations (`item.reschedule`, `item.remove`) on
 * `routine_items_local` (RN12, ADR-008 Stage 1). Shaped structurally like core/sync's
 * `LocalOperationProjectors` without importing `core/sync` internals (A4).
 */
export const routineProjectors: {
  readonly 'item.reschedule': Projector;
  readonly 'item.remove': Projector;
} = {
  'item.reschedule': async (tx, operation) => {
    if (operation.type !== 'item.reschedule') return;
    await tx.execute('UPDATE routine_items_local SET prep_date = ? WHERE id = ?', [
      operation.payload.newDate,
      operation.payload.itemId,
    ]);
  },
  'item.remove': async (tx, operation) => {
    if (operation.type !== 'item.remove') return;
    await tx.execute('DELETE FROM routine_items_local WHERE id = ?', [operation.payload.itemId]);
  },
};

async function readPlansWithItems(tx: SqlExecutor): Promise<readonly RoutinePlanView[]> {
  const planRows = await tx.query<PlanRow>(
    'SELECT id, period, start_date, end_date FROM plans_local ORDER BY start_date ASC, id ASC',
  );
  if (planRows.length === 0) return [];

  const itemRows = await tx.query<ItemRow>(
    `SELECT id, plan_id, dish_id, prep_date, status
     FROM routine_items_local
     ORDER BY prep_date ASC, id ASC`,
  );
  const neededDishIds = new Set(itemRows.map((row) => row.dish_id));
  const dishNames = neededDishIds.size > 0 ? await loadDishNames(tx, neededDishIds) : new Map();

  const itemsByPlan = new Map<string, RoutineItemView[]>();
  for (const row of itemRows) {
    const list = itemsByPlan.get(row.plan_id) ?? [];
    list.push({
      id: row.id,
      planId: row.plan_id,
      dishId: row.dish_id,
      dishName: dishNames.get(row.dish_id) ?? '',
      prepDate: row.prep_date,
      status: row.status,
    });
    itemsByPlan.set(row.plan_id, list);
  }

  return planRows.map((plan) => ({
    id: plan.id,
    period: plan.period,
    startDate: plan.start_date,
    endDate: plan.end_date,
    items: itemsByPlan.get(plan.id) ?? [],
  }));
}

async function loadDishNames(
  tx: SqlExecutor,
  neededDishIds: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();

  const [catalogRow] = await tx.query<{ data: string }>(
    'SELECT data FROM catalog_index_local WHERE id = 1',
  );
  if (catalogRow) {
    const parsed = JSON.parse(catalogRow.data) as CatalogDishIndex;
    for (const dish of parsed.dishes ?? []) {
      if (neededDishIds.has(dish.id)) {
        names.set(dish.id, dish.name);
      }
    }
  }

  // A04: Only read downloaded recipe blobs for dishIds missing from catalog_index_local.
  const missingIds = [...neededDishIds].filter((id) => !names.has(id));
  if (missingIds.length === 0) return names;

  const placeholders = missingIds.map(() => '?').join(', ');
  const recipeRows = await tx.query<{ dish_id: string; data: string }>(
    `SELECT dish_id, data FROM recipes_local WHERE dish_id IN (${placeholders})`,
    missingIds,
  );
  for (const row of recipeRows) {
    const parsed = JSON.parse(row.data) as StoredRecipeName;
    if (parsed.name) {
      names.set(row.dish_id, parsed.name);
    }
  }

  return names;
}
