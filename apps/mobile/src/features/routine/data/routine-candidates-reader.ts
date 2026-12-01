import type { LocalDatabase } from '../../../core/local-db/local-database';
import type { components } from '../../../core/network/openapi.generated';
import type { PlanCandidate } from '../domain/routine-types';

type SuggestionItem = components['schemas']['SuggestionItem'];

export interface RoutinePhotoLookup {
  getLocalUri(hash: string): Promise<string | null>;
}

/**
 * Read-only view of `candidates_local` for the weekly plan's "Adicionar prato" sheet (A1, A3).
 * Newest approvals come first (`rowid DESC`), matching `recipe/data/candidates-reader.ts`.
 */
export function createRoutineCandidatesReader(
  db: LocalDatabase,
  photos?: RoutinePhotoLookup,
): () => Promise<readonly PlanCandidate[]> {
  return async () => {
    const rows = await db.query<{ data: string }>(
      'SELECT data FROM candidates_local ORDER BY rowid DESC',
    );
    return Promise.all(
      rows.map(async (row) => {
        const { dish } = JSON.parse(row.data) as SuggestionItem;
        const photoUri = dish.photoHash && photos ? await photos.getLocalUri(dish.photoHash) : null;
        return {
          dishId: dish.dishId,
          name: dish.name,
          photoUri,
        };
      }),
    );
  };
}
