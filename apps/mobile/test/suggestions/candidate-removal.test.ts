import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createCandidateRemoval } from '../../src/features/suggestions/data/candidate-removal';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';

const DISH = '0192f0a0-0000-7000-8000-0000000000d1';
const OTHER_DISH = '0192f0a0-0000-7000-8000-0000000000d2';

describe('CandidateRemoval (RN11, #183)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  it('removes the candidate of a cooked dish and keeps the others', async () => {
    for (const [suggestionId, dishId] of [
      ['suggestion-1', DISH],
      ['suggestion-2', OTHER_DISH],
    ] as const) {
      await db.execute(
        'INSERT INTO candidates_local (suggestion_id, dish_id, data) VALUES (?, ?, ?)',
        [suggestionId, dishId, '{}'],
      );
    }

    await createCandidateRemoval(db).removeByDish(DISH);

    expect(db.rows('SELECT dish_id FROM candidates_local')).toEqual([{ dish_id: OTHER_DISH }]);
  });
});
