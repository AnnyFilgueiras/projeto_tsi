import type { LocalDatabase, SqlExecutor } from '../../../core/local-db/local-database';
import {
  buildProgressModel,
  type CatalogIndex,
  type DishPhotoUris,
  type ProgressModel,
  type ProgressModelSource,
  type ProgressSnapshot,
  type ProgressSnapshotSource,
  type StoredRating,
  type StoredUnlock,
} from '../domain/progress-model';

export interface ProgressRepository extends ProgressSnapshotSource, ProgressModelSource {
  /** Collection, evolutions, badges, history and summary, all from the offline copy. */
  loadProgress(): Promise<ProgressModel>;
}

/** Disk-only photo lookup (PhotoManager.getLocalUri); the Collection never downloads (RNF09). */
export interface ProgressPhotoLookup {
  getLocalUri(hash: string): Promise<string | null>;
}

const EMPTY_CATALOG: CatalogIndex = { dishes: [], cuisines: [], badgeDefinitions: [] };

/**
 * Reads the progress inputs from the offline copy (`catalog_index_local`, `ratings_local`,
 * `unlocks_local`, `meta_sync`). Before the first download set there is no catalog yet, so it
 * yields an empty one instead of failing.
 */
export function createProgressRepository(
  db: LocalDatabase,
  photos?: ProgressPhotoLookup,
): ProgressRepository {
  async function load(): Promise<ProgressSnapshot> {
    // One transaction so a download set landing mid-read never mixes a new catalog with old
    // ratings (the Celebration compares this snapshot with the one after the rating).
    return db.transaction((tx) => readSnapshot(tx));
  }

  return {
    load,
    async loadProgress() {
      const [snapshot, hashes] = await Promise.all([load(), photos ? readPhotoHashes(db) : null]);
      return buildProgressModel(
        snapshot,
        hashes && photos ? await resolvePhotos(hashes, photos) : undefined,
      );
    },
  };
}

async function readSnapshot(db: SqlExecutor): Promise<ProgressSnapshot> {
  const [catalogRow] = await db.query<{ data: string }>(
    'SELECT data FROM catalog_index_local WHERE id = 1',
  );
  const ratingRows = await db.query<{ data: string }>(
    'SELECT data FROM ratings_local ORDER BY rated_on DESC, id DESC',
  );
  const unlockRows = await db.query<{
    kind: StoredUnlock['kind'];
    target_id: string;
    unlocked_at: string | null;
  }>('SELECT kind, target_id, unlocked_at FROM unlocks_local');
  const [lastSync] = await db.query<{ value: string }>(
    "SELECT value FROM meta_sync WHERE key = 'lastSyncAt'",
  );

  return {
    catalog: catalogRow ? (JSON.parse(catalogRow.data) as CatalogIndex) : EMPTY_CATALOG,
    ratings: ratingRows.map((row) => JSON.parse(row.data) as StoredRating),
    unlocks: unlockRows.map((row) => ({
      kind: row.kind,
      targetId: row.target_id,
      unlockedAt: row.unlocked_at,
    })),
    lastSyncAt: lastSync?.value ?? null,
  };
}

/**
 * `catalog_index_local` has no photo, so the hash comes from the downloaded recipe and, when the
 * recipe is gone, from the approved candidate (same fallback as the weekly plan).
 */
async function readPhotoHashes(db: SqlExecutor): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  const candidateRows = await db.query<{ data: string }>('SELECT data FROM candidates_local');
  for (const row of candidateRows) {
    const { dish } = JSON.parse(row.data) as {
      dish?: { dishId?: string; photoHash?: string | null };
    };
    if (dish?.dishId && dish.photoHash) hashes.set(dish.dishId, dish.photoHash);
  }
  // Recipes win: their hash is the one PhotoManager keeps on disk while the recipe is downloaded.
  const recipeRows = await db.query<{ dish_id: string; photo_hash: string | null }>(
    'SELECT dish_id, photo_hash FROM recipes_local WHERE photo_hash IS NOT NULL',
  );
  for (const row of recipeRows) if (row.photo_hash) hashes.set(row.dish_id, row.photo_hash);
  return hashes;
}

async function resolvePhotos(
  hashes: ReadonlyMap<string, string>,
  photos: ProgressPhotoLookup,
): Promise<DishPhotoUris> {
  const entries = await Promise.all(
    [...hashes].map(async ([dishId, hash]) => [dishId, await photos.getLocalUri(hash)] as const),
  );
  return new Map(entries);
}
