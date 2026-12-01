import { clearAccountCopy, hasAccountCopy } from '../../src/core/local-db/account-copy';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';

const ACCOUNT_TABLES = [
  'profile_local',
  'restrictions_local',
  'candidates_local',
  'plans_local',
  'routine_items_local',
  'ratings_local',
  'unlocks_local',
  'local_cooking_state',
  'meta_sync',
];
const CATALOG_TABLES = ['recipes_local', 'catalog_index_local'];

async function seedEverything(db: FakeLocalDatabase): Promise<void> {
  const T = '2026-11-23T12:00:00.000Z';
  await db.execute(
    `INSERT INTO profile_local (id, name, onboarded_at, reminders) VALUES (1, 'Ana', ?, '{}')`,
    [T],
  );
  await db.execute(`INSERT INTO restrictions_local VALUES ('gluten', ?)`, [T]);
  await db.execute(`INSERT INTO candidates_local VALUES ('s-1', 'd-1', '{}')`);
  await db.execute(`INSERT INTO recipes_local VALUES ('d-1', ?, NULL, '{}', ?)`, [T, T]);
  await db.execute(`INSERT INTO local_cooking_state VALUES ('d-1', ?, 2)`, [T]);
  await db.execute(`INSERT INTO ratings_local VALUES ('r-1', 'd-1', '{}', '2026-11-23')`);
  await db.execute(`INSERT INTO unlocks_local VALUES ('badge', 'b-1', ?)`, [T]);
  await db.execute(`INSERT INTO meta_sync VALUES ('download_set_version', 'v1')`);
  await db.execute(`INSERT INTO catalog_index_local VALUES (1, '{}', ?)`, [T]);
  await db.execute(
    `INSERT INTO plans_local VALUES ('p-1', 'week', '2026-11-23', '2026-11-29', NULL)`,
  );
  await db.execute(
    `INSERT INTO routine_items_local VALUES ('i-1', 'p-1', 'd-1', '2026-11-24', 'planned')`,
  );
}

const count = (db: FakeLocalDatabase, table: string) =>
  db.rows<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)[0]?.n;

describe('account copy (#168)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  it('reports no account on a fresh install', async () => {
    expect(await hasAccountCopy(db)).toBe(false);
  });

  it('reports an account once the profile row exists', async () => {
    await seedEverything(db);

    expect(await hasAccountCopy(db)).toBe(true);
  });

  it('drops everything that belonged to the lost account and keeps the shared catalog', async () => {
    await seedEverything(db);

    await clearAccountCopy(db);

    for (const table of ACCOUNT_TABLES) expect([table, count(db, table)]).toEqual([table, 0]);
    for (const table of CATALOG_TABLES) expect([table, count(db, table)]).toEqual([table, 1]);
    expect(await hasAccountCopy(db)).toBe(false);
  });

  it('is idempotent', async () => {
    await clearAccountCopy(db);
    await expect(clearAccountCopy(db)).resolves.toBeUndefined();
  });
});
