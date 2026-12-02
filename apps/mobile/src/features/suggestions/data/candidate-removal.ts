import type { LocalDatabase } from '../../../core/local-db/local-database';

/** `candidates_local` belongs to this feature (A3): other features reach it through this port. */
export interface CandidateRemoval {
  /** A saved rating turns the dish's candidate into `cooked` on the server (RN11, #183). */
  removeByDish(dishId: string): Promise<void>;
}

export function createCandidateRemoval(db: LocalDatabase): CandidateRemoval {
  return {
    async removeByDish(dishId) {
      await db.execute('DELETE FROM candidates_local WHERE dish_id = ?', [dishId]);
    },
  };
}
