import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { createDirectOnlineOperationEnqueuer } from '../../src/core/sync/direct-online-operation-enqueuer-adapter';
import type { OperationRequest } from '../../src/core/sync/operation-enqueuer';
import {
  createReminderConfigReader,
  remindersProjectors,
} from '../../src/features/profile/data/reminder-config-reader';
import { createFakeFetch, offlineFetch, type FakeReply } from '../support/fake-fetch';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

const OP_ID = '0192f0a0-0000-7000-8000-000000000127';
const NOW = new Date('2026-12-01T12:00:00.000Z');
const SYNC = 'POST /v1/sync/operations';

const reply = (status: 'confirmed' | 'rejected'): FakeReply => ({
  status: 200,
  body: {
    results: [
      status === 'confirmed'
        ? { opId: OP_ID, status, repeated: false, unlocks: {} }
        : { opId: OP_ID, status, error: { type: 'about:blank', title: 'x', status: 422 } },
    ],
    minPackageVersion: '1.0.0',
  },
});

const SET = {
  type: 'reminders.set',
  payload: {
    active: true,
    types: ['preparation'],
    frequency: ['on_day', 'day_before'],
    time: '07:30',
  },
} satisfies OperationRequest;

describe('reminders.set projector (P04, ADR-008: local copy only after the server confirms)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  function enqueuer(fetchImpl: typeof fetch) {
    return createDirectOnlineOperationEnqueuer({
      http: createFetchHttpClient({
        baseUrl: 'http://api.test',
        fetch: fetchImpl,
        tokenStore: createFakeTokenStore(tokenPair('1')),
        packageVersion: PACKAGE_VERSION,
        now: () => NOW,
      }),
      localDatabase: db,
      projectors: remindersProjectors,
      newOperationId: () => OP_ID,
      now: () => NOW,
    });
  }

  const read = () => createReminderConfigReader(db).read();

  it('creates the profile row with the settings when there is none yet', async () => {
    const fake = createFakeFetch({ [SYNC]: () => reply('confirmed') });

    await enqueuer(fake.fetch).enqueue(SET);

    await expect(read()).resolves.toEqual(SET.payload);
  });

  it('replaces only the reminders of an existing row', async () => {
    await db.execute(
      `INSERT INTO profile_local (id, culinary_preferences, onboarded_at) VALUES (1, '["br"]', ?)`,
      [NOW.toISOString()],
    );
    const fake = createFakeFetch({ [SYNC]: () => reply('confirmed') });

    await enqueuer(fake.fetch).enqueue(SET);

    await expect(read()).resolves.toEqual(SET.payload);
    expect(db.rows('SELECT culinary_preferences, onboarded_at FROM profile_local')).toEqual([
      { culinary_preferences: '["br"]', onboarded_at: NOW.toISOString() },
    ]);
  });

  it('writes nothing while offline', async () => {
    await enqueuer(offlineFetch).enqueue(SET);

    expect(db.rows('SELECT reminders FROM profile_local')).toEqual([]);
  });

  it('writes nothing when the server rejects', async () => {
    const fake = createFakeFetch({ [SYNC]: () => reply('rejected') });

    await enqueuer(fake.fetch).enqueue(SET);

    expect(db.rows('SELECT reminders FROM profile_local')).toEqual([]);
  });
});
