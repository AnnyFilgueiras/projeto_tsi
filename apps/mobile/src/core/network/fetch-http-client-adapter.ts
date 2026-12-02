import {
  API_ROUTES,
  type ApiCallOptions,
  type ApiOperationId,
  type ApiResponse,
  type ApiRoute,
  type HttpClient,
} from './http-client';
import {
  HttpError,
  NetworkUnavailableError,
  SessionExpiredError,
  SessionLostError,
  type Problem,
} from './http-errors';
import type { TokenPair, TokenStore } from './token-store';

export interface FetchHttpClientDeps {
  readonly baseUrl: string;
  readonly fetch: typeof fetch;
  readonly tokenStore: TokenStore;
  /** `PACKAGE_VERSION` from @panelada/allergen-rules/rules; the API answers with minPackageVersion. */
  readonly packageVersion: string;
  readonly now: () => Date;
  /**
   * The server refused the refresh token for good (#168). Called once per refused refresh, without
   * awaiting: the composition root starts the restart flow; the caller still gets SessionLostError.
   */
  readonly onSessionLost?: () => void;
}

// Refresh slightly early so a token does not expire between our check and the server's.
const EXPIRY_SKEW_MS = 30_000;
// Sync payloads can be large on weak mobile networks (#176); everything else (including refresh,
// well inside ADR-007's 60 s grace window) fails fast at 15 s.
const DEFAULT_TIMEOUT_MS = 15_000;
const LONG_TIMEOUT_MS = 60_000;
const LONG_TIMEOUT_OPERATIONS = new Set<ApiOperationId>(['getDownloadSet', 'sendOperations']);

interface ReceivedResponse {
  readonly status: number;
  readonly ok: boolean;
  readonly isProblemJson: boolean;
  readonly body: unknown;
}

/** Concrete `HttpClient` over `fetch` (A8: instantiated only in src/app/composition). */
export function createFetchHttpClient(deps: FetchHttpClientDeps): HttpClient {
  // Refresh tokens are single-use and rotating (ADR-007, R13): concurrent 401s must share one
  // refresh, otherwise the second request would replay a spent token outside the grace window
  // and revoke the whole token family.
  let refreshing: Promise<TokenPair> | null = null;
  // Bumped when the session is lost. A call that started under an older epoch must not retry with
  // whatever pair is stored now: that would belong to the next account (#168).
  let epoch = 0;

  async function send(
    operationId: ApiOperationId,
    options: ApiCallOptions<ApiOperationId>,
    accessToken?: string,
  ): Promise<ReceivedResponse> {
    const route: ApiRoute = API_ROUTES[operationId];
    // Contract headers go first so the client's own headers can never be overridden by a caller.
    const headers: Record<string, string> = {
      ...((options.header ?? {}) as Record<string, string>),
      Accept: 'application/json',
      'X-Allergen-Package-Version': deps.packageVersion,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const controller = new AbortController();
    const timeoutMs = LONG_TIMEOUT_OPERATIONS.has(operationId)
      ? LONG_TIMEOUT_MS
      : DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response: Response;
      try {
        response = await raceWithAbort(
          deps.fetch(buildUrl(deps.baseUrl, route.path, options), {
            method: route.method,
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            signal: controller.signal,
          }),
          controller.signal,
        );
      } catch (error) {
        throw new NetworkUnavailableError('API unreachable', { cause: error });
      }

      if (response.status === 204 || response.status === 304) {
        return { status: response.status, ok: response.ok, isProblemJson: false, body: null };
      }

      if (!response.ok) {
        return {
          status: response.status,
          ok: false,
          isProblemJson: isProblemJson(response),
          body: await readProblem(response, controller.signal),
        };
      }

      try {
        return {
          status: response.status,
          ok: true,
          isProblemJson: false,
          body: await raceWithAbort(response.json(), controller.signal),
        };
      } catch (error) {
        if (controller.signal.aborted) {
          throw new NetworkUnavailableError('API unreachable', { cause: error });
        }
        throw error;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  function refresh(spent: TokenPair): Promise<TokenPair> {
    refreshing ??= (async () => {
      const response = await send('refreshSession', {
        body: { refreshToken: spent.refreshToken },
      });
      if (!response.ok) {
        const problem = response.body as Problem | undefined;
        // Only an explicit `invalid-refresh` ends the account; any other 401 (a proxy, a captive
        // portal) is transient and keeps the tokens, or a hiccup would wipe the local copy.
        if (
          response.status === 401 &&
          response.isProblemJson &&
          problem?.type === 'invalid-refresh'
        ) {
          await deps.tokenStore.markLost();
          epoch += 1;
          deps.onSessionLost?.();
          throw new SessionLostError(problem);
        }
        throw new HttpError(response.status, problem);
      }
      const pair = response.body as TokenPair;
      await deps.tokenStore.write(pair);
      return pair;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function currentTokens(): Promise<TokenPair> {
    const tokens = await deps.tokenStore.read();
    if (!tokens) {
      throw new SessionExpiredError();
    }
    const expiresAt = Date.parse(tokens.expiresAt);
    return expiresAt - deps.now().getTime() <= EXPIRY_SKEW_MS ? refresh(tokens) : tokens;
  }

  return {
    async call(operationId, options) {
      const route: ApiRoute = API_ROUTES[operationId];
      if (!route.authenticated) {
        return parse(await send(operationId, options));
      }

      const startedAt = epoch;
      const used = await currentTokens();
      let response = await send(operationId, options, used.accessToken);
      if (response.status === 401) {
        if (epoch !== startedAt) {
          throw new SessionLostError();
        }
        // Another call may have rotated the pair (reuse it) or ended the session (stop: replaying
        // our spent refresh token outside the grace window would revoke the family, ADR-007).
        const latest = await deps.tokenStore.read();
        if (epoch !== startedAt) {
          throw new SessionLostError();
        }
        if (!latest) {
          throw new SessionExpiredError();
        }
        const fresh = latest.accessToken !== used.accessToken ? latest : await refresh(latest);
        response = await send(operationId, options, fresh.accessToken);
      }
      return parse(response);
    },
  };
}

function buildUrl(
  baseUrl: string,
  template: string,
  options: ApiCallOptions<ApiOperationId>,
): string {
  const pathParams = (options.path ?? {}) as Record<string, string>;
  const path = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = pathParams[name];
    if (value === undefined) {
      throw new Error(`Missing path parameter "${name}" for ${template}`);
    }
    return encodeURIComponent(value);
  });

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries((options.query ?? {}) as Record<string, unknown>)) {
    if (value !== undefined && value !== null) {
      query.append(key, String(value));
    }
  }
  const search = query.toString();
  return `${baseUrl.replace(/\/$/, '')}${path}${search ? `?${search}` : ''}`;
}

function parse<K extends ApiOperationId>(response: ReceivedResponse): ApiResponse<K> {
  if (response.status === 204 || response.status === 304) {
    return { status: response.status, data: null };
  }
  if (!response.ok) {
    const problem = response.body as Problem | undefined;
    if (response.status === 401) {
      throw new SessionExpiredError(problem);
    }
    throw new HttpError(response.status, problem);
  }
  return { status: response.status, data: response.body as ApiResponse<K>['data'] };
}

function isProblemJson(response: Response): boolean {
  return response.headers?.get('content-type')?.includes('application/problem+json') ?? false;
}

async function readProblem(response: Response, signal: AbortSignal): Promise<Problem | undefined> {
  try {
    return (await raceWithAbort(response.json(), signal)) as Problem;
  } catch (error) {
    if (signal.aborted) {
      throw new NetworkUnavailableError('API unreachable', { cause: error });
    }
    return undefined;
  }
}

/**
 * Enforces the request deadline even if a runtime's `response.json()` ignores `AbortSignal`
 * after headers arrive (#176).
 */
function raceWithAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const abortError = () =>
    signal.reason instanceof Error
      ? signal.reason
      : Object.assign(new Error('Request timed out'), { name: 'AbortError' });

  if (signal.aborted) {
    return Promise.reject(abortError());
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}
