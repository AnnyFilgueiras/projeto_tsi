import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { NetworkUnavailableError } from '../../src/core/network/http-errors';
import type { components } from '../../src/core/network/openapi.generated';
import { createDirectOnlineOperationEnqueuer } from '../../src/core/sync/direct-online-operation-enqueuer-adapter';
import {
  createDownloadSetSync,
  withDownloadSetFollowUp,
} from '../../src/core/sync/download-set-sync';
import type { LocalOperationProjectors } from '../../src/core/sync/local-operation-projector';
import {
  createReminderConfigReader,
  remindersProjectors,
} from '../../src/features/profile/data/reminder-config-reader';
import {
  createSyncReminders,
  type ReminderNotification,
  type ReminderNotifier,
} from '../../src/features/reminders/domain/sync-reminders';
import { completionUpdatesKitchenAndPlan } from '../../src/app/composition/feature-ports';
import { createProgressRepository } from '../../src/features/progress/data/progress-repository';
import { projectRatingRegistered } from '../../src/features/progress/data/rating-repository';
import { createRegisterRating } from '../../src/features/progress/domain/register-rating';
import { createCookingStateRepository } from '../../src/features/recipe/data/cooking-state-repository';
import { createRoutineItemCompletion } from '../../src/features/routine/data/routine-item-completion';
import { routineProjectors } from '../../src/features/routine/data/routine-repository';
import { createCandidateRemoval } from '../../src/features/suggestions/data/candidate-removal';
import { createFakeFetch, type FakeReply } from '../support/fake-fetch';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const DISH_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUISINE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PLAN_ID = 'pppppppp-pppp-4ppp-8ppp-pppppppppppp';
const ITEM_ID = 'iiiiiiii-iiii-4iii-8iii-iiiiiiiiiiii';

const CATALOG_INDEX = {
  dishes: [{ id: DISH_A, name: 'Moqueca', cuisineId: CUISINE, baseDishId: null }],
  cuisines: [{ id: CUISINE, name: 'Baiana', continents: ['america'], totalDishes: 1 }],
  badgeDefinitions: [],
};

type RemindersPayload = components['schemas']['RemindersPayload'];

const OLD_REMINDERS: RemindersPayload = {
  active: true,
  types: ['preparation'],
  frequency: ['on_day'],
  time: '08:00',
};

const NEW_REMINDERS: RemindersPayload = {
  active: true,
  types: ['preparation'],
  frequency: ['on_day'],
  time: '19:30',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function downloadSetBody(overrides: Record<string, unknown> = {}) {
  return {
    version: 'v1',
    generatedAt: NOW.toISOString(),
    minPackageVersion: '1.0.0',
    profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: OLD_REMINDERS },
    restrictions: [],
    pantry: [],
    utensils: [],
    plans: [
      {
        id: PLAN_ID,
        period: 'week',
        startDate: '2026-12-01',
        shoppingList: null,
        items: [{ id: ITEM_ID, dishId: DISH_A, prepDate: '2026-12-03', status: 'planned' }],
      },
    ],
    candidates: [],
    ratings: [],
    badgeAwards: [],
    evolutionUnlocks: [],
    catalogIndex: CATALOG_INDEX,
    restrictionTypes: [],
    recipesToDownload: [],
    ...overrides,
  };
}

function confirmedReply(opId: string): FakeReply {
  return {
    status: 200,
    body: {
      results: [{ opId, status: 'confirmed', repeated: false, unlocks: {} }],
      minPackageVersion: '1.0.0',
    },
  };
}

function createMemoryNotifier() {
  let scheduled: ReminderNotification[] = [];
  const notifier: ReminderNotifier = {
    hasPermission: async () => true,
    cancelAll: async () => {
      scheduled = [];
    },
    schedule: async (notification) => {
      scheduled.push(notification);
    },
  };
  return {
    notifier,
    scheduled: () => [...scheduled],
  };
}

describe('DownloadSetSync reconciliation with confirmed operations (ADR-008, P04, #169)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  function buildHarness(
    routes: Record<string, (req: { body: unknown }) => FakeReply | Promise<FakeReply>>,
    options: {
      readonly projectors?: LocalOperationProjectors;
      readonly onUpdated?: () => void | Promise<void>;
      readonly onBackgroundError?: (error: unknown) => void;
    } = {},
  ) {
    let opCounter = 0;
    const fake = createFakeFetch(routes);
    const http = createFetchHttpClient({
      baseUrl: 'http://api.test',
      fetch: fake.fetch,
      tokenStore: createFakeTokenStore(tokenPair('1')),
      packageVersion: PACKAGE_VERSION,
      now: () => NOW,
    });
    const downloadSet = createDownloadSetSync({
      http,
      localDatabase: db,
      ensurePhotos: async () => undefined,
      now: () => NOW,
      onUpdated: options.onUpdated,
      onBackgroundError: options.onBackgroundError,
    });
    const enqueuer = createDirectOnlineOperationEnqueuer({
      http,
      localDatabase: db,
      projectors: options.projectors ?? { ...remindersProjectors, ...routineProjectors },
      newOperationId: () => `0192f0a0-0000-7000-8000-00000000000${++opCounter}`,
      now: () => NOW,
      onConfirmed: ({ localCopy }) => {
        void downloadSet.scheduleFollowUp({ onlyIfInFlight: localCopy === 'updated' });
      },
    });
    return { fake, http, downloadSet, enqueuer };
  }

  const downloadSetRequests = (fake: ReturnType<typeof createFakeFetch>) =>
    fake.requests.filter((r) => r.url.includes('/v1/sync/download-set'));

  it('keeps an operation confirmed during an in-flight pull reflected locally via one follow-up pull', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;

    const { fake, downloadSet, enqueuer } = buildHarness({
      'GET /v1/sync/download-set': () => {
        pullCalls += 1;
        if (pullCalls === 1) return firstPullGate.promise;
        return {
          status: 200,
          body: downloadSetBody({
            version: 'v2',
            profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: NEW_REMINDERS },
          }),
        };
      },
      'POST /v1/sync/operations': (req) => {
        const body = req.body as { operations: { opId: string }[] };
        return confirmedReply(body.operations[0]!.opId);
      },
    });

    const firstPull = downloadSet.pull();

    const enqueueResult = await enqueuer.enqueue({
      type: 'reminders.set',
      payload: NEW_REMINDERS,
    });
    expect(enqueueResult.status).toBe('confirmed');

    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({
        version: 'v1',
        profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: OLD_REMINDERS },
      }),
    });

    await firstPull;
    await downloadSet.whenIdle();

    const reader = createReminderConfigReader(db);
    expect(await reader.read()).toEqual(NEW_REMINDERS);
    expect(downloadSetRequests(fake)).toHaveLength(2);
  });

  it('#183: a rating confirmed during an in-flight pull ends with the candidate gone and the plan item completed', async () => {
    const candidate = {
      id: 'ssssssss-ssss-4sss-8sss-ssssssssssss',
      status: 'candidate',
      dish: {
        dishId: DISH_A,
        name: 'Moqueca',
        cuisineId: CUISINE,
        prepTimeMinutes: 40,
        difficulty: 'medium',
        allergenState: 'verified',
      },
      missingIngredients: [],
      missingUtensils: [],
    };
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;
    const { downloadSet, enqueuer } = buildHarness(
      {
        'GET /v1/sync/download-set': () => {
          pullCalls += 1;
          if (pullCalls === 1) return firstPullGate.promise;
          // The server after the rating: candidate `cooked` (left out), item completed.
          return {
            status: 200,
            body: downloadSetBody({
              version: 'v2',
              plans: [
                {
                  id: PLAN_ID,
                  period: 'week',
                  startDate: '2026-12-01',
                  shoppingList: null,
                  items: [
                    { id: ITEM_ID, dishId: DISH_A, prepDate: '2026-12-01', status: 'completed' },
                  ],
                },
              ],
            }),
          };
        },
        'POST /v1/sync/operations': (req) => {
          const body = req.body as { operations: { opId: string }[] };
          return confirmedReply(body.operations[0]!.opId);
        },
      },
      { projectors: { 'rating.register': projectRatingRegistered } },
    );
    const items = createRoutineItemCompletion(db);
    const registerRating = createRegisterRating({
      enqueuer,
      progress: createProgressRepository(db),
      plannedItemToday: { find: async () => ITEM_ID },
      completionListener: completionUpdatesKitchenAndPlan({
        cooking: createCookingStateRepository(db),
        candidates: createCandidateRemoval(db),
        routineItems: items,
        onRoutineChanged: () => undefined,
      }),
    });

    const firstPull = downloadSet.pull();
    const result = await registerRating.execute({ dishId: DISH_A, stars: 4 });
    expect(result.status).toBe('saved');

    // The pull started before the rating answers with the old state.
    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({
        candidates: [candidate],
        plans: [
          {
            id: PLAN_ID,
            period: 'week',
            startDate: '2026-12-01',
            shoppingList: null,
            items: [{ id: ITEM_ID, dishId: DISH_A, prepDate: '2026-12-01', status: 'planned' }],
          },
        ],
      }),
    });
    await firstPull;
    await downloadSet.whenIdle();

    expect(db.rows('SELECT dish_id FROM candidates_local')).toEqual([]);
    expect(db.rows('SELECT id, status FROM routine_items_local')).toEqual([
      { id: ITEM_ID, status: 'completed' },
    ]);
    expect(pullCalls).toBe(2);
  });

  it('coalesces three operations confirmed during the same pull into exactly one follow-up pull', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;

    const { fake, downloadSet, enqueuer } = buildHarness({
      'GET /v1/sync/download-set': () => {
        pullCalls += 1;
        if (pullCalls === 1) return firstPullGate.promise;
        return {
          status: 200,
          body: downloadSetBody({
            version: 'v2',
            profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: NEW_REMINDERS },
          }),
        };
      },
      'POST /v1/sync/operations': (req) => {
        const body = req.body as { operations: { opId: string }[] };
        return confirmedReply(body.operations[0]!.opId);
      },
    });

    const firstPull = downloadSet.pull();

    await enqueuer.enqueue({
      type: 'reminders.set',
      payload: { ...NEW_REMINDERS, time: '18:00' },
    });
    await enqueuer.enqueue({
      type: 'reminders.set',
      payload: { ...NEW_REMINDERS, time: '19:00' },
    });
    await enqueuer.enqueue({
      type: 'reminders.set',
      payload: NEW_REMINDERS,
    });

    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({ version: 'v1' }),
    });

    await firstPull;
    await downloadSet.whenIdle();

    expect(downloadSetRequests(fake)).toHaveLength(2);
    expect(await createReminderConfigReader(db).read()).toEqual(NEW_REMINDERS);
  });

  it('chains another follow-up when a new operation confirms while the follow-up pull itself is in flight', async () => {
    const firstPullGate = deferred<FakeReply>();
    const secondPullGate = deferred<FakeReply>();
    const secondPullStarted = deferred<void>();
    let pullCalls = 0;

    const { fake, downloadSet, enqueuer } = buildHarness({
      'GET /v1/sync/download-set': () => {
        pullCalls += 1;
        if (pullCalls === 1) return firstPullGate.promise;
        if (pullCalls === 2) {
          secondPullStarted.resolve();
          return secondPullGate.promise;
        }
        return {
          status: 200,
          body: downloadSetBody({
            version: 'v3',
            profile: {
              name: 'Ana',
              culinaryPreferences: ['c1'],
              reminders: { ...NEW_REMINDERS, time: '21:00' },
            },
          }),
        };
      },
      'POST /v1/sync/operations': (req) => {
        const body = req.body as { operations: { opId: string }[] };
        return confirmedReply(body.operations[0]!.opId);
      },
    });

    const firstPull = downloadSet.pull();
    await enqueuer.enqueue({ type: 'reminders.set', payload: NEW_REMINDERS });
    firstPullGate.resolve({ status: 200, body: downloadSetBody({ version: 'v1' }) });
    await firstPull;

    await secondPullStarted.promise;
    await enqueuer.enqueue({
      type: 'reminders.set',
      payload: { ...NEW_REMINDERS, time: '21:00' },
    });
    secondPullGate.resolve({
      status: 200,
      body: downloadSetBody({
        version: 'v2',
        profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: NEW_REMINDERS },
      }),
    });

    await downloadSet.whenIdle();

    expect(downloadSetRequests(fake)).toHaveLength(3);
    expect(await createReminderConfigReader(db).read()).toEqual({
      ...NEW_REMINDERS,
      time: '21:00',
    });
  });

  it('does not trigger a pull when an operation confirms while no pull is in flight', async () => {
    const { fake, downloadSet, enqueuer } = buildHarness({
      'POST /v1/sync/operations': (req) => {
        const body = req.body as { operations: { opId: string }[] };
        return confirmedReply(body.operations[0]!.opId);
      },
    });

    const result = await enqueuer.enqueue({
      type: 'reminders.set',
      payload: NEW_REMINDERS,
    });
    await downloadSet.whenIdle();

    expect(result).toMatchObject({ status: 'confirmed', localCopy: 'updated' });
    expect(downloadSetRequests(fake)).toHaveLength(0);
  });

  it('triggers a pull that heals the local copy when an operation returns localCopy: stale', async () => {
    const { fake, downloadSet, enqueuer } = buildHarness(
      {
        'GET /v1/sync/download-set': () => ({
          status: 200,
          body: downloadSetBody({
            version: 'v2',
            profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: NEW_REMINDERS },
          }),
        }),
        'POST /v1/sync/operations': (req) => {
          const body = req.body as { operations: { opId: string }[] };
          return confirmedReply(body.operations[0]!.opId);
        },
      },
      {
        projectors: {
          'reminders.set': async () => {
            throw new Error('disk full');
          },
        },
      },
    );

    const result = await enqueuer.enqueue({
      type: 'reminders.set',
      payload: NEW_REMINDERS,
    });
    expect(result).toMatchObject({ status: 'confirmed', localCopy: 'stale' });

    await downloadSet.whenIdle();

    expect(downloadSetRequests(fake)).toHaveLength(1);
    expect(await createReminderConfigReader(db).read()).toEqual(NEW_REMINDERS);
  });

  it('swallows follow-up pull failures without reverting the local projection', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;
    const backgroundErrors: unknown[] = [];

    const { downloadSet, enqueuer } = buildHarness(
      {
        'GET /v1/sync/download-set': () => {
          pullCalls += 1;
          if (pullCalls === 1) return firstPullGate.promise;
          throw new TypeError('Network request failed');
        },
        'POST /v1/sync/operations': (req) => {
          const body = req.body as { operations: { opId: string }[] };
          return confirmedReply(body.operations[0]!.opId);
        },
      },
      {
        onBackgroundError: (error) => backgroundErrors.push(error),
      },
    );

    const firstPull = downloadSet.pull();
    const result = await enqueuer.enqueue({
      type: 'reminders.set',
      payload: NEW_REMINDERS,
    });
    expect(result).toMatchObject({ status: 'confirmed', localCopy: 'updated' });

    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({
        version: 'v1',
        profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: OLD_REMINDERS },
      }),
    });

    await firstPull;
    await expect(downloadSet.whenIdle()).resolves.toBeUndefined();

    expect(backgroundErrors).toHaveLength(1);
    expect(backgroundErrors[0]).toBeInstanceOf(NetworkUnavailableError);
    // Skipping the superseded layer-1 write kept the projector's value intact despite pull #2 failing.
    expect(await createReminderConfigReader(db).read()).toEqual(NEW_REMINDERS);
  });

  it('ADR-009: keeps reminders scheduled with the new settings when saved during a slow pull', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;
    const { notifier, scheduled } = createMemoryNotifier();

    const syncReminders = createSyncReminders({
      config: createReminderConfigReader(db),
      items: {
        list: async () =>
          db
            .rows<{ id: string; prep_date: string; status: 'planned' | 'completed' }>(
              'SELECT id, prep_date, status FROM routine_items_local',
            )
            .map((row) => ({
              itemId: row.id,
              dishName: 'Moqueca',
              prepDate: row.prep_date,
              status: row.status,
            })),
      },
      notifier,
      now: () => NOW,
      utcOffsetMinutes: () => 0,
      onFailure: (error) => {
        throw error;
      },
    });

    const { downloadSet, enqueuer } = buildHarness(
      {
        'GET /v1/sync/download-set': () => {
          pullCalls += 1;
          if (pullCalls === 1) return firstPullGate.promise;
          return {
            status: 200,
            body: downloadSetBody({
              version: 'v2',
              profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: NEW_REMINDERS },
            }),
          };
        },
        'POST /v1/sync/operations': (req) => {
          const body = req.body as { operations: { opId: string }[] };
          return confirmedReply(body.operations[0]!.opId);
        },
      },
      {
        onUpdated: async () => {
          await syncReminders();
        },
      },
    );

    const firstPull = downloadSet.pull();
    await enqueuer.enqueue({ type: 'reminders.set', payload: NEW_REMINDERS });
    await syncReminders();

    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({
        version: 'v1',
        profile: { name: 'Ana', culinaryPreferences: ['c1'], reminders: OLD_REMINDERS },
      }),
    });

    await firstPull;
    await downloadSet.whenIdle();

    expect(scheduled()).toHaveLength(1);
    expect(scheduled()[0]?.fireAt.toISOString()).toBe('2026-12-03T19:30:00.000Z');
  });

  it('ADR-009: reschedules reminders when a routine item changes during a slow pull', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;
    const { notifier, scheduled } = createMemoryNotifier();

    await db.execute(
      `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list)
       VALUES (?, 'week', '2026-12-01', '2026-12-07', NULL)`,
      [PLAN_ID],
    );
    await db.execute(
      `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status)
       VALUES (?, ?, ?, '2026-12-03', 'planned')`,
      [ITEM_ID, PLAN_ID, DISH_A],
    );

    const syncReminders = createSyncReminders({
      config: createReminderConfigReader(db),
      items: {
        list: async () =>
          db
            .rows<{ id: string; prep_date: string; status: 'planned' | 'completed' }>(
              'SELECT id, prep_date, status FROM routine_items_local',
            )
            .map((row) => ({
              itemId: row.id,
              dishName: 'Moqueca',
              prepDate: row.prep_date,
              status: row.status,
            })),
      },
      notifier,
      now: () => NOW,
      utcOffsetMinutes: () => 0,
      onFailure: (error) => {
        throw error;
      },
    });

    const { downloadSet, enqueuer } = buildHarness(
      {
        'GET /v1/sync/download-set': () => {
          pullCalls += 1;
          if (pullCalls === 1) return firstPullGate.promise;
          return {
            status: 200,
            body: downloadSetBody({
              version: 'v2',
              plans: [
                {
                  id: PLAN_ID,
                  period: 'week',
                  startDate: '2026-12-01',
                  shoppingList: null,
                  items: [
                    { id: ITEM_ID, dishId: DISH_A, prepDate: '2026-12-05', status: 'planned' },
                  ],
                },
              ],
            }),
          };
        },
        'POST /v1/sync/operations': (req) => {
          const body = req.body as { operations: { opId: string }[] };
          return confirmedReply(body.operations[0]!.opId);
        },
      },
      {
        onUpdated: async () => {
          await syncReminders();
        },
      },
    );

    const firstPull = downloadSet.pull();
    await enqueuer.enqueue({
      type: 'item.reschedule',
      payload: { itemId: ITEM_ID, newDate: '2026-12-05' },
    });

    firstPullGate.resolve({
      status: 200,
      body: downloadSetBody({ version: 'v1' }),
    });

    await firstPull;
    await downloadSet.whenIdle();

    expect(scheduled()).toHaveLength(1);
    expect(scheduled()[0]?.fireAt.toISOString()).toBe('2026-12-05T08:00:00.000Z');
  });

  it('chains a follow-up pull when a direct HTTP mutation (outside OperationEnqueuer) succeeds during a pull', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;

    const { fake, http, downloadSet } = buildHarness({
      'GET /v1/sync/download-set': () => {
        pullCalls += 1;
        if (pullCalls === 1) return firstPullGate.promise;
        return {
          status: 200,
          body: downloadSetBody({
            version: 'v2',
            profile: { name: 'Ana', culinaryPreferences: ['c1', 'c2'], reminders: OLD_REMINDERS },
          }),
        };
      },
      'PUT /v1/profile/preferences': () => ({ status: 204 }),
    });

    const wrappedHttp = withDownloadSetFollowUp(http, downloadSet);

    // Idle mutation: no pull should be triggered.
    await wrappedHttp.call('updateCulinaryPreferences', { body: { cuisineIds: ['c1'] } });
    await downloadSet.whenIdle();
    expect(downloadSetRequests(fake)).toHaveLength(0);

    // Mutation while pull #1 is in flight: chains exactly one follow-up pull.
    const firstPull = downloadSet.pull();
    await wrappedHttp.call('updateCulinaryPreferences', { body: { cuisineIds: ['c1', 'c2'] } });
    firstPullGate.resolve({ status: 200, body: downloadSetBody({ version: 'v1' }) });

    await firstPull;
    await downloadSet.whenIdle();

    expect(downloadSetRequests(fake)).toHaveLength(2);
    expect(db.rows('SELECT culinary_preferences FROM profile_local')).toEqual([
      { culinary_preferences: '["c1","c2"]' },
    ]);
  });

  it('does not trigger follow-up from HTTP decorator on reads or rejected sendOperations', async () => {
    const firstPullGate = deferred<FakeReply>();
    let pullCalls = 0;

    const { fake, http, downloadSet } = buildHarness({
      'GET /v1/sync/download-set': () => {
        pullCalls += 1;
        if (pullCalls === 1) return firstPullGate.promise;
        return { status: 200, body: downloadSetBody({ version: 'v2' }) };
      },
      'GET /v1/suggestions': () => ({ status: 200, body: { suggestions: [] } }),
      'POST /v1/sync/operations': () => ({
        status: 200,
        body: {
          results: [
            {
              opId: '0192f0a0-0000-7000-8000-000000000099',
              status: 'rejected',
              repeated: false,
              error: { type: 'business-rule', title: 'Rejected', status: 422 },
            },
          ],
          minPackageVersion: '1.0.0',
        },
      }),
    });

    const wrappedHttp = withDownloadSetFollowUp(http, downloadSet);

    const firstPull = downloadSet.pull();
    await wrappedHttp.call('getSuggestions', {});
    await wrappedHttp.call('sendOperations', {
      body: {
        operations: [
          {
            opId: '0192f0a0-0000-7000-8000-000000000099',
            type: 'reminders.set',
            createdAt: NOW.toISOString(),
            payload: NEW_REMINDERS,
          },
        ],
      },
    });
    firstPullGate.resolve({ status: 200, body: downloadSetBody({ version: 'v1' }) });

    await firstPull;
    await downloadSet.whenIdle();

    expect(downloadSetRequests(fake)).toHaveLength(1);
  });
});
