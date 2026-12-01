import type {
  ClientOperation,
  EnqueueResult,
  OperationEnqueuer,
  OperationRequest,
} from '../../src/core/sync/operation-enqueuer';
import { createSetReminders } from '../../src/features/reminders/domain/set-reminders';

const NOW = '2026-12-01T12:00:00.000Z';

type Reply = 'confirmed' | 'queued' | 'offline' | 'rejected';

// Fake OperationEnqueuer (A4): replies in order and records what was sent.
function fakeEnqueuer(...replies: Reply[]) {
  const sent: OperationRequest[] = [];
  let nextId = 0;
  const enqueuer: OperationEnqueuer = {
    async enqueue(request) {
      sent.push(request);
      const opId = request.opId ?? `op-${++nextId}`;
      const reply = replies.shift() ?? 'confirmed';
      const result: EnqueueResult =
        reply === 'confirmed'
          ? { status: 'confirmed', opId, repeated: false, unlocks: {}, localCopy: 'updated' }
          : reply === 'queued'
            ? { status: 'queued', opId }
            : reply === 'rejected'
              ? { status: 'rejected', opId, problem: undefined }
              : {
                  status: 'unavailable',
                  opId,
                  reason: 'offline',
                  operation: { ...request, opId, createdAt: NOW } as ClientOperation,
                };
      return result;
    },
  };
  return { enqueuer, sent };
}

const SETTINGS = {
  active: true,
  frequency: ['on_day', 'day_before'],
  time: '07:30',
} as const;

describe('SetReminders (US08, P04, ADR-008 Stage 1)', () => {
  it('sends the whole configuration as one reminders.set, preparation only', async () => {
    const { enqueuer, sent } = fakeEnqueuer('confirmed');
    const setReminders = createSetReminders({ enqueuer });

    const result = await setReminders({ settings: SETTINGS });

    expect(result).toEqual({ status: 'saved' });
    expect(sent).toEqual([
      {
        type: 'reminders.set',
        payload: {
          active: true,
          types: ['preparation'],
          frequency: ['on_day', 'day_before'],
          time: '07:30',
        },
      },
    ]);
  });

  it('sends active: false and keeps the chosen moments and time when turning off', async () => {
    const { enqueuer, sent } = fakeEnqueuer('confirmed');
    const setReminders = createSetReminders({ enqueuer });

    await setReminders({ settings: { ...SETTINGS, active: false } });

    expect(sent[0]).toMatchObject({
      payload: { active: false, frequency: ['on_day', 'day_before'] },
    });
  });

  it('treats a queued operation (Stage 2 outbox) as saved', async () => {
    const { enqueuer } = fakeEnqueuer('queued');
    const setReminders = createSetReminders({ enqueuer });

    await expect(setReminders({ settings: SETTINGS })).resolves.toEqual({ status: 'saved' });
  });

  it('reports unavailable offline and resends the same operation (same opId) on retry', async () => {
    const { enqueuer, sent } = fakeEnqueuer('offline', 'confirmed');
    const setReminders = createSetReminders({ enqueuer });

    const first = await setReminders({ settings: SETTINGS });
    expect(first.status).toBe('unavailable');
    if (first.status !== 'unavailable') return;

    const second = await setReminders({ settings: SETTINGS, retry: first.retry });

    expect(second).toEqual({ status: 'saved' });
    expect(sent[1]).toMatchObject({ opId: 'op-1', type: 'reminders.set' });
  });

  it('reports rejected when the server refuses', async () => {
    const { enqueuer } = fakeEnqueuer('rejected');
    const setReminders = createSetReminders({ enqueuer });

    await expect(setReminders({ settings: SETTINGS })).resolves.toEqual({ status: 'rejected' });
  });
});
