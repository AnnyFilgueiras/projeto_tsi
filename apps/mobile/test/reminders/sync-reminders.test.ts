import type {
  ReminderConfig,
  ReminderRoutineItem,
} from '../../src/features/reminders/domain/reminder-scheduler';
import {
  createSyncReminders,
  type ReminderNotification,
  type ReminderNotifier,
} from '../../src/features/reminders/domain/sync-reminders';

// 2026-12-01 10:00 in São Paulo (UTC-3).
const NOW = new Date('2026-12-01T13:00:00.000Z');
const BRT_OFFSET_MINUTES = -180;

const ACTIVE: ReminderConfig = {
  active: true,
  types: ['preparation'],
  frequency: ['on_day', 'day_before'],
  time: '09:00',
};

const ITEMS: readonly ReminderRoutineItem[] = [
  {
    itemId: 'item-1',
    dishName: 'Moqueca Baiana de Peixe',
    prepDate: '2026-12-03',
    status: 'planned',
  },
  {
    itemId: 'item-2',
    dishName: 'Yakisoba de Legumes e Tofu',
    prepDate: '2026-12-04',
    status: 'planned',
  },
  { itemId: 'item-3', dishName: 'Bolo de Cenoura', prepDate: '2026-12-02', status: 'completed' },
];

interface FakeNotifier extends ReminderNotifier {
  readonly calls: string[];
  readonly scheduled: ReminderNotification[];
}

function fakeNotifier(options: { permission?: boolean; failSchedule?: Error } = {}): FakeNotifier {
  const calls: string[] = [];
  const scheduled: ReminderNotification[] = [];
  return {
    calls,
    scheduled,
    hasPermission: async () => {
      calls.push('hasPermission');
      return options.permission ?? true;
    },
    cancelAll: async () => {
      calls.push('cancelAll');
    },
    schedule: async (notification) => {
      calls.push('schedule');
      if (options.failSchedule) throw options.failSchedule;
      scheduled.push(notification);
    },
  };
}

function setup(
  overrides: {
    notifier?: FakeNotifier;
    config?: () => Promise<ReminderConfig>;
    items?: () => Promise<readonly ReminderRoutineItem[]>;
  } = {},
) {
  const notifier = overrides.notifier ?? fakeNotifier();
  const failures: unknown[] = [];
  const sync = createSyncReminders({
    config: { read: overrides.config ?? (async () => ACTIVE) },
    items: { list: overrides.items ?? (async () => ITEMS) },
    notifier,
    now: () => NOW,
    utcOffsetMinutes: () => BRT_OFFSET_MINUTES,
    onFailure: (error) => failures.push(error),
  });
  return { sync, notifier, failures };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('SyncReminders (US08, ADR-009)', () => {
  it('cancels every pending notification before scheduling the next 14 days', async () => {
    const { sync, notifier } = setup();

    await expect(sync()).resolves.toEqual({ status: 'scheduled', count: 3 });

    expect(notifier.calls[0]).toBe('cancelAll');
    expect(notifier.calls.filter((call) => call === 'schedule')).toHaveLength(3);
    // 09:00 BRT = 12:00 UTC. The completed dish (item-3) is skipped.
    expect(notifier.scheduled).toEqual([
      {
        fireAt: new Date('2026-12-02T12:00:00.000Z'),
        title: 'Prato do Plano',
        body: 'Amanhã: Moqueca Baiana de Peixe',
      },
      {
        fireAt: new Date('2026-12-03T12:00:00.000Z'),
        title: '2 pratos do Plano',
        body: 'Hoje: Moqueca Baiana de Peixe · Amanhã: Yakisoba de Legumes e Tofu',
      },
      {
        fireAt: new Date('2026-12-04T12:00:00.000Z'),
        title: 'Prato do Plano',
        body: 'Hoje: Yakisoba de Legumes e Tofu',
      },
    ]);
  });

  it('only cancels when reminders are turned off', async () => {
    const { sync, notifier } = setup({ config: async () => ({ ...ACTIVE, active: false }) });

    await expect(sync()).resolves.toEqual({ status: 'disabled' });
    expect(notifier.calls).toEqual(['cancelAll']);
  });

  it('only cancels and reports the missing permission', async () => {
    const { sync, notifier } = setup({ notifier: fakeNotifier({ permission: false }) });

    await expect(sync()).resolves.toEqual({ status: 'permission-missing' });
    expect(notifier.calls).toEqual(['cancelAll', 'hasPermission']);
  });

  it('reports a failed schedule without throwing (A13)', async () => {
    const error = new Error('native failure');
    const { sync, failures } = setup({ notifier: fakeNotifier({ failSchedule: error }) });

    await expect(sync()).resolves.toEqual({ status: 'failed' });
    expect(failures).toEqual([error]);
  });

  it('reports a failed read without throwing', async () => {
    const error = new Error('database closed');
    const { sync, notifier, failures } = setup({
      items: async () => {
        throw error;
      },
    });

    await expect(sync()).resolves.toEqual({ status: 'failed' });
    expect(failures).toEqual([error]);
    expect(notifier.calls).toEqual(['cancelAll', 'hasPermission']);
  });

  it('runs one sync at a time and merges calls made meanwhile into one more run', async () => {
    const gate = deferred<readonly ReminderRoutineItem[]>();
    let reads = 0;
    const { sync, notifier } = setup({
      items: () => {
        reads += 1;
        return reads === 1 ? gate.promise : Promise.resolve(ITEMS.slice(1, 2));
      },
    });

    const first = sync();
    const second = sync();
    const third = sync();
    gate.resolve(ITEMS);

    await expect(first).resolves.toEqual({ status: 'scheduled', count: 3 });
    // The latest state wins: both waiting callers get the result of the single follow-up run.
    await expect(second).resolves.toEqual({ status: 'scheduled', count: 2 });
    await expect(third).resolves.toBe(await second);
    expect(reads).toBe(2);
    expect(notifier.calls.filter((call) => call === 'cancelAll')).toHaveLength(2);
  });

  it('starts a fresh run once the previous one has finished', async () => {
    const { sync, notifier } = setup();

    await sync();
    await sync();

    expect(notifier.calls.filter((call) => call === 'cancelAll')).toHaveLength(2);
  });
});
