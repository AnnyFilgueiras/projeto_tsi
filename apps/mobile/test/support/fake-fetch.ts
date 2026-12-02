export interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly signal?: AbortSignal | null;
}

export interface FakeReply {
  readonly status: number;
  readonly body?: unknown;
  /** Defaults to `application/problem+json` for error bodies, as the API answers (RFC 9457). */
  readonly contentType?: string;
  /** Custom `response.json()` implementation for testing slow or malformed bodies. */
  readonly json?: () => Promise<unknown>;
}

type Handler = (request: RecordedRequest) => FakeReply | Promise<FakeReply>;

function abortError(): Error {
  return Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
}

function raceWithSignal<T>(work: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(abortError());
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

/**
 * Programmable `fetch` double: routes by "METHOD /path" and records every request so tests can
 * assert on headers and call counts without a network.
 */
export function createFakeFetch(routes: Record<string, Handler>) {
  const requests: RecordedRequest[] = [];

  const fetchImpl = jest.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const request: RecordedRequest = {
      method: init.method ?? 'GET',
      url: input,
      headers: { ...(init.headers as Record<string, string>) },
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init.signal,
    };
    requests.push(request);

    const handler = routes[`${request.method} ${url.pathname}`];
    if (!handler) {
      throw new Error(`Unexpected request ${request.method} ${url.pathname}`);
    }
    const reply = await raceWithSignal(Promise.resolve(handler(request)), init.signal);
    const ok = reply.status >= 200 && reply.status < 300;
    const contentType =
      reply.contentType ??
      (reply.body === undefined && !reply.json
        ? null
        : ok
          ? 'application/json'
          : 'application/problem+json');
    return {
      status: reply.status,
      ok,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null),
      },
      json: () => (reply.json ? reply.json() : Promise.resolve(reply.body)),
    } as unknown as Response;
  });

  return { fetch: fetchImpl as unknown as typeof fetch, requests };
}

/** Handler whose response never arrives, used to verify request timeouts. */
export const neverResponds: Handler = () => new Promise<FakeReply>(() => undefined);

/** `fetch` that fails like a device with no connectivity (TypeError: Network request failed). */
export const offlineFetch = (async () => {
  throw new TypeError('Network request failed');
}) as unknown as typeof fetch;
