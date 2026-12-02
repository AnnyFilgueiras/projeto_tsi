import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createRoutineItemCompletion } from '../../src/features/routine/data/routine-item-completion';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';

const PLAN = '0192f0a0-0000-7000-8000-000000000001';
// One item per dish per plan (as on the server): a second plan holds the dish's second item.
const PLAN_2 = '0192f0a0-0000-7000-8000-000000000002';
const DISH = '0192f0a0-0000-7000-8000-0000000000d1';
const OTHER_DISH = '0192f0a0-0000-7000-8000-0000000000d2';
const TODAY = '2026-12-02';

describe('RoutineItemCompletion (UC10 FA2, #183)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
    await db.execute(
      `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list)
       VALUES (?, 'week', '2026-11-29', '2026-12-05', NULL), (?, 'week', '2026-11-29', '2026-12-05', NULL)`,
      [PLAN, PLAN_2],
    );
  });

  afterEach(() => db.close());

  async function addItem(
    id: string,
    dishId: string,
    prepDate: string,
    status = 'planned',
    planId = PLAN,
  ) {
    await db.execute(
      `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status)
       VALUES (?, ?, ?, ?, ?)`,
      [id, planId, dishId, prepDate, status],
    );
  }

  const statuses = () =>
    db.rows<{ id: string; status: string }>(
      'SELECT id, status FROM routine_items_local ORDER BY id',
    );

  it("finds the dish's planned item for the given day", async () => {
    await addItem('item-b', DISH, TODAY);
    await addItem('item-c', DISH, '2026-12-03', 'planned', PLAN_2);
    await addItem('item-d', OTHER_DISH, TODAY);

    await expect(createRoutineItemCompletion(db).findPlanned(DISH, TODAY)).resolves.toBe('item-b');
  });

  it('picks the first by id when the dish is planned twice that day (decision 4)', async () => {
    await addItem('item-b', DISH, TODAY);
    await addItem('item-a', DISH, TODAY, 'planned', PLAN_2);

    await expect(createRoutineItemCompletion(db).findPlanned(DISH, TODAY)).resolves.toBe('item-a');
  });

  it('ignores completed items and other days (RN12)', async () => {
    await addItem('item-a', DISH, TODAY, 'completed');
    await addItem('item-b', DISH, '2026-12-01', 'planned', PLAN_2);

    await expect(createRoutineItemCompletion(db).findPlanned(DISH, TODAY)).resolves.toBeNull();
  });

  it('marks only the given item as completed', async () => {
    await addItem('item-a', DISH, TODAY);
    await addItem('item-b', OTHER_DISH, TODAY);

    await createRoutineItemCompletion(db).complete('item-a');

    expect(statuses()).toEqual([
      { id: 'item-a', status: 'completed' },
      { id: 'item-b', status: 'planned' },
    ]);
  });
});
