import type { LocalDatabase } from './local-database';

// Everything that belongs to one anonymous account. The catalog (recipes_local,
// catalog_index_local) and the photo cache are shared content and survive a restart.
// Children before parents so the order holds even without `PRAGMA foreign_keys`.
const ACCOUNT_TABLES = [
  'routine_items_local',
  'plans_local',
  'restrictions_local',
  'candidates_local',
  'ratings_local',
  'unlocks_local',
  'local_cooking_state',
  // The download-set version too, or the next account's first pull would answer 304.
  'meta_sync',
  // The whole row: `downloadSet.pull()` keeps `onboarded_at`, which would skip onboarding.
  'profile_local',
] as const;

/** Whether the local copy still holds an account: the profile row exists once one was set up. */
export async function hasAccountCopy(db: LocalDatabase): Promise<boolean> {
  const rows = await db.query('SELECT 1 FROM profile_local LIMIT 1');
  return rows.length > 0;
}

/**
 * Removes the lost account's data in one transaction (#168): restrictions must only come back
 * with a new consent (RN08/RN09), and nothing from the old account may be sent under the new one.
 */
export async function clearAccountCopy(db: LocalDatabase): Promise<void> {
  await db.transaction(async (tx) => {
    for (const table of ACCOUNT_TABLES) {
      await tx.execute(`DELETE FROM ${table}`);
    }
  });
}
