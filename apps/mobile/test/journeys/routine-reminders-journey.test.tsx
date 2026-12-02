import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';
import type { MobileDependencies } from '../../src/app/composition';
import { routineItemsForReminders } from '../../src/app/composition/feature-ports';
import { createKitchenNews } from '../../src/app/composition/kitchen-news';
import { createSessionRecovery } from '../../src/app/composition/session-recovery';
import { clearAccountCopy } from '../../src/core/local-db/account-copy';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import type { components, operations } from '../../src/core/network/openapi.generated';
import { createDirectOnlineOperationEnqueuer } from '../../src/core/sync/direct-online-operation-enqueuer-adapter';
import {
  createReminderConfigReader,
  remindersProjectors,
} from '../../src/features/profile/data/reminder-config-reader';
import { createProfileRepository } from '../../src/features/profile/data/profile-repository';
import { createOnboardingRepository } from '../../src/features/profile/data/onboarding-repository';
import { createProgressRepository } from '../../src/features/progress/data/progress-repository';
import { createCandidatesReader } from '../../src/features/recipe/data/candidates-reader';
import { createCookingStateRepository } from '../../src/features/recipe/data/cooking-state-repository';
import { createRecipeRepository } from '../../src/features/recipe/data/recipe-repository';
import { createRecipeFeature } from '../../src/features/recipe/domain';
import { formatReminderSummary } from '../../src/features/reminders/domain/reminder-summary';
import { createSetReminders } from '../../src/features/reminders/domain/set-reminders';
import { createSyncReminders } from '../../src/features/reminders/domain/sync-reminders';
import { createRoutineCandidatesReader } from '../../src/features/routine/data/routine-candidates-reader';
import { createRoutineGateway } from '../../src/features/routine/data/routine-gateway';
import {
  createRoutineRepository,
  routineProjectors,
} from '../../src/features/routine/data/routine-repository';
import { createAddRoutineItem } from '../../src/features/routine/domain/add-routine-item';
import { createCreatePlan } from '../../src/features/routine/domain/create-plan';
import { createLoadCurrentPlan } from '../../src/features/routine/domain/load-current-plan';
import { toLocalIsoDate } from '../../src/features/routine/domain/plan-dates';
import { createRemoveRoutineItem } from '../../src/features/routine/domain/remove-routine-item';
import { createRescheduleRoutineItem } from '../../src/features/routine/domain/reschedule-routine-item';
import { seedCatalog } from '../progress/fixtures';
import { createFakeFetch, type RecordedRequest } from '../support/fake-fetch';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';
import { createFakeNotifier, type FakeNotifier } from '../support/fake-notifier';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

type Handler = Parameters<typeof createFakeFetch>[0][string];

// The real composition root opens SQLCipher and SecureStore, which only exist in the native build.
const mockCreateDependencies = jest.fn<Promise<MobileDependencies>, []>();
jest.mock('../../src/app/composition', () => ({
  createMobileDependencies: () => mockCreateDependencies(),
}));
// The native time picker has no Jest renderer; a plain View keeps its props for the test to drive.
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => createElement(View, props),
  };
});

type RoutinePlan = components['schemas']['RoutinePlan'];
type RoutineItem = components['schemas']['RoutineItem'];
type SyncResponse = operations['sendOperations']['responses'][200]['content']['application/json'];

const ITEMS_ROUTE = 'POST /v1/plans/{planId}/items';
const ITALIAN = '00000000-0000-4000-8000-0000000000a1';
const AGLIO = '50000000-0000-4000-8000-000000000001';
const CARBONARA = '50000000-0000-4000-8000-000000000002';

const CATALOG = {
  dishes: [
    { id: AGLIO, name: 'Spaghetti Aglio e Olio', cuisineId: ITALIAN, baseDishId: null },
    { id: CARBONARA, name: 'Spaghetti alla Carbonara', cuisineId: ITALIAN, baseDishId: AGLIO },
  ],
  cuisines: [{ id: ITALIAN, name: 'Italiana', continents: ['europa'], totalDishes: 2 }],
  badgeDefinitions: [],
};

/**
 * The Kitchen and the scheduler read the device clock (WeeklyPlanSection has no injected clock
 * in the route), so every date here is derived from the real clock instead of a fixed one: a
 * fixed "now" in the use cases would disagree with the strip about which day is "tomorrow".
 */
function localIsoInDays(days: number): string {
  const today = new Date();
  return toLocalIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
}

/** Local wall-clock instant `days` from today at `hours:minutes` (the reminder fire time). */
function localInstantInDays(days: number, hours: number, minutes: number): Date {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hours, minutes);
}

async function seedApprovedCandidates(db: FakeLocalDatabase): Promise<void> {
  // Two dishes approved on Discover (the onboarding → Discover leg is the Onda 1A journey's).
  for (const [index, dishId, name] of [
    [1, AGLIO, 'Spaghetti Aglio e Olio'],
    [2, CARBONARA, 'Spaghetti alla Carbonara'],
  ] as const) {
    const suggestionId = `70000000-0000-4000-8000-00000000000${index}`;
    await db.execute(
      'INSERT INTO candidates_local (suggestion_id, dish_id, data) VALUES (?, ?, ?)',
      [
        suggestionId,
        dishId,
        JSON.stringify({
          id: suggestionId,
          status: 'candidate',
          dish: {
            dishId,
            name,
            cuisineId: ITALIAN,
            prepTimeMinutes: 20,
            difficulty: 'easy',
            allergenState: 'verified',
          },
        }),
      ],
    );
  }
}

/**
 * Onda 1B routine & reminders journey (#128) with the real routine and reminders features over
 * a fake API and the in-memory database, wired as the composition root does; only the Android
 * notification layer is fake (ADR-009).
 */
function journeyDependencies(
  db: FakeLocalDatabase,
  notifier: FakeNotifier,
  requests: RecordedRequest[][],
  syncFailures: unknown[],
): MobileDependencies {
  let nextId = 0;
  const newId = () => `0192f0a0-0000-7000-8000-${String(++nextId).padStart(12, '0')}`;
  const now = () => new Date();

  // Echo the client ids back, as the API does for creations (Idempotency-Key = body id).
  const routes: Record<string, Handler> = {
    'POST /v1/plans': (request) => {
      const { id, period, startDate } = request.body as RoutinePlan;
      const plan: RoutinePlan = { id, period, startDate, items: [] };
      return { status: 201, body: plan };
    },
    [ITEMS_ROUTE]: (request) => {
      const { id, dishId, prepDate } = request.body as RoutineItem;
      const item: RoutineItem = { id, dishId, prepDate, status: 'planned' };
      return { status: 201, body: item };
    },
    'POST /v1/sync/operations': (request) => {
      const { operations } = request.body as { operations: { opId: string }[] };
      const reply: SyncResponse = {
        results: operations.map(({ opId }) => ({ opId, status: 'confirmed', repeated: false })),
        minPackageVersion: PACKAGE_VERSION,
      };
      return { status: 200, body: reply };
    },
  };
  // fake-fetch routes by exact path; every `/v1/plans/{planId}/items` shares one handler.
  const api = createFakeFetch(
    new Proxy(routes, {
      get: (target, key) =>
        typeof key === 'string' && /^POST \/v1\/plans\/[^/]+\/items$/.test(key)
          ? target[ITEMS_ROUTE]
          : target[key as string],
    }),
  );
  requests.push(api.requests);

  const http = createFetchHttpClient({
    baseUrl: 'http://api.test',
    fetch: api.fetch,
    tokenStore: createFakeTokenStore(tokenPair('1')),
    packageVersion: PACKAGE_VERSION,
    now,
  });
  const sessions = { requireSession: async () => undefined };
  const enqueuer = createDirectOnlineOperationEnqueuer({
    http,
    localDatabase: db,
    projectors: { ...remindersProjectors, ...routineProjectors },
    newOperationId: newId,
    now,
  });

  const routineRepository = createRoutineRepository(db);
  const reminderConfig = createReminderConfigReader(db);
  const readSettings = async () => {
    const { active, frequency, time } = await reminderConfig.read();
    return { active, frequency, time };
  };
  const syncReminders = createSyncReminders({
    config: reminderConfig,
    items: routineItemsForReminders(() => routineRepository.listPlansWithItems()),
    notifier,
    now,
    utcOffsetMinutes: (instant) => -instant.getTimezoneOffset(),
    // Collected, not thrown: sync runs detached (`void`), so a throw would never fail the test.
    onFailure: (error) => syncFailures.push(error),
  });
  const onRoutineChanged = (): void => {
    void syncReminders();
  };
  const gateway = createRoutineGateway({ http, sessions });
  const noPhotos = { getLocalUri: async () => null, ensureDownloaded: async () => undefined };

  const deps = {
    localDatabase: db,
    onboarding: createOnboardingRepository(db),
    profile: {
      readProfile: createProfileRepository(db).read,
      listCuisines: async () => [],
      savePreferences: async () => 'saved' as const,
      revokeRestriction: async () => ({ status: 'removed' as const }),
    },
    // An empty round: the Discover tab renders its "round over" state without network.
    suggestions: {
      loadSuggestions: async () => ({
        status: 'ready',
        cards: [],
        position: 1,
        total: 0,
        hasRestrictions: false,
      }),
      snapshot: () => ({ cards: [], position: 1, total: 0, hasRestrictions: false }),
      hasPendingDiscard: () => false,
      commitDiscard: async () => 'done',
      invalidate: () => undefined,
      version: () => 0,
      photoUri: async () => null,
    },
    recipe: createRecipeFeature({
      recipes: createRecipeRepository({ http, localDatabase: db, photos: noPhotos }),
      cooking: createCookingStateRepository(db),
      candidates: createCandidatesReader(db),
      now,
    }),
    routine: {
      createPlan: createCreatePlan({ gateway, store: routineRepository, newId, onRoutineChanged }),
      addItem: createAddRoutineItem({ gateway, store: routineRepository, newId, onRoutineChanged }),
      rescheduleItem: createRescheduleRoutineItem({ enqueuer, onRoutineChanged }),
      removeItem: createRemoveRoutineItem({ enqueuer, onRoutineChanged }),
      loadCurrentPlan: createLoadCurrentPlan({ store: routineRepository, now }),
      listPlans: () => routineRepository.listPlansWithItems(),
      listCandidates: createRoutineCandidatesReader(db),
    },
    progress: {
      snapshots: createProgressRepository(db),
      collection: createProgressRepository(db),
    },
    reminders: {
      sync: syncReminders,
      requestPermission: () => notifier.requestPermission(),
      hasPermission: () => notifier.hasPermission(),
      readSettings,
      readSummary: async () => formatReminderSummary(await readSettings()),
      save: createSetReminders({ enqueuer }),
      openSettings: () => undefined,
      onNotificationOpened: (listener: (url: string) => void) => notifier.onOpened(listener),
    },
    kitchenNews: createKitchenNews(),
    session: createSessionRecovery({
      markLost: async () => undefined,
      clearAccountCopy: () => clearAccountCopy(db),
      syncReminders: async () => undefined,
      resetMemory: () => undefined,
    }),
    syncInBackground: async () => undefined,
  };
  return deps as unknown as MobileDependencies;
}

describe('Onda 1B routine & reminders journey (#128, US06, US08, ADR-009)', () => {
  let db: FakeLocalDatabase;
  let notifier: FakeNotifier;
  let requests: RecordedRequest[][];
  let syncFailures: unknown[];

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
    await db.execute("INSERT INTO profile_local (id, onboarded_at) VALUES (1, '2026-11-23')");
    await seedCatalog(db, CATALOG as never);
    await seedApprovedCandidates(db);
    // Sheets read this once on mount; resolving it up front keeps their state updates inside act.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    notifier = createFakeNotifier();
    requests = [];
    syncFailures = [];
    mockCreateDependencies.mockImplementation(async () =>
      journeyDependencies(db, notifier, requests, syncFailures),
    );
  });

  afterEach(() => {
    db.close();
    jest.restoreAllMocks();
  });

  const press = async (name: string | RegExp) =>
    fireEvent.press(await screen.findByRole('button', { name }));
  const sent = (method: string, path: string) =>
    (requests[0] ?? []).filter(
      (request) => request.method === method && request.url.endsWith(path),
    );
  const reminderSwitch = () => screen.findByRole('switch', { name: 'Lembrar dos pratos do Plano' });

  it('create plan → schedule a dish → turn reminders on → tap → turn off', async () => {
    // A fortnight always contains the next two days, whatever weekday the suite runs on; a
    // week plan started on a Sunday would end the same day.
    const today = localIsoInDays(0);
    // "Na véspera" of a dish two days ahead fires tomorrow, so the reminder is always in the
    // future; one for tomorrow would fire today and could already be past.
    const prepDate = localIsoInDays(2);

    renderRouter('./app', { initialUrl: '/kitchen' });

    // Kitchen → Plano da semana: create a fortnight starting today (POST /v1/plans).
    await press('Criar plano');
    const sheet = () => within(screen.getByTestId('weekly-plan-sheet'));
    fireEvent.press(sheet().getByRole('tab', { name: 'Quinzena' }));
    fireEvent.press(sheet().getByRole('button', { name: 'Criar plano' }));
    expect(await screen.findByText('Plano criado')).toBeTruthy();
    expect(sent('POST', '/v1/plans').map((request) => request.body)).toEqual([
      expect.objectContaining({ period: 'fortnight', startDate: today }),
    ]);

    // Schedule an approved dish (POST /v1/plans/{planId}/items).
    fireEvent.press(await screen.findByTestId(`weekly-plan-day-${prepDate}`));
    await press('Adicionar prato');
    fireEvent.press(screen.getByTestId(`plan-candidate-${AGLIO}`));
    fireEvent.press(screen.getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByText(/^Adicionado/)).toBeTruthy();
    expect(sent('POST', '/items').map((request) => request.body)).toEqual([
      expect.objectContaining({ dishId: AGLIO, prepDate }),
    ]);
    // Reminders are still off: the routine change rescheduled nothing.
    expect(notifier.pending()).toEqual([]);

    // Perfil → Lembretes: turn on, grant the permission, "Na véspera" only, 08:15.
    fireEvent.press(screen.getByRole('tab', { name: 'Perfil' }));
    fireEvent.press(await screen.findByTestId('open-reminders'));
    fireEvent.press(await reminderSwitch());
    expect(await screen.findByText('Quando avisar')).toBeTruthy();
    fireEvent.press(screen.getByRole('checkbox', { name: 'Na véspera' }));
    fireEvent.press(screen.getByRole('checkbox', { name: 'No dia' }));
    fireEvent.press(screen.getByRole('button', { name: 'Horário, 09:00' }));
    act(() =>
      screen
        .getByTestId('reminders-time-picker')
        .props.onChange({ type: 'set' }, localInstantInDays(0, 8, 15)),
    );
    fireEvent.press(screen.getByTestId('reminders-save'));
    expect(await screen.findByText('Lembretes salvos.')).toBeTruthy();

    // reminders.set went through the OperationEnqueuer, then exactly one notification is pending.
    expect(
      sent('POST', '/v1/sync/operations').flatMap(
        (request) =>
          (request.body as { operations: { type: string; payload: unknown }[] }).operations,
      ),
    ).toEqual([
      expect.objectContaining({
        type: 'reminders.set',
        payload: expect.objectContaining({
          active: true,
          frequency: ['day_before'],
          time: '08:15',
        }),
      }),
    ]);
    expect(notifier.pending()).toEqual([
      {
        fireAt: localInstantInDays(1, 8, 15),
        title: 'Prato do Plano',
        body: 'Amanhã: Spaghetti Aglio e Olio',
      },
    ]);

    // Tapping the notification opens the Kitchen with the plan.
    act(() => notifier.tap('/(tabs)/kitchen'));
    expect(await screen.findByTestId(`weekly-plan-day-${prepDate}`)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Cozinha' })).toBeSelected();

    // Turning reminders off leaves zero pending notifications (A07).
    fireEvent.press(screen.getByRole('tab', { name: 'Perfil' }));
    fireEvent.press(await reminderSwitch());
    fireEvent.press(screen.getByTestId('reminders-save'));
    expect(await screen.findByText('Lembretes desligados.')).toBeTruthy();
    expect(notifier.pending()).toEqual([]);
    expect(syncFailures).toEqual([]);
  });
});
