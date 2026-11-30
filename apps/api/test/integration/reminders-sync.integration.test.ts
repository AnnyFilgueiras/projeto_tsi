import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createDatabaseClient, type DatabaseClient } from '../../src/db/client.js';
import { InMemoryPhotoStorage } from '../../src/modules/catalog/public/photo-storage.js';
import { DEFAULT_PROFILE_REMINDERS } from '../../src/modules/profile/public/profile-query.js';
import { InMemoryKeyProvider } from '../../src/support/field-encryption/index.js';
import { createTechnicalLogger } from '../../src/support/technical-log/logger.js';

interface DownloadSetProfileRemindersBody {
  version: string;
  profile: {
    culinaryPreferences: string[];
    reminders: {
      active: boolean;
      types: string[];
      frequency: string[];
      time: string;
    };
  };
}

describe('MVP-05B integration: reminders.set sync operation, download-set reminders, and 0005 migration (panelada_test)', () => {
  let dbClient: DatabaseClient;

  beforeAll(() => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL must be initialized by integration setup.');
    }
    dbClient = createDatabaseClient(databaseUrl);
  });

  afterAll(async () => {
    await dbClient.close();
  });

  it('US08 / RN13 / RNF07 / ADR-008 / ADR-009 / A13: serves default reminders for new accounts, applies reminders.set idempotently, preserves fields on active=false, rejects invalid payloads, and keeps logs free of restrictions', async () => {
    const rawAesKey = randomBytes(32);
    const keyBase64 = rawAesKey.toString('base64');
    const logChunks: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logChunks.push(String(chunk));
        callback();
      },
    });

    let nowMs = Date.parse('2026-11-29T14:00:00.000Z');
    const app = buildApp({
      checkDatabaseHealth: dbClient.checkHealth,
      dbClient,
      keyProvider: new InMemoryKeyProvider({ currentVersion: 1, keys: { 1: rawAesKey } }),
      photoStorage: new InMemoryPhotoStorage(),
      clock: () => new Date(nowMs),
      logger: createTechnicalLogger('debug', logStream),
    });

    try {
      // 1. New account receives DEFAULT_PROFILE_REMINDERS in download-set.
      const anonRes = await app.inject({
        method: 'POST',
        url: '/v1/accounts/anonymous',
      });
      expect(anonRes.statusCode).toBe(201);
      const { accountId, tokens } = anonRes.json() as {
        accountId: string;
        tokens: { accessToken: string; refreshToken: string };
      };
      const authHeader = { authorization: `Bearer ${tokens.accessToken}` };

      // Register a dietary restriction to confirm reminders.set and download-set logs obey A13.
      const restrictionRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: {
          operations: [
            {
              opId: randomUUID(),
              type: 'restriction.register',
              createdAt: '2026-11-29T14:00:00.000Z',
              payload: {
                restrictionType: 'lactose',
                consentAt: '2026-11-29T14:00:00.000Z',
              },
            },
          ],
        },
      });
      expect(restrictionRes.statusCode).toBe(200);

      const initialDownloadRes = await app.inject({
        method: 'GET',
        url: '/v1/sync/download-set',
        headers: authHeader,
      });
      expect(initialDownloadRes.statusCode).toBe(200);
      const initialDownload = initialDownloadRes.json() as DownloadSetProfileRemindersBody;
      expect(initialDownload.profile.reminders).toEqual(DEFAULT_PROFILE_REMINDERS);

      // 2. Valid reminders.set confirms, deduplicates `types`, and invalidates 304 version hash.
      nowMs += 10_000;
      const setOpId = randomUUID();
      const setOperation = {
        opId: setOpId,
        type: 'reminders.set',
        createdAt: '2026-11-29T14:00:10.000Z',
        payload: {
          active: true,
          types: ['purchase', 'preparation', 'purchase'],
          frequency: ['two_days_before', 'day_before', 'on_day'],
          time: '19:15',
        },
      };

      const setRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: { operations: [setOperation] },
      });
      expect(setRes.statusCode).toBe(200);
      expect(setRes.json()).toEqual({
        results: [{ opId: setOpId, status: 'confirmed', repeated: false }],
        minPackageVersion: PACKAGE_VERSION,
      });

      const updatedRowBeforeReplay = await dbClient.pool.query<{ updated_at: Date }>(
        'SELECT updated_at FROM profile_users WHERE id = $1',
        [accountId],
      );
      const firstUpdatedAtIso = updatedRowBeforeReplay.rows[0]?.updated_at.toISOString();
      expect(firstUpdatedAtIso).toBe('2026-11-29T14:00:10.000Z');

      const afterSetDownloadRes = await app.inject({
        method: 'GET',
        url: `/v1/sync/download-set?version=${initialDownload.version}`,
        headers: authHeader,
      });
      expect(afterSetDownloadRes.statusCode).toBe(200);
      const afterSetDownload = afterSetDownloadRes.json() as DownloadSetProfileRemindersBody;
      expect(afterSetDownload.version).not.toBe(initialDownload.version);
      expect(afterSetDownload.profile.reminders).toEqual({
        active: true,
        types: ['purchase', 'preparation'],
        frequency: ['two_days_before', 'day_before', 'on_day'],
        time: '19:15',
      });

      const notModifiedRes = await app.inject({
        method: 'GET',
        url: `/v1/sync/download-set?version=${afterSetDownload.version}`,
        headers: authHeader,
      });
      expect(notModifiedRes.statusCode).toBe(304);

      // 3. Re-sending the exact same opId returns repeated: true without reapplying.
      nowMs += 60_000;
      const replayRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: { operations: [setOperation] },
      });
      expect(replayRes.statusCode).toBe(200);
      expect(replayRes.json()).toEqual({
        results: [{ opId: setOpId, status: 'confirmed', repeated: true }],
        minPackageVersion: PACKAGE_VERSION,
      });

      const updatedRowAfterReplay = await dbClient.pool.query<{ updated_at: Date }>(
        'SELECT updated_at FROM profile_users WHERE id = $1',
        [accountId],
      );
      expect(updatedRowAfterReplay.rows[0]?.updated_at.toISOString()).toBe(firstUpdatedAtIso);

      // Reusing opId with a different payload returns 422 key-reused.
      const keyReusedRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: {
          operations: [
            {
              ...setOperation,
              payload: {
                active: false,
                types: ['preparation'],
                frequency: ['on_day'],
                time: '09:00',
              },
            },
          ],
        },
      });
      expect(keyReusedRes.statusCode).toBe(200);
      expect(keyReusedRes.json()).toMatchObject({
        results: [
          {
            opId: setOpId,
            status: 'rejected',
            repeated: false,
            error: { type: 'key-reused', status: 422 },
          },
        ],
      });

      // 4. Setting active: false replaces all four fields and preserves types/frequency/time.
      const disableOpId = randomUUID();
      const disableRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: {
          operations: [
            {
              opId: disableOpId,
              type: 'reminders.set',
              createdAt: '2026-11-29T14:02:00.000Z',
              payload: {
                active: false,
                types: ['purchase'],
                frequency: ['day_before'],
                time: '08:30',
              },
            },
          ],
        },
      });
      expect(disableRes.statusCode).toBe(200);
      expect(disableRes.json()).toEqual({
        results: [{ opId: disableOpId, status: 'confirmed', repeated: false }],
        minPackageVersion: PACKAGE_VERSION,
      });

      const afterDisableDownloadRes = await app.inject({
        method: 'GET',
        url: '/v1/sync/download-set',
        headers: authHeader,
      });
      expect(afterDisableDownloadRes.statusCode).toBe(200);
      expect(
        (afterDisableDownloadRes.json() as DownloadSetProfileRemindersBody).profile.reminders,
      ).toEqual({
        active: false,
        types: ['purchase'],
        frequency: ['day_before'],
        time: '08:30',
      });

      // 5. Invalid frequency (empty, unknown, duplicate) and malformed time (24:00, 9:00) -> rejected.
      const invalidCases = [
        { active: true, types: ['preparation'], frequency: [], time: '09:00' },
        { active: true, types: ['preparation'], frequency: ['monthly'], time: '09:00' },
        { active: true, types: ['preparation'], frequency: ['on_day', 'on_day'], time: '09:00' },
        { active: true, types: ['preparation'], frequency: ['on_day'], time: '24:00' },
        { active: true, types: ['preparation'], frequency: ['on_day'], time: '9:00' },
      ];

      const invalidOperations = invalidCases.map((payload) => ({
        opId: randomUUID(),
        type: 'reminders.set',
        createdAt: '2026-11-29T14:03:00.000Z',
        payload,
      }));

      const invalidBatchRes = await app.inject({
        method: 'POST',
        url: '/v1/sync/operations',
        headers: authHeader,
        payload: { operations: invalidOperations },
      });
      expect(invalidBatchRes.statusCode).toBe(200);
      const invalidResults = (
        invalidBatchRes.json() as {
          results: Array<{
            opId: string;
            status: string;
            repeated: boolean;
            error?: { type: string; status: number };
          }>;
        }
      ).results;
      expect(invalidResults).toHaveLength(invalidCases.length);
      for (const item of invalidResults) {
        expect(item).toMatchObject({
          status: 'rejected',
          repeated: false,
          error: { type: 'business-rule', status: 422 },
        });
      }

      // Stored values remain intact after rejected operations.
      const unchangedDownloadRes = await app.inject({
        method: 'GET',
        url: '/v1/sync/download-set',
        headers: authHeader,
      });
      expect(
        (unchangedDownloadRes.json() as DownloadSetProfileRemindersBody).profile.reminders,
      ).toEqual({
        active: false,
        types: ['purchase'],
        frequency: ['day_before'],
        time: '08:30',
      });

      // A13 check: zero leaks of dietary restrictions, tokens, or encryption keys in logs.
      const allLogs = logChunks.join('');
      expect(allLogs.length).toBeGreaterThan(0);
      expect(allLogs).not.toContain('lactose');
      expect(allLogs).not.toContain(tokens.accessToken);
      expect(allLogs).not.toContain(tokens.refreshToken);
      expect(allLogs).not.toContain(keyBase64);
    } finally {
      await app.close();
    }
  });

  it('0005_profile_reminders.sql: upgrades legacy text/null reminder_frequency and empty unconfigured reminder_types cleanly', async () => {
    const migrationPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../drizzle/0005_profile_reminders.sql',
    );
    const migrationSql = await readFile(migrationPath, 'utf8');
    const statements = migrationSql
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);

    const pgClient = await dbClient.pool.connect();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query('CREATE SCHEMA tmp_migration_0005_check');
      await pgClient.query('SET LOCAL search_path TO tmp_migration_0005_check, public');

      // Reproduce pre-0005 `profile_users` table definition from 0001_identity_profile_sync.sql.
      await pgClient.query(`
        CREATE TABLE "profile_users" (
          "id" uuid PRIMARY KEY NOT NULL,
          "name" text,
          "culinary_preferences" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "reminder_active" boolean DEFAULT false NOT NULL,
          "reminder_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "reminder_frequency" text,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )
      `);

      const nullLegacyId = randomUUID();
      const textLegacyId = randomUUID();
      await pgClient.query(
        `INSERT INTO "profile_users" ("id", "reminder_frequency") VALUES ($1, NULL), ($2, 'daily')`,
        [nullLegacyId, textLegacyId],
      );

      for (const statement of statements) {
        await pgClient.query(statement);
      }

      const freshUserId = randomUUID();
      await pgClient.query(`INSERT INTO "profile_users" ("id") VALUES ($1)`, [freshUserId]);

      const upgraded = await pgClient.query<{
        id: string;
        reminder_active: boolean;
        reminder_types: string[];
        reminder_frequency: string[];
        reminder_time: string;
      }>(
        `SELECT id, reminder_active, reminder_types, reminder_frequency, reminder_time
         FROM "profile_users"
         ORDER BY created_at, id`,
      );

      expect(upgraded.rows).toHaveLength(3);
      for (const row of upgraded.rows) {
        expect(row).toMatchObject({
          reminder_active: false,
          reminder_types: ['preparation'],
          reminder_frequency: ['on_day'],
          reminder_time: '09:00',
        });
      }
    } finally {
      await pgClient.query('ROLLBACK');
      pgClient.release();
    }
  });
});
