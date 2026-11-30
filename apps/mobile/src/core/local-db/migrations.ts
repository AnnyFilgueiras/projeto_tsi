import type { Migration } from './migrator';

/**
 * Local schema for the Stage 1 offline copy (ADR-008, MVP-04D).
 *
 * Append-only: never edit a shipped migration, add a new version instead — devices that already
 * ran it would never see the change. Rich nested API objects are stored as JSON in `data` columns
 * because the app reads them whole; columns exist only where we filter or join locally.
 *
 * Restrictions live here in clear text on purpose: the whole file is encrypted by SQLCipher
 * (ADR-005, A05), and they must be readable offline to filter suggestions.
 */
export const LOCAL_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'stage-1-offline-copy',
    statements: [
      `CREATE TABLE profile_local (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT,
        culinary_preferences TEXT NOT NULL DEFAULT '[]',
        reminders TEXT,
        onboarded_at TEXT,
        updated_at TEXT
      )`,
      `CREATE TABLE restrictions_local (
        restriction_type TEXT PRIMARY KEY,
        consent_at TEXT NOT NULL
      )`,
      `CREATE TABLE candidates_local (
        suggestion_id TEXT PRIMARY KEY,
        dish_id TEXT NOT NULL,
        data TEXT NOT NULL
      )`,
      `CREATE TABLE recipes_local (
        dish_id TEXT PRIMARY KEY,
        updated_at TEXT NOT NULL,
        photo_hash TEXT,
        data TEXT NOT NULL,
        downloaded_at TEXT NOT NULL
      )`,
      // "em preparo" exists only on the device and never syncs (GLOSSARY, RoutineItem.status).
      `CREATE TABLE local_cooking_state (
        routine_item_id TEXT PRIMARY KEY,
        dish_id TEXT NOT NULL,
        started_at TEXT NOT NULL
      )`,
      `CREATE TABLE ratings_local (
        id TEXT PRIMARY KEY,
        dish_id TEXT NOT NULL,
        data TEXT NOT NULL,
        rated_on TEXT NOT NULL
      )`,
      // Unlocks only accumulate (RN04): rows are inserted, never revoked.
      `CREATE TABLE unlocks_local (
        kind TEXT NOT NULL CHECK (kind IN ('evolution', 'badge')),
        target_id TEXT NOT NULL,
        unlocked_at TEXT,
        PRIMARY KEY (kind, target_id)
      )`,
      `CREATE TABLE meta_sync (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    ],
  },
  {
    version: 2,
    name: 'stage-1-onda-1a',
    statements: [
      // Single row holding the download-set `catalogIndex` (dishes with baseDishId, cuisines with
      // totalDishes/continents, badge definitions): the Collection, evolution chains and pending
      // badges are computed from it offline (UnlockCalculator, US14–US16, RN07).
      `CREATE TABLE catalog_index_local (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        generated_at TEXT NOT NULL
      )`,
      // "em preparo" becomes per dish with the current step: Onda 1A has no RoutineItem (the Plan
      // arrives in Onda 1B, which may add the column back). Dropping is safe because nothing
      // wrote to the v1 table before this version shipped.
      'DROP TABLE local_cooking_state',
      `CREATE TABLE local_cooking_state (
        dish_id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        current_step INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    version: 3,
    name: 'stage-1-routine-plans',
    statements: [
      // UC05 / RN12: end_date is stored locally so offline LoadCurrentPlan can match today's date
      // without recomputing on every read; shopping_list stays nullable until the shopping list track.
      `CREATE TABLE plans_local (
        id TEXT PRIMARY KEY,
        period TEXT NOT NULL CHECK (period IN ('week', 'fortnight')),
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        shopping_list TEXT
      )`,
      `CREATE TABLE routine_items_local (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans_local (id) ON DELETE CASCADE,
        dish_id TEXT NOT NULL,
        prep_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('planned', 'completed')),
        UNIQUE (plan_id, dish_id)
      )`,
      `CREATE INDEX routine_items_local_plan_prep_idx
       ON routine_items_local (plan_id, prep_date, id)`,
    ],
  },
];
