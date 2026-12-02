import type { ApiOperationId, HttpClient } from '../../src/core/network/http-client';
import { HttpError, NetworkUnavailableError } from '../../src/core/network/http-errors';
import type { components } from '../../src/core/network/openapi.generated';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createSuggestionsGateway } from '../../src/features/suggestions/data/suggestions-gateway';
import { createSuggestionsLocalStore } from '../../src/features/suggestions/data/suggestions-local-store';
import {
  createSuggestionRound,
  type SuggestionRound,
} from '../../src/features/suggestions/domain/suggestion-round';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';

type SuggestionItem = components['schemas']['SuggestionItem'];

const THAI = '00000000-0000-4000-8000-0000000000c1';

function item(n: number): SuggestionItem {
  return {
    id: `s-${n}`,
    status: 'presented',
    dish: {
      dishId: `d-${n}`,
      name: `Prato ${n}`,
      cuisineId: THAI,
      prepTimeMinutes: 30,
      difficulty: 'easy',
      allergenState: 'verified',
    },
  };
}

interface Call {
  readonly operationId: ApiOperationId;
  readonly options: Record<string, unknown>;
}

/** HttpClient double answering by operationId; a handler may throw to simulate failures. */
function fakeHttp(handlers: Partial<Record<ApiOperationId, (call: Call) => unknown>>) {
  const calls: Call[] = [];
  const http: HttpClient = {
    async call(operationId, options) {
      const call = { operationId, options: options as Record<string, unknown> };
      calls.push(call);
      const handler = handlers[operationId];
      if (!handler) throw new Error(`Unexpected call ${operationId}`);
      return { status: 200, data: (await handler(call)) as never };
    },
  };
  return { http, calls };
}

const offline = () => {
  throw new NetworkUnavailableError('offline');
};

describe('Suggestion round (UX-01B: LoadSuggestions, ApproveSuggestion, DiscardSuggestion)', () => {
  let db: FakeLocalDatabase;
  let keys: number;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
    keys = 0;
  });

  afterEach(() => db.close());

  function round(handlers: Parameters<typeof fakeHttp>[0]): {
    round: SuggestionRound;
    calls: Call[];
  } {
    const { http, calls } = fakeHttp({
      getSuggestions: () => ({
        suggestions: [item(1), item(2), item(3)],
        noResult: false,
        minPackageVersion: '1.0.0',
      }),
      ...handlers,
    });
    return {
      calls,
      round: createSuggestionRound({
        gateway: createSuggestionsGateway({
          http,
          sessions: { requireSession: async () => undefined },
        }),
        store: createSuggestionsLocalStore(db),
        photos: { localUri: async () => null },
        newIdempotencyKey: () => `key-${++keys}`,
      }),
    };
  }

  const candidates = () =>
    db.rows<{ suggestion_id: string; dish_id: string; data: string }>(
      'SELECT suggestion_id, dish_id, data FROM candidates_local',
    );

  it('loads one round of 5 and keeps it in memory for the app session', async () => {
    const { round: subject, calls } = round({});

    const first = await subject.loadSuggestions();
    await subject.loadSuggestions();

    expect(first).toMatchObject({ status: 'ready', total: 3 });
    expect(first.status === 'ready' && first.cards.map((card) => card.dishId)).toEqual([
      'd-1',
      'd-2',
      'd-3',
    ]);
    expect(calls.filter((call) => call.operationId === 'getSuggestions')).toHaveLength(1);
    expect(calls[0]?.options).toMatchObject({ query: { limit: 5 } });
  });

  it('fetches a fresh round after invalidate, e.g. once the Profile changed (#86)', async () => {
    const { round: subject, calls } = round({});

    await subject.loadSuggestions();
    expect(subject.version()).toBe(0);
    subject.invalidate();
    const again = await subject.loadSuggestions();

    expect(subject.version()).toBe(1);
    expect(again).toMatchObject({ status: 'ready', total: 3, position: 1 });
    expect(calls.filter((call) => call.operationId === 'getSuggestions')).toHaveLength(2);
  });

  it('does not keep a round whose request started before an invalidate', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let requested: () => void = () => undefined;
    const firstRequest = new Promise<void>((resolve) => (requested = resolve));
    let first = true;
    const { round: subject, calls } = round({
      getSuggestions: async () => {
        if (first) {
          first = false;
          requested();
          await gate;
        }
        return { suggestions: [item(1)], noResult: false, minPackageVersion: '1.0.0' };
      },
    });

    const stale = subject.loadSuggestions();
    await firstRequest;
    subject.invalidate();
    release();
    await stale;
    await subject.loadSuggestions();

    expect(calls.filter((call) => call.operationId === 'getSuggestions')).toHaveLength(2);
  });

  it('keeps the server order untouched (RN08: the app never filters or reorders)', async () => {
    const { round: subject } = round({
      getSuggestions: () => ({
        suggestions: [item(3), item(1)],
        noResult: false,
        minPackageVersion: '1.0.0',
      }),
    });

    const result = await subject.loadSuggestions();

    expect(result.status === 'ready' && result.cards.map((card) => card.dishId)).toEqual([
      'd-3',
      'd-1',
    ]);
  });

  it('reports offline when the round cannot be fetched, and fetches again on retry', async () => {
    let online = false;
    const { round: subject } = round({
      getSuggestions: () => {
        if (!online) offline();
        return { suggestions: [item(1)], noResult: false, minPackageVersion: '1.0.0' };
      },
    });

    expect(await subject.loadSuggestions()).toEqual({ status: 'offline' });
    online = true;
    expect(await subject.loadSuggestions()).toMatchObject({ status: 'ready', total: 1 });
  });

  it('approve writes candidates_local only after the 2xx and advances', async () => {
    const { round: subject, calls } = round({
      approveSuggestion: () => {
        expect(candidates()).toHaveLength(0);
        return { ...item(1), status: 'candidate' };
      },
    });
    await subject.loadSuggestions();

    const outcome = await subject.approveSuggestion('s-1');

    expect(outcome).toBe('done');
    const approveCall = calls.find((call) => call.operationId === 'approveSuggestion');
    expect(approveCall?.options).toEqual({
      path: { suggestionId: 's-1' },
      header: { 'Idempotency-Key': 'key-1' },
    });
    expect(candidates()).toEqual([
      expect.objectContaining({ suggestion_id: 's-1', dish_id: 'd-1' }),
    ]);
    expect(JSON.parse(candidates()[0]!.data)).toMatchObject({ id: 's-1', status: 'candidate' });
    expect(subject.snapshot().cards.map((card) => card.suggestionId)).toEqual(['s-2', 's-3']);
  });

  it('approve offline keeps the card, writes nothing and retries with the same key', async () => {
    let online = false;
    const { round: subject, calls } = round({
      approveSuggestion: () => {
        if (!online) offline();
        return { ...item(1), status: 'candidate' };
      },
    });
    await subject.loadSuggestions();

    expect(await subject.approveSuggestion('s-1')).toBe('offline');
    expect(candidates()).toHaveLength(0);
    expect(subject.snapshot().cards[0]?.suggestionId).toBe('s-1');

    online = true;
    expect(await subject.approveSuggestion('s-1')).toBe('done');
    const keysSent = calls
      .filter((call) => call.operationId === 'approveSuggestion')
      .map((call) => (call.options.header as Record<string, string>)['Idempotency-Key']);
    expect(keysSent).toEqual(['key-1', 'key-1']);
  });

  it('approve rejected by the server keeps the card and reports failed', async () => {
    const { round: subject } = round({
      approveSuggestion: () => {
        throw new HttpError(422, undefined);
      },
    });
    await subject.loadSuggestions();

    expect(await subject.approveSuggestion('s-1')).toBe('failed');
    expect(candidates()).toHaveLength(0);
    expect(subject.snapshot().cards).toHaveLength(3);
  });

  it('discard advances and the dish never comes back in the same session (RN11)', async () => {
    const { round: subject } = round({ discardSuggestion: () => null });
    await subject.loadSuggestions();

    expect(await subject.discardSuggestion('s-1')).toBe('done');
    expect(await subject.commitDiscard()).toBe('done');
    await subject.loadSuggestions();

    expect(subject.snapshot().cards.map((card) => card.suggestionId)).toEqual(['s-2', 's-3']);
    expect(subject.snapshot().position).toBe(2);
    expect(candidates()).toHaveLength(0);
  });

  describe('undo window (H3: "Desfazer" for 3.5 s)', () => {
    const discards = (calls: Call[]) =>
      calls.filter((call) => call.operationId === 'discardSuggestion');

    it('hides the card at once but sends nothing until the discard is committed', async () => {
      const { round: subject, calls } = round({ discardSuggestion: () => null });
      await subject.loadSuggestions();

      expect(await subject.discardSuggestion('s-1')).toBe('done');

      expect(subject.snapshot().cards.map((card) => card.suggestionId)).toEqual(['s-2', 's-3']);
      expect(subject.snapshot().position).toBe(2);
      expect(discards(calls)).toHaveLength(0);

      await subject.commitDiscard();
      expect(discards(calls)).toEqual([
        expect.objectContaining({
          options: expect.objectContaining({ path: { suggestionId: 's-1' } }),
        }),
      ]);
    });

    it('undo puts the card back in the same place and never reaches the server', async () => {
      const { round: subject, calls } = round({ discardSuggestion: () => null });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      expect(subject.undoDiscard()).toBe(true);
      await subject.commitDiscard();

      expect(subject.snapshot().cards.map((card) => card.suggestionId)).toEqual([
        's-1',
        's-2',
        's-3',
      ]);
      expect(subject.snapshot().position).toBe(1);
      expect(discards(calls)).toHaveLength(0);
    });

    it('undo then approve works, since the server never saw the discard (422 otherwise)', async () => {
      const { round: subject, calls } = round({
        discardSuggestion: () => null,
        approveSuggestion: () => ({ ...item(1), status: 'candidate' }),
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');
      subject.undoDiscard();

      expect(await subject.approveSuggestion('s-1')).toBe('done');
      expect(discards(calls)).toHaveLength(0);
    });

    it('undo is a no-op once the discard was committed', async () => {
      const { round: subject } = round({ discardSuggestion: () => null });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');
      await subject.commitDiscard();

      expect(subject.undoDiscard()).toBe(false);
      expect(subject.snapshot().cards).toHaveLength(2);
    });

    it('the next decision commits the pending discard first', async () => {
      const order: string[] = [];
      const { round: subject } = round({
        discardSuggestion: (call) => {
          order.push(`discard:${(call.options.path as { suggestionId: string }).suggestionId}`);
          return null;
        },
        approveSuggestion: (call) => {
          order.push(`approve:${(call.options.path as { suggestionId: string }).suggestionId}`);
          return { ...item(2), status: 'candidate' };
        },
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      expect(await subject.approveSuggestion('s-2')).toBe('done');
      await subject.discardSuggestion('s-3');
      await subject.commitDiscard();

      expect(order).toEqual(['discard:s-1', 'approve:s-2', 'discard:s-3']);
      expect(subject.snapshot().cards).toHaveLength(0);
    });

    it('a commit that fails offline brings the card back on top, and retries with the same key', async () => {
      let online = false;
      const { round: subject, calls } = round({
        discardSuggestion: () => {
          if (!online) offline();
          return null;
        },
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      expect(await subject.commitDiscard()).toBe('offline');
      expect(subject.snapshot().cards[0]?.suggestionId).toBe('s-1');
      expect(subject.snapshot().position).toBe(1);

      online = true;
      await subject.discardSuggestion('s-1');
      expect(await subject.commitDiscard()).toBe('done');
      const keysSent = discards(calls).map(
        (call) => (call.options.header as Record<string, string>)['Idempotency-Key'],
      );
      expect(keysSent).toEqual(['key-1', 'key-1']);
    });

    it('a failed pending discard stops the next decision, which reports the failure', async () => {
      const approve = jest.fn(() => ({ ...item(2), status: 'candidate' }));
      const { round: subject } = round({ discardSuggestion: offline, approveSuggestion: approve });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      expect(await subject.approveSuggestion('s-2')).toBe('offline');

      expect(approve).not.toHaveBeenCalled();
      expect(subject.snapshot().cards.map((card) => card.suggestionId)).toEqual([
        's-1',
        's-2',
        's-3',
      ]);
    });

    it('commits only once when the timer and a decision race', async () => {
      const { round: subject, calls } = round({ discardSuggestion: () => null });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      await Promise.all([subject.commitDiscard(), subject.commitDiscard()]);

      expect(discards(calls)).toHaveLength(1);
    });

    it('after invalidate, the next round is fetched only once the pending discard landed', async () => {
      const order: string[] = [];
      const { round: subject } = round({
        discardSuggestion: () => {
          order.push('discard');
          return null;
        },
        getSuggestions: () => {
          order.push('fetch');
          return { suggestions: [item(1)], noResult: false, minPackageVersion: '1.0.0' };
        },
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      subject.invalidate();
      await subject.loadSuggestions();

      expect(order).toEqual(['fetch', 'discard', 'fetch']);
    });

    it('a failed discard sent by invalidate neither restores the card nor blocks the new round', async () => {
      const { round: subject } = round({
        discardSuggestion: offline,
        approveSuggestion: () => ({ ...item(2), status: 'candidate' }),
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      subject.invalidate();
      await subject.loadSuggestions();

      expect(await subject.approveSuggestion('s-2')).toBe('done');
    });

    it('a commit in flight during invalidate does not put its card into the new round', async () => {
      let fail: () => void = () => undefined;
      const { round: subject } = round({
        discardSuggestion: () =>
          new Promise((_, reject) => (fail = () => reject(new NetworkUnavailableError('offline')))),
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      const commit = subject.commitDiscard();
      subject.invalidate();
      fail();
      expect(await commit).toBe('offline');
      const next = await subject.loadSuggestions();

      expect(next.status === 'ready' && next.cards.map((card) => card.suggestionId)).toEqual([
        's-1',
        's-2',
        's-3',
      ]);
    });

    it('after a failed send, the next discard goes straight to the server and fails in place', async () => {
      const { round: subject, calls } = round({ discardSuggestion: offline });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');
      expect(subject.hasPendingDiscard()).toBe(true);
      expect(await subject.commitDiscard()).toBe('offline');

      // Known offline now: no undo window that would only fail later (ADR-008 stage 1).
      expect(await subject.discardSuggestion('s-1')).toBe('offline');

      expect(subject.hasPendingDiscard()).toBe(false);
      expect(subject.snapshot().cards[0]?.suggestionId).toBe('s-1');
      expect(calls.filter((call) => call.operationId === 'discardSuggestion')).toHaveLength(2);
    });

    it('once a direct discard gets through, the undo window comes back', async () => {
      let online = false;
      const { round: subject } = round({
        discardSuggestion: () => {
          if (!online) offline();
          return null;
        },
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');
      await subject.commitDiscard();
      online = true;

      expect(await subject.discardSuggestion('s-1')).toBe('done');
      expect(subject.hasPendingDiscard()).toBe(false);
      expect(subject.snapshot().cards[0]?.suggestionId).toBe('s-2');

      await subject.discardSuggestion('s-2');
      expect(subject.hasPendingDiscard()).toBe(true);
    });

    it('a successful approve also brings the undo window back', async () => {
      const { round: subject } = round({
        discardSuggestion: offline,
        approveSuggestion: () => ({ ...item(1), status: 'candidate' }),
      });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');
      await subject.commitDiscard();

      expect(await subject.approveSuggestion('s-1')).toBe('done');
      await subject.discardSuggestion('s-2');

      expect(subject.hasPendingDiscard()).toBe(true);
    });

    it('an approve that fails offline also makes the next discard go straight out', async () => {
      const { round: subject } = round({
        approveSuggestion: offline,
        discardSuggestion: offline,
      });
      await subject.loadSuggestions();

      expect(await subject.approveSuggestion('s-1')).toBe('offline');
      expect(await subject.discardSuggestion('s-1')).toBe('offline');

      expect(subject.hasPendingDiscard()).toBe(false);
      expect(subject.snapshot().cards[0]?.suggestionId).toBe('s-1');
    });

    it('discarding a card that is not in the round reports failed', async () => {
      const { round: subject } = round({});
      await subject.loadSuggestions();

      expect(await subject.discardSuggestion('s-old')).toBe('failed');
      expect(subject.undoDiscard()).toBe(false);
    });

    it('invalidate still sends the pending discard, the person already decided', async () => {
      const { round: subject, calls } = round({ discardSuggestion: () => null });
      await subject.loadSuggestions();
      await subject.discardSuggestion('s-1');

      subject.invalidate();
      await subject.commitDiscard();
      await new Promise((resolve) => setImmediate(resolve));

      expect(discards(calls)).toHaveLength(1);
      expect(subject.undoDiscard()).toBe(false);
    });
  });

  it('builds card data with cuisine name, hint and restriction flag from the local copy', async () => {
    await db.execute('INSERT INTO catalog_index_local (id, data, generated_at) VALUES (1, ?, ?)', [
      JSON.stringify({
        dishes: [{ id: 'd-1', name: 'Prato 1', cuisineId: THAI, baseDishId: null }],
        cuisines: [{ id: THAI, name: 'Tailandesa', continents: ['asia'], totalDishes: 1 }],
        badgeDefinitions: [],
      }),
      '2026-11-24T00:00:00.000Z',
    ]);
    await db.execute(
      'INSERT INTO restrictions_local (restriction_type, consent_at) VALUES (?, ?)',
      ['amendoim', '2026-11-24T00:00:00.000Z'],
    );
    const { round: subject } = round({});

    const result = await subject.loadSuggestions();

    expect(result).toMatchObject({ status: 'ready', hasRestrictions: true });
    expect(result.status === 'ready' && result.cards[0]).toMatchObject({
      cuisineId: THAI,
      cuisineName: 'Tailandesa',
      hint: { kind: 'first-cuisine', cuisineName: 'Tailandesa' },
    });
  });
});
