import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { createSessionGate } from '../../src/core/network/session';
import { createDirectOnlineOperationEnqueuer } from '../../src/core/sync/direct-online-operation-enqueuer-adapter';
import { createRoutineGateway } from '../../src/features/routine/data/routine-gateway';
import {
  createRoutineRepository,
  routineProjectors,
} from '../../src/features/routine/data/routine-repository';
import { createAddRoutineItem } from '../../src/features/routine/domain/add-routine-item';
import { createCreatePlan } from '../../src/features/routine/domain/create-plan';
import { createLoadCurrentPlan } from '../../src/features/routine/domain/load-current-plan';
import { createRemoveRoutineItem } from '../../src/features/routine/domain/remove-routine-item';
import { createRescheduleRoutineItem } from '../../src/features/routine/domain/reschedule-routine-item';
import { createFakeFetch, type FakeReply } from '../support/fake-fetch';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const DISH_1 = '11111111-1111-4111-8111-111111111111';
const DISH_2 = '22222222-2222-4222-8222-222222222222';
const PLAN_1 = 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const ITEM_1 = 'bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb';

describe('Routine use cases and local projectors (UC05, RN12, A1, A8, P04, ADR-008 Stage 1)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  function buildHarness(routes: Record<string, () => FakeReply>, idSequence?: string[]) {
    const fake = createFakeFetch(routes);
    const tokenStore = createFakeTokenStore(tokenPair('1'));
    const http = createFetchHttpClient({
      baseUrl: 'http://api.test',
      fetch: fake.fetch,
      tokenStore,
      packageVersion: PACKAGE_VERSION,
      now: () => NOW,
    });
    const sessions = createSessionGate({
      http,
      tokens: tokenStore,
      hasAccountCopy: async () => true,
      recover: async () => undefined,
      onSessionLost: () => undefined,
    });
    const store = createRoutineRepository(db);
    const gateway = createRoutineGateway({ http, sessions });

    let nextIndex = 0;
    const newId = () => {
      const value =
        idSequence?.[nextIndex] ?? `00000000-0000-7000-8000-00000000000${nextIndex + 1}`;
      nextIndex += 1;
      return value;
    };

    const enqueuer = createDirectOnlineOperationEnqueuer({
      http,
      localDatabase: db,
      projectors: { ...routineProjectors },
      newOperationId: newId,
      now: () => NOW,
    });

    const onRoutineChanged = jest.fn<void, []>();

    return {
      fake,
      store,
      onRoutineChanged,
      createPlan: createCreatePlan({ gateway, store, newId, onRoutineChanged }),
      addItem: createAddRoutineItem({ gateway, store, newId, onRoutineChanged }),
      rescheduleItem: createRescheduleRoutineItem({ enqueuer, onRoutineChanged }),
      removeItem: createRemoveRoutineItem({ enqueuer, onRoutineChanged }),
      loadCurrentPlan: (date: Date) => createLoadCurrentPlan({ store, now: () => date })(),
    };
  }

  it('UC05: CreatePlan and AddRoutineItem persist locally and notify onRoutineChanged once on 201', async () => {
    const { fake, createPlan, addItem, onRoutineChanged } = buildHarness(
      {
        'POST /v1/plans': () => ({
          status: 201,
          body: {
            id: PLAN_1,
            period: 'week',
            startDate: '2026-11-29',
            items: [],
            shoppingList: null,
          },
        }),
        [`POST /v1/plans/${PLAN_1}/items`]: () => ({
          status: 201,
          body: {
            id: ITEM_1,
            dishId: DISH_1,
            prepDate: '2026-12-01',
            status: 'planned',
          },
        }),
      },
      [PLAN_1, 'cccccccc-cccc-7ccc-8ccc-cccccccccccc', ITEM_1],
    );

    const planOutcome = await createPlan({ period: 'week', startDate: '2026-11-29' });
    expect(planOutcome).toEqual({
      status: 'created',
      plan: {
        id: PLAN_1,
        period: 'week',
        startDate: '2026-11-29',
        endDate: '2026-12-05',
        items: [],
      },
    });
    expect(fake.requests[0]?.headers['Idempotency-Key']).toBe(
      'cccccccc-cccc-7ccc-8ccc-cccccccccccc',
    );
    expect(db.rows('SELECT id, period, start_date, end_date FROM plans_local')).toEqual([
      { id: PLAN_1, period: 'week', start_date: '2026-11-29', end_date: '2026-12-05' },
    ]);
    expect(onRoutineChanged).toHaveBeenCalledTimes(1);

    const itemOutcome = await addItem({
      planId: PLAN_1,
      dishId: DISH_1,
      prepDate: '2026-12-01',
    });
    expect(itemOutcome).toEqual({
      status: 'added',
      item: { id: ITEM_1, dishId: DISH_1, prepDate: '2026-12-01', status: 'planned' },
    });
    expect(fake.requests[1]?.headers['Idempotency-Key']).toBe(ITEM_1);
    expect(
      db.rows('SELECT id, plan_id, dish_id, prep_date, status FROM routine_items_local'),
    ).toEqual([
      { id: ITEM_1, plan_id: PLAN_1, dish_id: DISH_1, prep_date: '2026-12-01', status: 'planned' },
    ]);
    expect(onRoutineChanged).toHaveBeenCalledTimes(2);
  });

  it('ADR-008 Stage 1: CreatePlan and AddRoutineItem leave local copy untouched and return typed errors on 422 and offline', async () => {
    let planAttempt = 0;
    const { fake, createPlan, addItem, onRoutineChanged } = buildHarness(
      {
        'POST /v1/plans': () => {
          planAttempt += 1;
          if (planAttempt === 1) {
            return {
              status: 422,
              body: { type: 'business-rule', title: 'Período sobreposto', status: 422 },
            };
          }
          if (planAttempt === 2) {
            throw new TypeError('Network request failed');
          }
          return {
            status: 201,
            body: {
              id: PLAN_1,
              period: 'week',
              startDate: '2026-11-29',
              items: [],
              shoppingList: null,
            },
          };
        },
        [`POST /v1/plans/${PLAN_1}/items`]: () => ({
          status: 422,
          body: { type: 'business-rule', title: 'Prato não é candidato', status: 422 },
        }),
      },
      [
        'dddddddd-dddd-7ddd-8ddd-dddddddddddd',
        'eeeeeeee-eeee-7eee-8eee-eeeeeeeeeeee',
        PLAN_1,
        'ffffffff-ffff-7fff-8fff-ffffffffffff',
        ITEM_1,
      ],
    );

    const rejected = await createPlan({ period: 'week', startDate: '2026-11-29' });
    expect(rejected).toMatchObject({
      status: 'rejected',
      problem: { type: 'business-rule', status: 422 },
    });
    expect(db.rows('SELECT * FROM plans_local')).toEqual([]);
    expect(onRoutineChanged).not.toHaveBeenCalled();

    const offline = await createPlan({ period: 'week', startDate: '2026-11-29' });
    expect(offline.status).toBe('offline');
    expect(db.rows('SELECT * FROM plans_local')).toEqual([]);
    expect(onRoutineChanged).not.toHaveBeenCalled();

    // Retry reuses the same planId and Idempotency-Key.
    if (offline.status !== 'offline') throw new Error('Expected offline result');
    const retried = await createPlan({
      period: 'week',
      startDate: '2026-11-29',
      retry: offline.retry,
    });
    expect(retried.status).toBe('created');
    expect(fake.requests[2]?.headers['Idempotency-Key']).toBe(offline.retry.idempotencyKey);
    expect(onRoutineChanged).toHaveBeenCalledTimes(1);

    const rejectedItem = await addItem({
      planId: PLAN_1,
      dishId: DISH_1,
      prepDate: '2026-12-01',
    });
    expect(rejectedItem).toMatchObject({
      status: 'rejected',
      problem: { type: 'business-rule', status: 422 },
    });
    expect(db.rows('SELECT * FROM routine_items_local')).toEqual([]);
    expect(onRoutineChanged).toHaveBeenCalledTimes(1);
  });

  it('RN12 / P04: RescheduleRoutineItem and RemoveRoutineItem enqueue operations and mutate local copy only after confirmed', async () => {
    await db.execute(
      `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list)
       VALUES (?, 'week', '2026-11-29', '2026-12-05', NULL)`,
      [PLAN_1],
    );
    await db.execute(
      `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status)
       VALUES (?, ?, ?, '2026-11-30', 'planned')`,
      [ITEM_1, PLAN_1, DISH_1],
    );

    let syncCall = 0;
    const { fake, rescheduleItem, removeItem, onRoutineChanged } = buildHarness({
      'POST /v1/sync/operations': () => {
        syncCall += 1;
        const body = fake.requests[fake.requests.length - 1]?.body as {
          operations: { opId: string }[];
        };
        const opId = body.operations[0]!.opId;
        if (syncCall === 1) {
          throw new TypeError('Network request failed');
        }
        if (syncCall === 2) {
          return {
            status: 200,
            body: {
              results: [
                {
                  opId,
                  status: 'rejected',
                  repeated: false,
                  error: { type: 'business-rule', title: 'Data fora do período', status: 422 },
                },
              ],
              minPackageVersion: PACKAGE_VERSION,
            },
          };
        }
        return {
          status: 200,
          body: {
            results: [{ opId, status: 'confirmed', repeated: false }],
            minPackageVersion: PACKAGE_VERSION,
          },
        };
      },
    });

    // Offline -> local prep_date unchanged, onRoutineChanged not called.
    const offline = await rescheduleItem({ itemId: ITEM_1, newDate: '2026-12-03' });
    expect(offline.status).toBe('offline');
    expect(db.rows('SELECT prep_date FROM routine_items_local WHERE id = ?', [ITEM_1])).toEqual([
      { prep_date: '2026-11-30' },
    ]);
    expect(onRoutineChanged).not.toHaveBeenCalled();

    // Rejected -> local prep_date unchanged, onRoutineChanged not called.
    const rejected = await rescheduleItem({ itemId: ITEM_1, newDate: '2026-12-20' });
    expect(rejected).toMatchObject({
      status: 'rejected',
      problem: { type: 'business-rule', status: 422 },
    });
    expect(db.rows('SELECT prep_date FROM routine_items_local WHERE id = ?', [ITEM_1])).toEqual([
      { prep_date: '2026-11-30' },
    ]);
    expect(onRoutineChanged).not.toHaveBeenCalled();

    // Confirmed reschedule -> updates local prep_date and notifies once.
    const confirmedReschedule = await rescheduleItem({ itemId: ITEM_1, newDate: '2026-12-03' });
    expect(confirmedReschedule).toEqual({ status: 'rescheduled' });
    expect(fake.requests[2]?.body).toMatchObject({
      operations: [{ type: 'item.reschedule', payload: { itemId: ITEM_1, newDate: '2026-12-03' } }],
    });
    expect(db.rows('SELECT prep_date FROM routine_items_local WHERE id = ?', [ITEM_1])).toEqual([
      { prep_date: '2026-12-03' },
    ]);
    expect(onRoutineChanged).toHaveBeenCalledTimes(1);

    // Confirmed remove -> deletes local row and notifies once.
    const confirmedRemove = await removeItem({ itemId: ITEM_1 });
    expect(confirmedRemove).toEqual({ status: 'removed' });
    expect(fake.requests[3]?.body).toMatchObject({
      operations: [{ type: 'item.remove', payload: { itemId: ITEM_1 } }],
    });
    expect(db.rows('SELECT * FROM routine_items_local')).toEqual([]);
    expect(onRoutineChanged).toHaveBeenCalledTimes(2);
  });

  it('UC05 / A1: LoadCurrentPlan picks ongoing plan, falls back to earliest future plan, returns null when none, and resolves dishName', async () => {
    await db.execute(
      `INSERT INTO catalog_index_local (id, data, generated_at)
       VALUES (1, ?, '2026-11-29T00:00:00.000Z')`,
      [
        JSON.stringify({
          dishes: [{ id: DISH_1, name: 'Pad Thai' }],
          cuisines: [],
          badgeDefinitions: [],
        }),
      ],
    );
    await db.execute(
      `INSERT INTO recipes_local (dish_id, updated_at, photo_hash, data, downloaded_at)
       VALUES (?, '2026-11-29T00:00:00.000Z', NULL, ?, '2026-11-29T00:00:00.000Z')`,
      [DISH_2, JSON.stringify({ dishId: DISH_2, name: 'Moqueca' })],
    );

    const { loadCurrentPlan } = buildHarness({});

    // Case 1: no plans -> null.
    expect(await loadCurrentPlan(new Date(2026, 10, 29, 10, 0))).toBeNull();

    // Insert a past plan, an ongoing plan (2026-11-29..2026-12-05), and a future plan (2026-12-06..2026-12-19).
    await db.execute(
      `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list) VALUES
         ('plan-past', 'week', '2026-11-10', '2026-11-16', NULL),
         ('plan-now', 'week', '2026-11-29', '2026-12-05', NULL),
         ('plan-next', 'fortnight', '2026-12-06', '2026-12-19', NULL)`,
    );
    await db.execute(
      `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status) VALUES
         ('item-2', 'plan-now', ?, '2026-12-04', 'planned'),
         ('item-1', 'plan-now', ?, '2026-11-30', 'planned')`,
      [DISH_2, DISH_1],
    );

    // Case 2: today inside plan-now -> returns plan-now with sorted items & resolved dishNames.
    const ongoing = await loadCurrentPlan(new Date(2026, 10, 29, 10, 0));
    expect(ongoing).toEqual({
      id: 'plan-now',
      period: 'week',
      startDate: '2026-11-29',
      endDate: '2026-12-05',
      items: [
        {
          id: 'item-1',
          planId: 'plan-now',
          dishId: DISH_1,
          dishName: 'Pad Thai',
          prepDate: '2026-11-30',
          status: 'planned',
        },
        {
          id: 'item-2',
          planId: 'plan-now',
          dishId: DISH_2,
          dishName: 'Moqueca',
          prepDate: '2026-12-04',
          status: 'planned',
        },
      ],
    });

    // Case 3: only future plan matches (e.g. local date 2026-11-20 is after plan-past and before plan-now).
    const future = await loadCurrentPlan(new Date(2026, 10, 20, 10, 0));
    expect(future?.id).toBe('plan-now');

    // Case 4: local date after all plans (2026-12-25) -> null.
    expect(await loadCurrentPlan(new Date(2026, 11, 25, 10, 0))).toBeNull();
  });
});
