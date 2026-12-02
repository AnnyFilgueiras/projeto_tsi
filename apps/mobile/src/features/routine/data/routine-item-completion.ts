import type { LocalDatabase } from '../../../core/local-db/local-database';

/** Local side of "prato concluído" on the plan (UC10 FA2, #183); `routine_items_local` is ours (A3). */
export interface RoutineItemCompletion {
  /**
   * The dish's `planned` item on `prepDate` (the device's local day). Two of them on the same day
   * complete one per rating: the first by id, so the app and the next pull agree on which.
   */
  findPlanned(dishId: string, prepDate: string): Promise<string | null>;
  /** Mirrors what the server already applied for the confirmed rating. */
  complete(itemId: string): Promise<void>;
}

export function createRoutineItemCompletion(db: LocalDatabase): RoutineItemCompletion {
  return {
    async findPlanned(dishId, prepDate) {
      const [row] = await db.query<{ id: string }>(
        `SELECT id FROM routine_items_local
         WHERE dish_id = ? AND prep_date = ? AND status = 'planned'
         ORDER BY id LIMIT 1`,
        [dishId, prepDate],
      );
      return row?.id ?? null;
    },

    async complete(itemId) {
      await db.execute("UPDATE routine_items_local SET status = 'completed' WHERE id = ?", [
        itemId,
      ]);
    },
  };
}
