import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { createRoutineCandidatesReader } from '../../src/features/routine/data/routine-candidates-reader';
import { createRoutineGateway } from '../../src/features/routine/data/routine-gateway';
import { createRoutineRepository } from '../../src/features/routine/data/routine-repository';
import { createCreatePlan } from '../../src/features/routine/domain/create-plan';
import { createLoadCurrentPlan } from '../../src/features/routine/domain/load-current-plan';
import type {
  PlanCandidate,
  RoutineItemView,
  RoutinePlanView,
} from '../../src/features/routine/domain/routine-types';
import {
  type WeeklyPlanRoutinePort,
  WeeklyPlanSection,
} from '../../src/features/routine/ui/WeeklyPlanSection';
import { createFakeFetch, neverResponds } from '../support/fake-fetch';
import { createFakeLocalDatabase } from '../support/fake-local-database';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

// Fixed reference date matching docs/fase3/ux-onda1b.md (Monday, 30/11/2026).
const FIXED_NOW = () => new Date(2026, 10, 30, 10, 0, 0);
const TODAY = '2026-11-30';
const TOMORROW = '2026-12-01';

const DISH_PAD_THAI = '11111111-1111-4111-8111-111111111111';
const DISH_GUACA = '22222222-2222-4222-8222-222222222222';
const DISH_RATATOUILLE = '33333333-3333-4333-8333-333333333333';

function makeCandidate(overrides: Partial<PlanCandidate> = {}): PlanCandidate {
  return {
    dishId: DISH_RATATOUILLE,
    name: 'Ratatouille Provençal',
    photoUri: null,
    ...overrides,
  };
}

function makeItem(overrides: Partial<RoutineItemView> = {}): RoutineItemView {
  return {
    id: 'item-1',
    planId: 'plan-1',
    dishId: DISH_PAD_THAI,
    dishName: 'Pad Thai de Camarão',
    prepDate: TODAY,
    status: 'planned',
    photoUri: null,
    ...overrides,
  };
}

function makePlan(overrides: Partial<RoutinePlanView> = {}): RoutinePlanView {
  return {
    id: 'plan-1',
    period: 'week',
    startDate: TODAY,
    endDate: '2026-12-06',
    items: [],
    ...overrides,
  };
}

function createFakeRoutine(overrides: Partial<WeeklyPlanRoutinePort> = {}): WeeklyPlanRoutinePort {
  return {
    loadCurrentPlan: jest.fn(async () => null),
    listCandidates: jest.fn(async () => []),
    createPlan: jest.fn(async ({ period, startDate }) => ({
      status: 'created' as const,
      plan: makePlan({
        period,
        startDate,
        endDate: period === 'week' ? '2026-12-06' : '2026-12-13',
      }),
    })),
    addItem: jest.fn(async ({ dishId, prepDate }) => ({
      status: 'added' as const,
      item: { id: 'item-new', dishId, prepDate, status: 'planned' as const },
    })),
    rescheduleItem: jest.fn(async () => ({ status: 'rescheduled' as const })),
    removeItem: jest.fn(async () => ({ status: 'removed' as const })),
    ...overrides,
  };
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

afterAll(async () => {
  // Let pending focusAccessibility return-focus timers (80 ms) drain before Jest tears down.
  await new Promise((resolve) => setTimeout(resolve, 120));
});

describe('WeeklyPlanSection (MVP-05F, UX-03 §1, RN12)', () => {
  it('reads plans and candidates from FakeLocalDatabase, highlights today, and respects hideEmptyInvite', async () => {
    const db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);

    const photos = { getLocalUri: jest.fn(async (hash: string) => `file:///photos/${hash}.webp`) };
    const repo = createRoutineRepository(db, photos);
    const loadCurrentPlan = createLoadCurrentPlan({ store: repo, now: FIXED_NOW });
    const listCandidates = createRoutineCandidatesReader(db, photos);
    const routine = createFakeRoutine({ loadCurrentPlan, listCandidates });

    // Empty DB + hideEmptyInvite=true -> hides the invite over the empty Kitchen state.
    const hidden = render(
      <WeeklyPlanSection routine={routine} refreshKey={0} hideEmptyInvite now={FIXED_NOW} />,
    );
    await waitFor(() => expect(screen.queryByTestId('weekly-plan-loading')).toBeNull());
    expect(screen.queryByTestId('weekly-plan-invite')).toBeNull();
    hidden.unmount();

    // Empty DB + hideEmptyInvite=false -> shows "Planeje seus pratos" + "Criar plano".
    const shown = render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);
    expect(await screen.findByText('Planeje seus pratos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Criar plano' })).toBeTruthy();
    shown.unmount();

    // Seed a saved plan + candidate in SQLite; even with hideEmptyInvite=true the strip stays visible.
    await db.execute(
      `INSERT INTO candidates_local (suggestion_id, dish_id, data) VALUES (?, ?, ?)`,
      [
        'sug-1',
        DISH_PAD_THAI,
        JSON.stringify({
          id: 'sug-1',
          dish: {
            dishId: DISH_PAD_THAI,
            name: 'Pad Thai de Camarão',
            cuisineId: 'c-1',
            prepTimeMinutes: 30,
            allergenState: 'verified',
            photoHash: 'abc123',
          },
        }),
      ],
    );
    await repo.savePlan({
      id: 'plan-1',
      period: 'week',
      startDate: TODAY,
      endDate: '2026-12-06',
    });
    await repo.saveItem('plan-1', {
      id: 'item-1',
      dishId: DISH_PAD_THAI,
      prepDate: TODAY,
      status: 'planned',
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={1} hideEmptyInvite now={FIXED_NOW} />);

    const todayBtn = await screen.findByTestId(`weekly-plan-day-${TODAY}`);
    expect(todayBtn).toBeSelected();
    expect(todayBtn.props.accessibilityLabel).toBe(
      'Hoje, segunda, 30 de novembro. Pad Thai de Camarão',
    );
    expect(photos.getLocalUri).toHaveBeenCalledWith('abc123');
    await db.close();
  });

  it('shows error state when local load fails and reloads on "Tentar novamente"', async () => {
    const loadCurrentPlan = jest
      .fn<Promise<RoutinePlanView | null>, []>()
      .mockRejectedValueOnce(new Error('sqlite boom'))
      .mockResolvedValueOnce(makePlan());
    const routine = createFakeRoutine({ loadCurrentPlan });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    expect(await screen.findByText('Não deu para abrir o plano.')).toBeTruthy();
    fireEvent.press(screen.getByRole('link', { name: 'Tentar novamente' }));

    expect(await screen.findByTestId(`weekly-plan-day-${TODAY}`)).toBeTruthy();
  });

  it('creates a fortnightly plan, handles offline retry with same token and 422 overlap', async () => {
    let currentPlan: RoutinePlanView | null = null;
    const retryToken = { planId: 'plan-retry', idempotencyKey: 'key-retry' };
    const createPlan = jest
      .fn()
      .mockResolvedValueOnce({ status: 'offline', retry: retryToken })
      .mockResolvedValueOnce({
        status: 'rejected',
        problem: { detail: 'Já existe um plano nessas datas.' },
      })
      .mockImplementationOnce(async ({ period, startDate }) => {
        currentPlan = makePlan({ id: 'plan-created', period, startDate, endDate: '2026-12-13' });
        return { status: 'created', plan: currentPlan };
      });

    const routine = createFakeRoutine({
      loadCurrentPlan: jest.fn(async () => currentPlan),
      createPlan,
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Criar plano' }));
    expect(screen.getByRole('header', { name: 'Novo plano' })).toBeTruthy();
    expect(screen.getByText('Até domingo, 6 de dezembro')).toBeTruthy();

    fireEvent.press(screen.getByRole('tab', { name: 'Quinzena' }));
    expect(screen.getByText('Até domingo, 13 de dezembro')).toBeTruthy();

    const sheet = () => within(screen.getByTestId('weekly-plan-sheet'));

    // 1st submit -> offline
    fireEvent.press(sheet().getByRole('button', { name: 'Criar plano' }));
    expect(await screen.findByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.getByText('Sem conexão. Nada mudou.')).toBeTruthy();

    // 2nd submit -> sends the same retry token and receives 422 overlap
    fireEvent.press(sheet().getByRole('button', { name: 'Criar plano' }));
    expect(await screen.findByText('Já existe um plano nessas datas.')).toBeTruthy();
    expect(createPlan).toHaveBeenNthCalledWith(2, {
      period: 'fortnight',
      startDate: TODAY,
      retry: retryToken,
    });

    // 3rd submit -> succeeds, closes sheet and shows strip
    fireEvent.press(sheet().getByRole('button', { name: 'Criar plano' }));
    expect(await screen.findByTestId('weekly-plan-day-2026-12-13')).toBeTruthy();
    expect(screen.getByText('Plano criado')).toBeTruthy();
  });

  it('adds a candidate to a day, disables dishes already in the plan, and preserves offline retry', async () => {
    let currentPlan = makePlan({
      items: [makeItem({ id: 'item-1', dishId: DISH_PAD_THAI, prepDate: TODAY })],
    });
    const candidates: PlanCandidate[] = [
      makeCandidate({ dishId: DISH_PAD_THAI, name: 'Pad Thai de Camarão' }),
      makeCandidate({ dishId: DISH_RATATOUILLE, name: 'Ratatouille Provençal' }),
    ];
    const retryToken = { itemId: 'item-retry', idempotencyKey: 'item-retry' };
    const addItem = jest
      .fn()
      .mockResolvedValueOnce({ status: 'offline', retry: retryToken })
      .mockImplementationOnce(async ({ dishId, prepDate }) => {
        currentPlan = {
          ...currentPlan,
          items: [
            ...currentPlan.items,
            makeItem({
              id: 'item-2',
              dishId,
              dishName: 'Ratatouille Provençal',
              prepDate,
            }),
          ],
        };
        return {
          status: 'added',
          item: { id: 'item-2', dishId, prepDate, status: 'planned' },
        };
      });

    const routine = createFakeRoutine({
      loadCurrentPlan: jest.fn(async () => currentPlan),
      listCandidates: jest.fn(async () => candidates),
      addItem,
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    // Open tomorrow (empty day)
    fireEvent.press(await screen.findByTestId(`weekly-plan-day-${TOMORROW}`));
    expect(screen.getByText('Nada planejado.')).toBeTruthy();

    // Go to "Adicionar prato"
    fireEvent.press(screen.getByRole('button', { name: 'Adicionar prato' }));
    expect(screen.getByRole('header', { name: 'Adicionar prato' })).toBeTruthy();

    // Pad Thai is already in the plan -> disabled with "No plano · Hoje 30"
    const takenRow = screen.getByTestId(`plan-candidate-${DISH_PAD_THAI}`);
    expect(takenRow.props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(screen.getByText('No plano · Hoje 30')).toBeTruthy();

    // Select Ratatouille and submit -> offline first
    fireEvent.press(screen.getByTestId(`plan-candidate-${DISH_RATATOUILLE}`));
    fireEvent.press(screen.getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByText('Sem conexão. Nada mudou.')).toBeTruthy();

    // Retry sends the same idempotent token and lands on tomorrow's view
    fireEvent.press(screen.getByRole('button', { name: 'Adicionar' }));
    expect(await screen.findByText('Adicionado para amanhã')).toBeTruthy();
    expect(addItem).toHaveBeenNthCalledWith(2, {
      planId: 'plan-1',
      dishId: DISH_RATATOUILLE,
      prepDate: TOMORROW,
      retry: retryToken,
    });
    expect(screen.getByText('Ratatouille Provençal')).toBeTruthy();
  });

  it('shows Pendentes without overdue cues and closes sheet when the last pending item is rescheduled', async () => {
    let currentPlan = makePlan({
      period: 'fortnight',
      startDate: '2026-11-26',
      endDate: '2026-12-09',
      items: [
        makeItem({
          id: 'item-past',
          dishId: DISH_GUACA,
          dishName: 'Guacamole Fresco',
          prepDate: '2026-11-28',
          status: 'planned',
        }),
      ],
    });
    const rescheduleItem = jest.fn(async ({ newDate }) => {
      currentPlan = {
        ...currentPlan,
        items: [{ ...currentPlan.items[0]!, prepDate: newDate }],
      };
      return { status: 'rescheduled' as const };
    });

    const routine = createFakeRoutine({
      loadCurrentPlan: jest.fn(async () => currentPlan),
      rescheduleItem,
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    const pendingBtn = await screen.findByTestId('weekly-plan-pending');
    expect(pendingBtn.props.accessibilityLabel).toBe('Pendentes: pratos de dias que já passaram');
    expect(screen.queryByText(/atrasad/i)).toBeNull();

    fireEvent.press(pendingBtn);
    expect(screen.getByRole('header', { name: 'Pendentes' })).toBeTruthy();
    expect(screen.getByText('Sábado, 28 de novembro')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Reagendar Guacamole Fresco' }));
    expect(screen.getByRole('header', { name: 'Reagendar' })).toBeTruthy();

    fireEvent.press(screen.getByTestId('plan-chip-2026-12-04'));
    fireEvent.press(screen.getByRole('button', { name: 'Mover' }));

    await waitFor(() => expect(screen.queryByTestId('weekly-plan-sheet')).toBeNull());
    expect(screen.queryByTestId('weekly-plan-pending')).toBeNull();
    expect(screen.getByText('Movido para sexta, 4')).toBeTruthy();
  });

  it('confirms removal inline, allows cancelling, and shows offline notice inside the row', async () => {
    let currentPlan = makePlan({
      items: [makeItem({ id: 'item-1', dishId: DISH_PAD_THAI, prepDate: TODAY })],
    });
    const retryOp = {
      opId: 'op-1',
      type: 'item.remove' as const,
      payload: { itemId: 'item-1' },
      clientTimestamp: '2026-11-30T10:00:00Z',
    };
    const removeItem = jest
      .fn()
      .mockResolvedValueOnce({ status: 'offline', retry: { operation: retryOp } })
      .mockImplementationOnce(async () => {
        currentPlan = { ...currentPlan, items: [] };
        return { status: 'removed' };
      });

    const routine = createFakeRoutine({
      loadCurrentPlan: jest.fn(async () => currentPlan),
      removeItem,
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    fireEvent.press(await screen.findByTestId(`weekly-plan-day-${TODAY}`));
    fireEvent.press(screen.getByRole('button', { name: 'Remover Pad Thai de Camarão' }));
    expect(screen.getByText('Tirar do plano?')).toBeTruthy();

    // Cancel returns the row to normal
    fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Tirar do plano?')).toBeNull();

    // Confirm remove -> offline first, then succeeds on retry
    fireEvent.press(screen.getByRole('button', { name: 'Remover Pad Thai de Camarão' }));
    fireEvent.press(screen.getByRole('button', { name: 'Remover Pad Thai de Camarão do plano' }));
    expect(await screen.findByText('Sem conexão. Nada mudou.')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Remover Pad Thai de Camarão do plano' }));
    expect(await screen.findByText('Removido do plano')).toBeTruthy();
    expect(screen.getByText('Nada planejado.')).toBeTruthy();
    expect(removeItem).toHaveBeenNthCalledWith(2, {
      itemId: 'item-1',
      retry: { operation: retryOp },
    });
  });

  it('starts a future plan on its startDate without highlighting today', async () => {
    const futurePlan = makePlan({
      startDate: '2026-12-03',
      endDate: '2026-12-09',
      items: [],
    });
    const routine = createFakeRoutine({
      loadCurrentPlan: jest.fn(async () => futurePlan),
    });

    render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);

    expect(await screen.findByTestId('weekly-plan-day-2026-12-03')).toBeTruthy();
    expect(screen.queryByTestId(`weekly-plan-day-${TODAY}`)).toBeNull();
  });

  describe('API timeout (#176)', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('leaves "Criando…" and shows the offline notice after 15 s when the API hangs', async () => {
      const db = createFakeLocalDatabase();
      await runMigrations(db, LOCAL_MIGRATIONS);
      const repo = createRoutineRepository(db, {
        getLocalUri: jest.fn(async () => null),
      });
      const fake = createFakeFetch({ 'POST /v1/plans': neverResponds });
      const http = createFetchHttpClient({
        baseUrl: 'http://api.test',
        fetch: fake.fetch,
        tokenStore: createFakeTokenStore(tokenPair('1')),
        packageVersion: PACKAGE_VERSION,
        now: FIXED_NOW,
      });
      const gateway = createRoutineGateway({
        http,
        sessions: { requireSession: jest.fn(async () => undefined) },
      });
      let seq = 0;
      const createPlan = createCreatePlan({
        gateway,
        store: repo,
        newId: () => `plan-timeout-${(seq += 1)}`,
        onRoutineChanged: jest.fn(async () => undefined),
      });
      const routine = createFakeRoutine({ createPlan });

      render(<WeeklyPlanSection routine={routine} refreshKey={0} now={FIXED_NOW} />);
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: 'Criar plano' }));
        await Promise.resolve();
      });

      const sheet = screen.getByTestId('weekly-plan-sheet');
      await act(async () => {
        fireEvent.press(within(sheet).getByRole('button', { name: 'Criar plano' }));
        await Promise.resolve();
      });

      expect(within(sheet).getByText('Criando…')).toBeTruthy();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_000);
      });

      expect(within(sheet).queryByText('Criando…')).toBeNull();
      expect(within(sheet).getByText('Sem conexão. Nada mudou.')).toBeTruthy();
      expect(within(sheet).getByRole('button', { name: 'Criar plano' })).toBeTruthy();
    });
  });
});
