import { Writable } from 'node:stream';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../../src/app.js';
import { createSyncModule } from '../../src/cross-cutting/sync/index.js';
import type { DatabaseClient } from '../../src/db/client.js';
import type { AuthGuard } from '../../src/shared/auth.js';
import { createTechnicalLogger } from '../../src/support/technical-log/logger.js';

function createLogCapture() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return {
    logger: createTechnicalLogger('debug', destination),
    read: () => chunks.join(''),
  };
}

describe('Global Fastify setErrorHandler RFC 9457 4xx mapping (MVP-04A D4, A13)', () => {
  it('maps native Fastify 415 Unsupported Media Type to application/problem+json with status 415', async () => {
    const app = buildApp({ checkDatabaseHealth: async () => true });
    app.post('/__test-json', async () => ({ ok: true }));

    const response = await app.inject({
      method: 'POST',
      url: '/__test-json',
      headers: { 'content-type': 'application/xml' },
      payload: '<secret>lactose</secret>',
    });

    expect(response.statusCode).toBe(415);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body.status).toBe(415);
    expect(body.type).toBe('unsupported-media-type');
    // A13: never echo request body fragments in error payloads.
    expect(JSON.stringify(body)).not.toContain('lactose');

    await app.close();
  });

  it('maps native Fastify 413 Payload Too Large to application/problem+json with status 413', async () => {
    const app = buildApp({ checkDatabaseHealth: async () => true });
    app.post('/__test-small', { bodyLimit: 16 }, async () => ({ ok: true }));

    const response = await app.inject({
      method: 'POST',
      url: '/__test-small',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ data: 'amendoim'.repeat(10) }),
    });

    expect(response.statusCode).toBe(413);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body.status).toBe(413);
    expect(body.type).toBe('payload-too-large');
    expect(JSON.stringify(body)).not.toContain('amendoim');

    await app.close();
  });
});

describe('Global Fastify Zod validation sanitization (A13, A05)', () => {
  const SENTINEL = 'restricao-secreta-sentinela';

  it('A13: never echoes invalid z.enum values in 400 Problem JSON or debug logs', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-enum',
      {
        schema: {
          body: z.object({
            restrictionType: z.enum(['leite', 'lactose', 'amendoim']),
          }),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/__test-enum',
      payload: { restrictionType: SENTINEL },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body).toMatchObject({
      type: 'validation',
      status: 400,
      errors: [
        {
          field: 'restrictionType',
          message: 'Valor não permitido para este campo.',
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    await app.close();
  });

  it('A13: never echoes invalid z.literal values in 400 Problem JSON or debug logs', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-literal',
      {
        schema: {
          body: z.object({
            consentFlag: z.literal('accepted'),
          }),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/__test-literal',
      payload: { consentFlag: SENTINEL },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body).toMatchObject({
      type: 'validation',
      status: 400,
      errors: [
        {
          field: 'consentFlag',
          message: 'Valor não permitido para este campo.',
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    await app.close();
  });

  it('A13: never echoes invalid z.union or unrecognized_keys values in 400 Problem JSON or debug logs', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-union-strict',
      {
        schema: {
          body: z
            .object({
              mode: z.union([z.literal('quick'), z.literal('full')]),
            })
            .strict(),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/__test-union-strict',
      payload: { mode: SENTINEL, [SENTINEL]: true },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body.type).toBe('validation');
    expect(body.status).toBe(400);
    expect(body.errors).toEqual(
      expect.arrayContaining([
        { field: 'mode', message: 'Valor não permitido para este campo.' },
        { field: 'body', message: 'Campo não reconhecido na requisição.' },
      ]),
    );
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    await app.close();
  });

  it('A13: sanitizes unsafe dynamic field segments and uses validationContext fallback for querystring', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-record',
      {
        schema: {
          body: z.object({
            metadata: z.record(z.number()),
          }),
        },
      },
      async () => ({ ok: true }),
    );

    typedApp.get(
      '/__test-query',
      {
        schema: {
          querystring: z.object({ limit: z.coerce.number().int().min(1) }).strict(),
        },
      },
      async () => ({ ok: true }),
    );

    const unsafeKey = `alergia secreta ${SENTINEL}`;
    const slashKey = `alergia/${SENTINEL}`;
    const recordRes = await app.inject({
      method: 'POST',
      url: '/__test-record',
      payload: { metadata: { [unsafeKey]: 'not-a-number', [slashKey]: 'also-invalid' } },
    });

    expect(recordRes.statusCode).toBe(400);
    const recordBody = recordRes.json();
    expect(recordBody.errors).toEqual([
      {
        field: 'metadata.[invalid_key]',
        message: 'Tipo de dado inválido para este campo.',
      },
      {
        field: 'metadata.[invalid_key]',
        message: 'Tipo de dado inválido para este campo.',
      },
    ]);
    expect(JSON.stringify(recordBody)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    const queryRes = await app.inject({
      method: 'GET',
      url: '/__test-query?limit=1&extra=1',
    });

    expect(queryRes.statusCode).toBe(400);
    const queryBody = queryRes.json();
    expect(queryBody.errors).toEqual([
      {
        field: 'querystring',
        message: 'Campo não reconhecido na requisição.',
      },
    ]);

    await app.close();
  });

  it('preserves 400 application/problem+json with errors[] for type, size, and UUID validation errors', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-standard',
      {
        schema: {
          body: z.object({
            score: z.number().int(),
            note: z.string().min(3),
            dishId: z.string().uuid(),
          }),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/__test-standard',
      payload: { score: 'dez', note: 'ab', dishId: 'not-a-uuid' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body).toMatchObject({
      type: 'validation',
      status: 400,
    });
    expect(body.errors).toEqual([
      { field: 'score', message: 'Tipo de dado inválido para este campo.' },
      { field: 'note', message: 'Valor abaixo do limite mínimo permitido.' },
      { field: 'dishId', message: 'Formato inválido para este campo.' },
    ]);

    await app.close();
  });

  it('A13: fails closed on custom .refine() messages so interpolated input never leaks', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const typedApp = app.withTypeProvider<ZodTypeProvider>();

    typedApp.post(
      '/__test-custom-refine',
      {
        schema: {
          body: z.object({
            tag: z.string().superRefine((val, ctx) => {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Valor proibido: ${val}`,
              });
            }),
          }),
        },
      },
      async () => ({ ok: true }),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/__test-custom-refine',
      payload: { tag: SENTINEL },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body).toMatchObject({
      type: 'validation',
      status: 400,
      errors: [{ field: 'tag', message: 'Valor inválido.' }],
    });
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    await app.close();
  });

  it('A13: never echoes invalid enum or extra keys in POST /v1/sync/operations envelope validation', async () => {
    const logs = createLogCapture();
    const app = buildApp({ checkDatabaseHealth: async () => true, logger: logs.logger });
    const authGuard: AuthGuard = {
      requireAuth: async (request) => {
        request.auth = {
          accountId: '11111111-1111-4111-8111-111111111111',
          role: 'user',
        };
      },
      requireRole: () => async () => undefined,
    };

    const syncModule = createSyncModule({
      dbClient: {} as DatabaseClient,
      authGuard,
      appliers: [],
    });
    syncModule.registerRoutes(app);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/sync/operations',
      payload: {
        operations: [
          {
            opId: '33333333-3333-4333-8333-333333333333',
            type: SENTINEL,
            createdAt: '2026-12-01T10:00:00Z',
            payload: {},
            [SENTINEL]: 'leaked',
          },
        ],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    expect(body.type).toBe('validation');
    expect(body.status).toBe(400);
    expect(body.errors).toEqual(
      expect.arrayContaining([
        { field: 'operations.0.type', message: 'Valor não permitido para este campo.' },
        { field: 'operations.0', message: 'Campo não reconhecido na requisição.' },
      ]),
    );
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(logs.read()).not.toContain(SENTINEL);

    await app.close();
  });
});
