import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import {
  HttpError,
  NetworkUnavailableError,
  SessionExpiredError,
  SessionLostError,
} from '../../src/core/network/http-errors';
import { createFakeFetch, neverResponds, offlineFetch } from '../support/fake-fetch';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

const BASE_URL = 'http://api.test';
const NOW = new Date('2026-11-23T12:00:00.000Z');
const DOWNLOAD_SET = 'GET /v1/sync/download-set';
const REFRESH = 'POST /v1/sessions/refresh';

function client(
  fetchImpl: typeof fetch,
  tokens = createFakeTokenStore(tokenPair('1')),
  onSessionLost?: () => void,
) {
  const http = createFetchHttpClient({
    baseUrl: BASE_URL,
    fetch: fetchImpl,
    tokenStore: tokens,
    packageVersion: PACKAGE_VERSION,
    now: () => NOW,
    onSessionLost,
  });
  return { http, tokens };
}

/** Accepts only `access-<n>` as the current valid access token. */
function authorizedOnly(validToken: string) {
  return (request: { headers: Record<string, string> }) =>
    request.headers.Authorization === `Bearer ${validToken}`
      ? { status: 304 }
      : { status: 401, body: { type: 'unauthenticated', title: 'x', status: 401 } };
}

describe('HttpClient (ADR-007, A7, X-Allergen-Package-Version)', () => {
  it('sends X-Allergen-Package-Version on public and authenticated calls', async () => {
    const fake = createFakeFetch({
      'GET /v1/health': () => ({ status: 200, body: { status: 'ok' } }),
      [DOWNLOAD_SET]: () => ({ status: 304 }),
    });
    const { http } = client(fake.fetch);

    await http.call('checkHealth', {});
    await http.call('getDownloadSet', {});

    expect(fake.requests.map((r) => r.headers['X-Allergen-Package-Version'])).toEqual([
      PACKAGE_VERSION,
      PACKAGE_VERSION,
    ]);
    expect(fake.requests[0]?.headers.Authorization).toBeUndefined();
    expect(fake.requests[1]?.headers.Authorization).toBe('Bearer access-1');
  });

  it('refreshes a rejected access token transparently and retries once', async () => {
    const fake = createFakeFetch({
      [DOWNLOAD_SET]: authorizedOnly('access-2'),
      [REFRESH]: () => ({ status: 200, body: tokenPair('2') }),
    });
    const { http, tokens } = client(fake.fetch);

    const response = await http.call('getDownloadSet', {});

    expect(response.status).toBe(304);
    expect(fake.requests.find((r) => r.url.endsWith('/refresh'))?.body).toEqual({
      refreshToken: 'refresh-1',
    });
    expect(tokens.current).toEqual(tokenPair('2'));
  });

  it('refreshes before calling when the access token is already expired', async () => {
    const fake = createFakeFetch({
      [DOWNLOAD_SET]: authorizedOnly('access-2'),
      [REFRESH]: () => ({ status: 200, body: tokenPair('2') }),
    });
    const expired = createFakeTokenStore(tokenPair('1', '2026-11-23T11:59:00.000Z'));
    const { http } = client(fake.fetch, expired);

    await http.call('getDownloadSet', {});

    expect(fake.requests.map((r) => r.url.replace(BASE_URL, ''))).toEqual([
      '/v1/sessions/refresh',
      '/v1/sync/download-set',
    ]);
  });

  it('shares one refresh between concurrent calls (refresh tokens are single-use, R13)', async () => {
    const fake = createFakeFetch({
      [DOWNLOAD_SET]: authorizedOnly('access-2'),
      [REFRESH]: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { status: 200, body: tokenPair('2') };
      },
    });
    const { http } = client(fake.fetch);

    await Promise.all([
      http.call('getDownloadSet', {}),
      http.call('getDownloadSet', {}),
      http.call('getDownloadSet', {}),
    ]);

    expect(fake.requests.filter((r) => r.url.endsWith('/refresh'))).toHaveLength(1);
  });

  describe('refused refresh (#168)', () => {
    const INVALID_REFRESH = { type: 'invalid-refresh', title: 'x', status: 401 };

    it('marks the session lost, notifies once and throws SessionLostError', async () => {
      const fake = createFakeFetch({
        [DOWNLOAD_SET]: authorizedOnly('never'),
        [REFRESH]: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return { status: 401, body: INVALID_REFRESH };
        },
      });
      const onSessionLost = jest.fn();
      const { http, tokens } = client(fake.fetch, undefined, onSessionLost);

      const results = await Promise.allSettled([
        http.call('getDownloadSet', {}),
        http.call('getDownloadSet', {}),
      ]);

      for (const result of results) {
        expect(result).toMatchObject({ status: 'rejected' });
        expect((result as PromiseRejectedResult).reason).toBeInstanceOf(SessionLostError);
      }
      expect(tokens.lost).toBe(true);
      expect(onSessionLost).toHaveBeenCalledTimes(1);
      expect(fake.requests.filter((r) => r.url.endsWith('/refresh'))).toHaveLength(1);
    });

    it('keeps SessionLostError compatible with callers handling SessionExpiredError', () => {
      expect(new SessionLostError()).toBeInstanceOf(SessionExpiredError);
    });

    it.each([
      ['a 401 without the invalid-refresh type', { status: 401, body: { type: 'x', status: 401 } }],
      [
        'invalid-refresh outside a problem+json body',
        { status: 401, body: INVALID_REFRESH, contentType: 'text/html' },
      ],
      ['a 5xx', { status: 503, body: { type: 'unavailable', title: 'x', status: 503 } }],
      ['a 429', { status: 429, body: { type: 'rate-limited', title: 'x', status: 429 } }],
    ])('treats %s as transient: tokens kept, no notice', async (_, reply) => {
      const fake = createFakeFetch({
        [DOWNLOAD_SET]: authorizedOnly('never'),
        [REFRESH]: () => reply,
      });
      const onSessionLost = jest.fn();
      const { http, tokens } = client(fake.fetch, undefined, onSessionLost);

      const error = await http.call('getDownloadSet', {}).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error).not.toBeInstanceOf(SessionExpiredError);
      expect(error).toMatchObject({ status: reply.status });
      expect(tokens.current).toEqual(tokenPair('1'));
      expect(tokens.lost).toBe(false);
      expect(onSessionLost).not.toHaveBeenCalled();
    });

    it('keeps the tokens when the refresh never reaches the API', async () => {
      const onSessionLost = jest.fn();
      const expired = createFakeTokenStore(tokenPair('1', '2026-11-23T11:59:00.000Z'));
      const { http, tokens } = client(offlineFetch, expired, onSessionLost);

      await expect(http.call('getDownloadSet', {})).rejects.toBeInstanceOf(NetworkUnavailableError);
      expect(tokens.current).not.toBeNull();
      expect(onSessionLost).not.toHaveBeenCalled();
    });

    it('never lets a call started before the loss retry with the next account (epoch)', async () => {
      // Call A gets a 401 late; meanwhile call B lost the session and a new account was written.
      let releaseA: () => void = () => undefined;
      const aBlocked = new Promise<void>((resolve) => {
        releaseA = resolve;
      });
      let downloadCalls = 0;
      const fake = createFakeFetch({
        [DOWNLOAD_SET]: async () => {
          downloadCalls += 1;
          if (downloadCalls === 1) await aBlocked;
          return { status: 401, body: { type: 'unauthenticated', title: 'x', status: 401 } };
        },
        [REFRESH]: () => ({ status: 401, body: INVALID_REFRESH }),
      });
      const onSessionLost = jest.fn();
      const { http, tokens } = client(fake.fetch, undefined, onSessionLost);

      const a = http.call('getDownloadSet', {}).catch((e: unknown) => e);
      await expect(http.call('getDownloadSet', {})).rejects.toBeInstanceOf(SessionLostError);
      await tokens.write(tokenPair('new-account'));
      releaseA();

      expect(await a).toBeInstanceOf(SessionLostError);
      expect(onSessionLost).toHaveBeenCalledTimes(1);
      expect(
        fake.requests.filter((r) => r.headers.Authorization === 'Bearer access-new-account'),
      ).toHaveLength(0);
    });
  });

  it('never replays a spent refresh token after another call already ended the session', async () => {
    const fake = createFakeFetch({
      [DOWNLOAD_SET]: authorizedOnly('never'),
      [REFRESH]: () => ({ status: 200, body: tokenPair('2') }),
    });
    // First read sees the session; by the time our 401 arrives, a concurrent refusal cleared it.
    const tokens = createFakeTokenStore(tokenPair('1'));
    const firstRead = tokens.read;
    tokens.read = async () => {
      const pair = await firstRead();
      await tokens.clear();
      return pair;
    };
    const { http } = client(fake.fetch, tokens);

    await expect(http.call('getDownloadSet', {})).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fake.requests.filter((r) => r.url.endsWith('/refresh'))).toHaveLength(0);
  });

  it('throws SessionExpiredError without calling the API when there is no session', async () => {
    const fake = createFakeFetch({});
    const { http } = client(fake.fetch, createFakeTokenStore(null));

    await expect(http.call('getDownloadSet', {})).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fake.requests).toHaveLength(0);
  });

  it('maps a failed fetch to NetworkUnavailableError', async () => {
    const { http } = client(offlineFetch);

    await expect(http.call('checkHealth', {})).rejects.toBeInstanceOf(NetworkUnavailableError);
  });

  it('maps error statuses to HttpError carrying the Problem body', async () => {
    const problem = { type: 'validation', title: 'Inválido', status: 400 };
    const fake = createFakeFetch({ [DOWNLOAD_SET]: () => ({ status: 400, body: problem }) });
    const { http } = client(fake.fetch);

    const error = await http.call('getDownloadSet', {}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 400, problem });
  });

  it('fills path parameters and query strings', async () => {
    const fake = createFakeFetch({
      'GET /v1/recipes/abc': () => ({ status: 200, body: {} }),
      [DOWNLOAD_SET]: () => ({ status: 304 }),
    });
    const { http } = client(fake.fetch);

    await http.call('getRecipe', { path: { dishId: 'abc' } });
    await http.call('getDownloadSet', { query: { version: 'v 1' } });

    expect(fake.requests.map((r) => r.url)).toEqual([
      `${BASE_URL}/v1/recipes/abc`,
      `${BASE_URL}/v1/sync/download-set?version=v+1`,
    ]);
  });

  it('sends operation header parameters such as Idempotency-Key without dropping its own', async () => {
    const fake = createFakeFetch({
      'POST /v1/suggestions/s-1/discard': () => ({ status: 204 }),
    });
    const { http } = client(fake.fetch);

    await http.call('discardSuggestion', {
      path: { suggestionId: 's-1' },
      header: { 'Idempotency-Key': 'key-1' },
    });

    expect(fake.requests[0]?.headers).toMatchObject({
      'Idempotency-Key': 'key-1',
      Authorization: 'Bearer access-1',
      'X-Allergen-Package-Version': PACKAGE_VERSION,
    });
  });

  describe('request timeouts (#176)', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      [
        'checkHealth',
        'GET /v1/health',
        (http: ReturnType<typeof client>['http']) => http.call('checkHealth', {}),
      ],
      [
        'createAnonymousAccount',
        'POST /v1/accounts/anonymous',
        (http: ReturnType<typeof client>['http']) => http.call('createAnonymousAccount', {}),
      ],
      [
        'createPlan',
        'POST /v1/plans',
        (http: ReturnType<typeof client>['http']) =>
          http.call('createPlan', {
            body: { id: 'plan-1', period: 'week', startDate: '2026-11-30' },
            header: { 'Idempotency-Key': 'plan-key-1' },
          }),
      ],
    ])(
      'times out %s at 15 s with NetworkUnavailableError carrying cause',
      async (_, route, invoke) => {
        const fake = createFakeFetch({ [route]: neverResponds });
        const { http } = client(fake.fetch);
        let settled: unknown = null;

        const pending = invoke(http).catch((error: unknown) => {
          settled = error;
        });

        await jest.advanceTimersByTimeAsync(14_999);
        expect(settled).toBeNull();

        await jest.advanceTimersByTimeAsync(1);
        await pending;

        expect(settled).toBeInstanceOf(NetworkUnavailableError);
        expect((settled as Error & { cause?: unknown }).cause).toBeDefined();
        expect(jest.getTimerCount()).toBe(0);
      },
    );

    it.each([
      [
        'getDownloadSet',
        DOWNLOAD_SET,
        (http: ReturnType<typeof client>['http']) => http.call('getDownloadSet', {}),
      ],
      [
        'sendOperations',
        'POST /v1/sync/operations',
        (http: ReturnType<typeof client>['http']) =>
          http.call('sendOperations', {
            body: { operations: [] },
          }),
      ],
    ])(
      'allows %s up to 60 s before failing with NetworkUnavailableError',
      async (_, route, invoke) => {
        const fake = createFakeFetch({ [route]: neverResponds });
        const { http } = client(fake.fetch);
        let settled: unknown = null;

        const pending = invoke(http).catch((error: unknown) => {
          settled = error;
        });

        await jest.advanceTimersByTimeAsync(59_999);
        expect(settled).toBeNull();

        await jest.advanceTimersByTimeAsync(1);
        await pending;

        expect(settled).toBeInstanceOf(NetworkUnavailableError);
        expect((settled as Error & { cause?: unknown }).cause).toBeDefined();
        expect(jest.getTimerCount()).toBe(0);
      },
    );

    it('applies the deadline across headers and body even if response.json() ignores signal', async () => {
      const fake = createFakeFetch({
        'GET /v1/health': async () => {
          await new Promise((resolve) => setTimeout(resolve, 5_000));
          return { status: 200, json: () => new Promise(() => undefined) };
        },
      });
      const { http } = client(fake.fetch);
      let settled: unknown = null;

      const pending = http.call('checkHealth', {}).catch((error: unknown) => {
        settled = error;
      });

      await jest.advanceTimersByTimeAsync(14_999);
      expect(settled).toBeNull();

      await jest.advanceTimersByTimeAsync(1);
      await pending;

      expect(settled).toBeInstanceOf(NetworkUnavailableError);
      expect((settled as Error & { cause?: unknown }).cause).toBeDefined();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('throws NetworkUnavailableError when an error body stalls past the deadline', async () => {
      const fake = createFakeFetch({
        'GET /v1/health': async () => {
          await new Promise((resolve) => setTimeout(resolve, 5_000));
          return { status: 503, json: () => new Promise(() => undefined) };
        },
      });
      const { http } = client(fake.fetch);
      let settled: unknown = null;

      const pending = http.call('checkHealth', {}).catch((error: unknown) => {
        settled = error;
      });

      await jest.advanceTimersByTimeAsync(15_000);
      await pending;

      expect(settled).toBeInstanceOf(NetworkUnavailableError);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('does not mask a malformed JSON body as NetworkUnavailableError when not timed out', async () => {
      const fake = createFakeFetch({
        'GET /v1/health': () => ({
          status: 200,
          json: async () => {
            throw new SyntaxError('Unexpected token <');
          },
        }),
      });
      const { http } = client(fake.fetch);

      await expect(http.call('checkHealth', {})).rejects.toBeInstanceOf(SyntaxError);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('clears the timeout timer when a response arrives before the deadline', async () => {
      const fake = createFakeFetch({
        'GET /v1/health': async () => {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
          return { status: 200, body: { status: 'ok' } };
        },
      });
      const { http } = client(fake.fetch);

      const pending = http.call('checkHealth', {});
      await jest.advanceTimersByTimeAsync(2_000);
      const response = await pending;

      expect(response).toEqual({ status: 200, data: { status: 'ok' } });
      expect(jest.getTimerCount()).toBe(0);
    });

    it('treats a timed-out refresh as transient: keeps tokens, skips onSessionLost and allows retry', async () => {
      let attempt = 0;
      const fake = createFakeFetch({
        [DOWNLOAD_SET]: authorizedOnly('access-2'),
        [REFRESH]: () => {
          attempt += 1;
          return attempt === 1 ? neverResponds({} as never) : { status: 200, body: tokenPair('2') };
        },
      });
      const onSessionLost = jest.fn();
      const expired = createFakeTokenStore(tokenPair('1', '2026-11-23T11:59:00.000Z'));
      const { http, tokens } = client(fake.fetch, expired, onSessionLost);

      const first = http.call('getDownloadSet', {}).catch((error: unknown) => error);
      await jest.advanceTimersByTimeAsync(15_000);
      const error = await first;

      expect(error).toBeInstanceOf(NetworkUnavailableError);
      expect(tokens.current).toEqual(tokenPair('1', '2026-11-23T11:59:00.000Z'));
      expect(tokens.lost).toBe(false);
      expect(onSessionLost).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);

      // Next attempt reuses the spent refresh token (still inside ADR-007 60 s grace window).
      const second = await http.call('getDownloadSet', {});
      expect(second.status).toBe(304);
      expect(tokens.current).toEqual(tokenPair('2'));
      expect(onSessionLost).not.toHaveBeenCalled();
    });
  });
});
