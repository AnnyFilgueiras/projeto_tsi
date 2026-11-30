import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createAuthGuard, Hs256TokenIssuer } from '../../src/cross-cutting/identity/index.js';
import { createDatabaseClient, type DatabaseClient } from '../../src/db/client.js';
import { runSeed } from '../../src/db/seed.js';
import { InMemoryPhotoStorage } from '../../src/modules/catalog/public/photo-storage.js';
import { createRoutineModule } from '../../src/modules/routine/public/index.js';
import { InMemoryKeyProvider } from '../../src/support/field-encryption/index.js';

interface RoutineItemResponse {
  id: string;
  dishId: string;
  prepDate: string;
  status: 'planned' | 'completed';
}

interface RoutinePlanResponse {
  id: string;
  period: 'week' | 'fortnight';
  startDate: string;
  items: RoutineItemResponse[];
  shoppingList: null;
}

interface DownloadSetPlansResponse {
  version: string;
  generatedAt: string;
  plans: RoutinePlanResponse[];
  recipesToDownload: Array<{ dishId: string; updatedAt: string; photoHash?: string }>;
}

describe('MVP-05A integration: routine plans, items, item.reschedule/remove sync, download-set, and deleteData (panelada_test)', () => {
  let dbClient: DatabaseClient;
  let databaseUrl: string;
  let seedPhotoDir: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error('DATABASE_URL must be initialized by integration setup.');
    }
    databaseUrl = url;
    dbClient = createDatabaseClient(databaseUrl);
    seedPhotoDir = await mkdtemp(path.join(os.tmpdir(), 'panelada-mvp05a-photos-'));
    await runSeed(databaseUrl, { photoStorageDir: seedPhotoDir });
  });

  afterAll(async () => {
    await dbClient.close();
    await rm(seedPhotoDir, { recursive: true, force: true });
  });

  it('UC05 / RN11 / RN12 / RNF09 / P01 / P05: creates plans and items idempotently, reschedules and removes via sync, projects active plans in download-set, and cascades deleteData', async () => {
    // Fixed UTC clock: today(UTC) = 2026-11-29 -> active cutoff = 2026-11-28.
    const fixedNow = new Date('2026-11-29T15:00:00.000Z');
    const app = buildApp({
      checkDatabaseHealth: dbClient.checkHealth,
      dbClient,
      keyProvider: new InMemoryKeyProvider({ currentVersion: 1, keys: { 1: randomBytes(32) } }),
      photoStorage: new InMemoryPhotoStorage(),
      clock: () => fixedNow,
    });

    const createdAccountIds: string[] = [];

    try {
      // Create two isolated accounts (A and B) to test cross-account isolation and deleteData.
      const createAccount = async () => {
        const res = await app.inject({ method: 'POST', url: '/v1/accounts/anonymous' });
        expect(res.statusCode).toBe(201);
        const body = res.json() as { accountId: string; tokens: { accessToken: string } };
        createdAccountIds.push(body.accountId);
        return {
          accountId: body.accountId,
          authHeader: { authorization: `Bearer ${body.tokens.accessToken}` },
        };
      };

      const accountA = await createAccount();
      const accountB = await createAccount();

      // Fetch suggestions for account A and approve two dishes as candidates; leave a third unapproved.
      const suggestionsRes = await app.inject({
        method: 'GET',
        url: '/v1/suggestions?limit=5',
        headers: accountA.authHeader,
      });
      expect(suggestionsRes.statusCode).toBe(200);
      const suggestions = (
        suggestionsRes.json() as { suggestions: Array<{ id: string; dish: { dishId: string } }> }
      ).suggestions;
      expect(suggestions.length).toBeGreaterThanOrEqual(3);

      const candidate1DishId = suggestions[0]!.dish.dishId;
      const candidate2DishId = suggestions[1]!.dish.dishId;
      const nonCandidateDishId = suggestions[2]!.dish.dishId;

      for (const suggestion of [suggestions[0]!, suggestions[1]!]) {
        const approveRes = await app.inject({
          method: 'POST',
          url: `/v1/suggestions/${suggestion.id}/approve`,
          headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        });
        expect(approveRes.statusCode).toBe(200);
      }

      // Also approve candidate1 for account B to isolate plan creation and deleteData.
      const suggestionsBRes = await app.inject({
        method: 'GET',
        url: '/v1/suggestions?limit=5',
        headers: accountB.authHeader,
      });
      expect(suggestionsBRes.statusCode).toBe(200);
      const firstSuggestionB = (
        suggestionsBRes.json() as { suggestions: Array<{ id: string; dish: { dishId: string } }> }
      ).suggestions[0]!;
      const approveBRes = await app.inject({
        method: 'POST',
        url: `/v1/suggestions/${firstSuggestionB.id}/approve`,
        headers: { ...accountB.authHeader, 'idempotency-key': randomUUID() },
      });
      expect(approveBRes.statusCode).toBe(200);

      // 1. POST /v1/plans: missing Idempotency-Key -> 400 validation.
      const missingKeyRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: accountA.authHeader,
        payload: { id: randomUUID(), period: 'week', startDate: '2026-11-25' },
      });
      expect(missingKeyRes.statusCode).toBe(400);

      // Create an expired past weekly plan (2026-11-10..2026-11-16, endDate < 2026-11-28) -> 201 (past startDate allowed).
      const expiredPlanId = randomUUID();
      const expiredPlanRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: expiredPlanId, period: 'week', startDate: '2026-11-10' },
      });
      expect(expiredPlanRes.statusCode).toBe(201);

      // Create an active weekly plan (2026-11-25..2026-12-01) -> 201, shoppingList: null, no endDate field.
      const weekPlanId = randomUUID();
      const weekPlanKey = randomUUID();
      const weekPlanRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': weekPlanKey },
        payload: { id: weekPlanId, period: 'week', startDate: '2026-11-25' },
      });
      expect(weekPlanRes.statusCode).toBe(201);
      const weekPlanBody = weekPlanRes.json() as RoutinePlanResponse;
      expect(weekPlanBody).toEqual({
        id: weekPlanId,
        period: 'week',
        startDate: '2026-11-25',
        items: [],
        shoppingList: null,
      });
      expect('endDate' in weekPlanBody).toBe(false);

      // Replay with same Idempotency-Key -> 201 with identical body.
      const weekPlanReplayRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': weekPlanKey },
        payload: { id: weekPlanId, period: 'week', startDate: '2026-11-25' },
      });
      expect(weekPlanReplayRes.statusCode).toBe(201);
      expect(weekPlanReplayRes.json()).toEqual(weekPlanBody);

      // Reuse Idempotency-Key with different payload -> 422 key-reused.
      const keyReusedRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': weekPlanKey },
        payload: { id: randomUUID(), period: 'week', startDate: '2026-12-20' },
      });
      expect(keyReusedRes.statusCode).toBe(422);
      expect(keyReusedRes.json().type).toBe('key-reused');

      // Overlapping plan (2026-12-01..2026-12-07 overlaps on 2026-12-01) -> 422 business-rule.
      const overlapRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: randomUUID(), period: 'week', startDate: '2026-12-01' },
      });
      expect(overlapRes.statusCode).toBe(422);
      expect(overlapRes.json().type).toBe('business-rule');

      // Adjacent fortnight plan (2026-12-02..2026-12-15) -> 201.
      const fortnightPlanId = randomUUID();
      const fortnightPlanRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: fortnightPlanId, period: 'fortnight', startDate: '2026-12-02' },
      });
      expect(fortnightPlanRes.statusCode).toBe(201);
      expect(fortnightPlanRes.json()).toEqual({
        id: fortnightPlanId,
        period: 'fortnight',
        startDate: '2026-12-02',
        items: [],
        shoppingList: null,
      });

      // Account B creates its own plan and item (must survive account A deleteData).
      const planBId = randomUUID();
      const planBRes = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...accountB.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: planBId, period: 'week', startDate: '2026-11-29' },
      });
      expect(planBRes.statusCode).toBe(201);
      const itemBRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${planBId}/items`,
        headers: { ...accountB.authHeader, 'idempotency-key': randomUUID() },
        payload: {
          id: randomUUID(),
          dishId: firstSuggestionB.dish.dishId,
          prepDate: '2026-11-30',
        },
      });
      expect(itemBRes.statusCode).toBe(201);

      // 2. POST /v1/plans/:planId/items: add two candidates on the same day (one overdue on 2026-11-26, one on 2026-11-30).
      const item1Id = randomUUID();
      const item1Key = randomUUID();
      const item1Res = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': item1Key },
        payload: { id: item1Id, dishId: candidate1DishId, prepDate: '2026-11-30' },
      });
      expect(item1Res.statusCode).toBe(201);
      expect(item1Res.json()).toEqual({
        id: item1Id,
        dishId: candidate1DishId,
        prepDate: '2026-11-30',
        status: 'planned',
      });

      // Replay same Idempotency-Key -> 201 identical item.
      const item1ReplayRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': item1Key },
        payload: { id: item1Id, dishId: candidate1DishId, prepDate: '2026-11-30' },
      });
      expect(item1ReplayRes.statusCode).toBe(201);
      expect(item1ReplayRes.json()).toEqual(item1Res.json());

      // Second candidate on the SAME day -> 201 (multiple dishes per day allowed).
      const item2Id = randomUUID();
      const item2Res = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: item2Id, dishId: candidate2DishId, prepDate: '2026-11-30' },
      });
      expect(item2Res.statusCode).toBe(201);

      // Duplicate dish in the same plan -> 422.
      const dupDishRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: randomUUID(), dishId: candidate1DishId, prepDate: '2026-12-01' },
      });
      expect(dupDishRes.statusCode).toBe(422);
      expect(dupDishRes.json().type).toBe('business-rule');

      // Non-candidate dish -> 422.
      const nonCandidateRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: randomUUID(), dishId: nonCandidateDishId, prepDate: '2026-11-29' },
      });
      expect(nonCandidateRes.statusCode).toBe(422);
      expect(nonCandidateRes.json().type).toBe('business-rule');

      // Date outside period (2026-12-02 > 2026-12-01) -> 422.
      const outOfPeriodItemRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: randomUUID(), dishId: candidate1DishId, prepDate: '2026-12-02' },
      });
      expect(outOfPeriodItemRes.statusCode).toBe(422);
      expect(outOfPeriodItemRes.json().type).toBe('business-rule');

      // Plan owned by another account -> 404.
      const foreignPlanRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountB.authHeader, 'idempotency-key': randomUUID() },
        payload: {
          id: randomUUID(),
          dishId: firstSuggestionB.dish.dishId,
          prepDate: '2026-11-29',
        },
      });
      expect(foreignPlanRes.statusCode).toBe(404);
      expect(foreignPlanRes.json().type).toBe('not-found');

      // 3. POST /v1/sync/operations: item.reschedule (valid, out-of-range, replay) and item.remove (valid, replay).
      const rescheduleOpId = randomUUID();
      const badDateOpId = randomUUID();
      const removeOpId = randomUUID();

      // Reschedule item1 to an earlier past date within the plan (2026-11-26) to also verify RN12 ordering/persistence.
      const syncRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: accountA.authHeader,
        payload: {
          operations: [
            {
              opId: rescheduleOpId,
              type: 'item.reschedule',
              createdAt: '2026-11-29T15:01:00.000Z',
              payload: { itemId: item1Id, newDate: '2026-11-26' },
            },
            {
              opId: badDateOpId,
              type: 'item.reschedule',
              createdAt: '2026-11-29T15:02:00.000Z',
              payload: { itemId: item1Id, newDate: '2026-12-10' },
            },
            {
              opId: removeOpId,
              type: 'item.remove',
              createdAt: '2026-11-29T15:03:00.000Z',
              payload: { itemId: item2Id },
            },
          ],
        },
      });
      expect(syncRes.statusCode).toBe(200);
      const syncResults = syncRes.json().results as Array<{
        opId: string;
        status: string;
        repeated: boolean;
        error?: { type: string; status: number };
      }>;
      expect(syncResults[0]).toMatchObject({
        opId: rescheduleOpId,
        status: 'confirmed',
        repeated: false,
      });
      expect(syncResults[1]).toMatchObject({
        opId: badDateOpId,
        status: 'rejected',
        repeated: false,
        error: { type: 'business-rule', status: 422 },
      });
      expect(syncResults[2]).toMatchObject({
        opId: removeOpId,
        status: 'confirmed',
        repeated: false,
      });

      // Replay the same opIds -> repeated: true with original results.
      const syncReplayRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: accountA.authHeader,
        payload: {
          operations: [
            {
              opId: rescheduleOpId,
              type: 'item.reschedule',
              createdAt: '2026-11-29T15:01:00.000Z',
              payload: { itemId: item1Id, newDate: '2026-11-26' },
            },
            {
              opId: removeOpId,
              type: 'item.remove',
              createdAt: '2026-11-29T15:03:00.000Z',
              payload: { itemId: item2Id },
            },
          ],
        },
      });
      expect(syncReplayRes.statusCode).toBe(200);
      expect(syncReplayRes.json().results).toEqual([
        { opId: rescheduleOpId, status: 'confirmed', repeated: true },
        { opId: removeOpId, status: 'confirmed', repeated: true },
      ]);

      // Foreign account attempting item.reschedule on account A's item -> rejected not-found.
      const foreignSyncRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: accountB.authHeader,
        payload: {
          operations: [
            {
              opId: randomUUID(),
              type: 'item.reschedule',
              createdAt: '2026-11-29T15:04:00.000Z',
              payload: { itemId: item1Id, newDate: '2026-11-28' },
            },
          ],
        },
      });
      expect(foreignSyncRes.statusCode).toBe(200);
      expect(foreignSyncRes.json().results[0]).toMatchObject({
        status: 'rejected',
        repeated: false,
        error: { type: 'not-found', status: 404 },
      });

      // Add candidate2 back into weekPlan on 2026-12-01 (after item1 on 2026-11-26) to verify prepDate sorting.
      const item2ReaddedId = randomUUID();
      const item2ReaddedRes = await app.inject({
        method: 'POST',
        url: `/v1/plans/${weekPlanId}/items`,
        headers: { ...accountA.authHeader, 'idempotency-key': randomUUID() },
        payload: { id: item2ReaddedId, dishId: candidate2DishId, prepDate: '2026-12-01' },
      });
      expect(item2ReaddedRes.statusCode).toBe(201);

      // 4. GET /v1/sync/download-set: returns active plans (endDate >= 2026-11-28), excludes expired plan, sorts items by prepDate.
      const downloadRes = await app.inject({
        method: 'GET',
        url: '/v1/sync/download-set',
        headers: accountA.authHeader,
      });
      expect(downloadRes.statusCode).toBe(200);
      const downloadBody = downloadRes.json() as DownloadSetPlansResponse;
      expect(downloadBody.plans.map((plan) => plan.id)).toEqual([weekPlanId, fortnightPlanId]);
      expect(downloadBody.plans[0]).toEqual({
        id: weekPlanId,
        period: 'week',
        startDate: '2026-11-25',
        items: [
          { id: item1Id, dishId: candidate1DishId, prepDate: '2026-11-26', status: 'planned' },
          {
            id: item2ReaddedId,
            dishId: candidate2DishId,
            prepDate: '2026-12-01',
            status: 'planned',
          },
        ],
        shoppingList: null,
      });
      expect(downloadBody.plans[1]).toEqual({
        id: fortnightPlanId,
        period: 'fortnight',
        startDate: '2026-12-02',
        items: [],
        shoppingList: null,
      });

      const downloadRecipeDishIds = downloadBody.recipesToDownload.map((ref) => ref.dishId);
      expect(downloadRecipeDishIds).toContain(candidate1DishId);
      expect(downloadRecipeDishIds).toContain(candidate2DishId);
      expect(new Set(downloadRecipeDishIds).size).toBe(downloadRecipeDishIds.length);

      // Conditional 304 Not Modified on identical version.
      const download304Res = await app.inject({
        method: 'GET',
        url: `/v1/sync/download-set?version=${encodeURIComponent(downloadBody.version)}`,
        headers: accountA.authHeader,
      });
      expect(download304Res.statusCode).toBe(304);

      // 5. RoutinePublicPort.deleteData(accountA, tx): deletes account A plans & items without touching account B.
      const tokenIssuer = new Hs256TokenIssuer({
        secret: 'test-only-secret-for-delete-data-check-0001',
      });
      const routineModule = createRoutineModule({
        dbClient,
        authGuard: createAuthGuard(tokenIssuer),
        clock: () => fixedNow,
      });

      await dbClient.withTransaction(async (tx) => {
        await routineModule.publicPort.deleteData(accountA.accountId, tx);
      });

      const remainingPlansA = await dbClient.pool.query(
        'SELECT count(*)::int AS total FROM routine_plans WHERE user_id = $1',
        [accountA.accountId],
      );
      const remainingItemsA = await dbClient.pool.query(
        'SELECT count(*)::int AS total FROM routine_items WHERE user_id = $1',
        [accountA.accountId],
      );
      const remainingPlansB = await dbClient.pool.query(
        'SELECT count(*)::int AS total FROM routine_plans WHERE user_id = $1',
        [accountB.accountId],
      );
      const remainingItemsB = await dbClient.pool.query(
        'SELECT count(*)::int AS total FROM routine_items WHERE user_id = $1',
        [accountB.accountId],
      );

      expect(remainingPlansA.rows[0]?.total).toBe(0);
      expect(remainingItemsA.rows[0]?.total).toBe(0);
      expect(remainingPlansB.rows[0]?.total).toBe(1);
      expect(remainingItemsB.rows[0]?.total).toBe(1);
    } finally {
      await app.close();
      for (const accountId of createdAccountIds) {
        await dbClient.pool.query('DELETE FROM routine_items WHERE user_id = $1', [accountId]);
        await dbClient.pool.query('DELETE FROM routine_plans WHERE user_id = $1', [accountId]);
        await dbClient.pool.query('DELETE FROM routine_suggestions WHERE user_id = $1', [
          accountId,
        ]);
        await dbClient.pool.query('DELETE FROM routine_idempotency_keys WHERE account_id = $1', [
          accountId,
        ]);
        await dbClient.pool.query('DELETE FROM sync_processed_operations WHERE account_id = $1', [
          accountId,
        ]);
        await dbClient.pool.query('DELETE FROM profile_users WHERE id = $1', [accountId]);
        await dbClient.pool.query('DELETE FROM identity_refresh_sessions WHERE account_id = $1', [
          accountId,
        ]);
        await dbClient.pool.query('DELETE FROM identity_accounts WHERE id = $1', [accountId]);
      }
    }
  });
});
