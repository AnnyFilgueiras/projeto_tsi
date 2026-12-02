import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createDatabaseClient, type DatabaseClient } from '../../src/db/client.js';
import { runSeed } from '../../src/db/seed.js';
import { InMemoryPhotoStorage } from '../../src/modules/catalog/public/photo-storage.js';
import { InMemoryKeyProvider } from '../../src/support/field-encryption/index.js';

interface SuggestionResponse {
  id: string;
  dish: { dishId: string };
}

interface SyncResult {
  opId: string;
  status: 'confirmed' | 'rejected';
  repeated: boolean;
}

interface DownloadSetResponse {
  candidates: Array<{ id: string; dish: { dishId: string } }>;
  plans: Array<{ items: Array<{ id: string; status: 'planned' | 'completed' }> }>;
}

describe("MVP-05R integration: a saved rating completes the candidate and today's plan item (#183, panelada_test)", () => {
  let dbClient: DatabaseClient;
  let seedPhotoDir: string;

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL must be initialized by integration setup.');
    }
    dbClient = createDatabaseClient(databaseUrl);
    seedPhotoDir = await mkdtemp(path.join(os.tmpdir(), 'panelada-mvp05r-photos-'));
    await runSeed(databaseUrl, { photoStorageDir: seedPhotoDir });
  });

  afterAll(async () => {
    await dbClient.close();
    await rm(seedPhotoDir, { recursive: true, force: true });
  });

  it('UC10 FA2 / RN06 / RN11 / RN12 / T01: marks the candidate cooked, completes only the sent planned item of the same dish, ignores invalid items, and never reapplies a replayed opId', async () => {
    const fixedNow = new Date('2026-11-29T15:00:00.000Z');
    const app = buildApp({
      checkDatabaseHealth: dbClient.checkHealth,
      dbClient,
      keyProvider: new InMemoryKeyProvider({ currentVersion: 1, keys: { 1: randomBytes(32) } }),
      photoStorage: new InMemoryPhotoStorage(),
      clock: () => fixedNow,
    });

    try {
      const createAccount = async () => {
        const res = await app.inject({ method: 'POST', url: '/v1/accounts/anonymous' });
        expect(res.statusCode).toBe(201);
        const body = res.json() as { accountId: string; tokens: { accessToken: string } };
        return {
          accountId: body.accountId,
          authHeader: { authorization: `Bearer ${body.tokens.accessToken}` },
        };
      };
      const listSuggestions = async (authHeader: Record<string, string>) => {
        const res = await app.inject({
          method: 'GET',
          url: '/v1/suggestions?limit=6',
          headers: authHeader,
        });
        expect(res.statusCode).toBe(200);
        return (res.json() as { suggestions: SuggestionResponse[] }).suggestions;
      };
      const approve = async (authHeader: Record<string, string>, suggestionId: string) =>
        app.inject({
          method: 'POST',
          url: `/v1/suggestions/${suggestionId}/approve`,
          headers: { ...authHeader, 'idempotency-key': randomUUID() },
        });
      const createWeekPlan = async (authHeader: Record<string, string>) => {
        const planId = randomUUID();
        const res = await app.inject({
          method: 'POST',
          url: '/v1/plans',
          headers: { ...authHeader, 'idempotency-key': randomUUID() },
          payload: { id: planId, period: 'week', startDate: '2026-11-25' },
        });
        expect(res.statusCode).toBe(201);
        return planId;
      };
      const addItem = async (
        authHeader: Record<string, string>,
        planId: string,
        dishId: string,
        prepDate: string,
      ) => {
        const itemId = randomUUID();
        const res = await app.inject({
          method: 'POST',
          url: `/v1/plans/${planId}/items`,
          headers: { ...authHeader, 'idempotency-key': randomUUID() },
          payload: { id: itemId, dishId, prepDate },
        });
        expect(res.statusCode).toBe(201);
        return itemId;
      };
      const rate = async (
        authHeader: Record<string, string>,
        opId: string,
        dishId: string,
        itemId: string | null,
      ) => {
        const res = await app.inject({
          method: 'POST',
          url: '/v1/sync/operations',
          headers: authHeader,
          payload: {
            operations: [
              {
                opId,
                type: 'rating.register',
                createdAt: '2026-11-29T14:59:00.000Z',
                payload: { dishId, score: 8, itemId },
              },
            ],
          },
        });
        expect(res.statusCode).toBe(200);
        return (res.json() as { results: SyncResult[] }).results[0]!;
      };
      const itemStatuses = async (authHeader: Record<string, string>) => {
        const res = await app.inject({
          method: 'GET',
          url: '/v1/sync/download-set',
          headers: authHeader,
        });
        expect(res.statusCode).toBe(200);
        const body = res.json() as DownloadSetResponse;
        const statuses = new Map<string, string>();
        for (const plan of body.plans) {
          for (const item of plan.items) statuses.set(item.id, item.status);
        }
        return {
          candidateDishIds: body.candidates.map((candidate) => candidate.dish.dishId),
          statuses,
        };
      };

      const accountA = await createAccount();
      const accountB = await createAccount();

      const suggestions = await listSuggestions(accountA.authHeader);
      expect(suggestions.length).toBeGreaterThanOrEqual(5);
      const [today, otherDay, wrongItem, untouched, notApproved] = suggestions as [
        SuggestionResponse,
        SuggestionResponse,
        SuggestionResponse,
        SuggestionResponse,
        SuggestionResponse,
      ];
      for (const suggestion of [today, otherDay, wrongItem, untouched]) {
        expect((await approve(accountA.authHeader, suggestion.id)).statusCode).toBe(200);
      }

      const planId = await createWeekPlan(accountA.authHeader);
      // 2026-11-29 is "today" on the device; the app only sends an itemId for that day.
      const todayItemId = await addItem(
        accountA.authHeader,
        planId,
        today.dish.dishId,
        '2026-11-29',
      );
      const otherDayItemId = await addItem(
        accountA.authHeader,
        planId,
        otherDay.dish.dishId,
        '2026-11-30',
      );
      const untouchedItemId = await addItem(
        accountA.authHeader,
        planId,
        untouched.dish.dishId,
        '2026-11-29',
      );

      // Account B owns an item of the same dish: account A can never complete it.
      const [suggestionB] = await listSuggestions(accountB.authHeader);
      expect((await approve(accountB.authHeader, suggestionB!.id)).statusCode).toBe(200);
      const planBId = await createWeekPlan(accountB.authHeader);
      const itemBId = await addItem(
        accountB.authHeader,
        planBId,
        suggestionB!.dish.dishId,
        '2026-11-29',
      );

      // Rating tied to today's item: candidate cooked, item completed.
      const firstOpId = randomUUID();
      expect(
        await rate(accountA.authHeader, firstOpId, today.dish.dishId, todayItemId),
      ).toMatchObject({ status: 'confirmed', repeated: false });

      // Dish planned for another day: the app sends no itemId, so the item stays planned (RN12).
      expect(
        await rate(accountA.authHeader, randomUUID(), otherDay.dish.dishId, null),
      ).toMatchObject({ status: 'confirmed' });

      // Invalid items are ignored and never fail the rating: another dish's item, another
      // account's item, and an item already completed.
      expect(
        await rate(accountA.authHeader, randomUUID(), wrongItem.dish.dishId, otherDayItemId),
      ).toMatchObject({ status: 'confirmed' });
      expect(
        await rate(accountA.authHeader, randomUUID(), suggestionB!.dish.dishId, itemBId),
      ).toMatchObject({ status: 'confirmed' });
      // UC10 FA1: a repeat of the same dish (candidate already cooked) works as before.
      expect(
        await rate(accountA.authHeader, randomUUID(), today.dish.dishId, todayItemId),
      ).toMatchObject({ status: 'confirmed' });
      // A dish without a candidate works as before.
      expect(
        await rate(accountA.authHeader, randomUUID(), notApproved.dish.dishId, null),
      ).toMatchObject({ status: 'confirmed' });

      const afterA = await itemStatuses(accountA.authHeader);
      expect(afterA.candidateDishIds).toEqual([untouched.dish.dishId]);
      expect(afterA.statuses.get(todayItemId)).toBe('completed');
      expect(afterA.statuses.get(otherDayItemId)).toBe('planned');
      expect(afterA.statuses.get(untouchedItemId)).toBe('planned');

      const afterB = await itemStatuses(accountB.authHeader);
      expect(afterB.statuses.get(itemBId)).toBe('planned');
      expect(afterB.candidateDishIds).toEqual([suggestionB!.dish.dishId]);

      // Decision 1: the candidate is kept as `cooked` with its approval time, not deleted.
      const cookedRows = await dbClient.db.execute<{ status: string; decided_at: Date | null }>(
        sql`SELECT status, decided_at FROM routine_suggestions WHERE id = ${today.id}`,
      );
      expect(cookedRows.rows).toHaveLength(1);
      expect(cookedRows.rows[0]!.status).toBe('cooked');
      expect(cookedRows.rows[0]!.decided_at).not.toBeNull();

      // A cooked suggestion can be neither approved again nor discarded.
      expect((await approve(accountA.authHeader, today.id)).statusCode).toBe(422);
      const discardRes = await app.inject({
        method: 'POST',
        url: `/v1/suggestions/${today.id}/discard`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
      });
      expect(discardRes.statusCode).toBe(422);

      // Replaying the first opId reapplies nothing (RN06, P05): one rating row, same routine state.
      expect(
        await rate(accountA.authHeader, firstOpId, today.dish.dishId, todayItemId),
      ).toMatchObject({ status: 'confirmed', repeated: true });
      const afterReplay = await itemStatuses(accountA.authHeader);
      expect(afterReplay.candidateDishIds).toEqual([untouched.dish.dishId]);
      expect(afterReplay.statuses).toEqual(afterA.statuses);
      const ratingCount = await dbClient.db.execute<{ count: string }>(
        sql`SELECT count(*)::text AS count FROM progress_ratings WHERE id = ${firstOpId}`,
      );
      expect(ratingCount.rows[0]!.count).toBe('1');
    } finally {
      await app.close();
    }
  });
});
