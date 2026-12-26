/**
 * The transport: auth, idempotency, retry, and error mapping.
 *
 * This is the layer that decides how the SDK behaves when the network or the
 * API misbehaves, which is most of what separates a usable client from a thin
 * `fetch` wrapper.
 */
import { Connections } from './connections.js';
import {
  errorFromResponse,
  SeatLayerConnectionError,
  SeatLayerRateLimitError,
  type ApiErrorBody,
  type SeatLayerError,
} from './errors.js';
import {
  answerWaitMs,
  backoffMs,
  FIRST_READ_TIMEOUT_MS,
  isRetryableStatus,
  neverSent,
  SHORTEST_TRY_MS,
  type Repeat,
} from './retry.js';
import { VERSION } from './version.js';

export interface ClientOptions {
  /** `sk_live_…` or `sk_test_…`. Never expose this to a browser. */
  secretKey: string;
  /** Override for self-hosted or staging. Defaults to the public API. */
  baseUrl?: string;
  /** The most times one call is sent, the first included. Default 5. `1` turns repeats off. */
  maxRetries?: number;
  /** The time limit of one try, in ms. Default 30_000. The first try of a read gets at most 5_000. */
  timeoutMs?: number;
  /**
   * The time limit of the whole call, with every try and wait, in ms. Default
   * 60_000, or `timeoutMs` when that is longer. Only the wait a 429 asks for
   * may go past the default; a limit you set is never passed.
   */
  totalTimeoutMs?: number;
  /** Injectable for tests and for runtimes with a non-global fetch. */
  fetch?: typeof globalThis.fetch;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  /** JSON request body. Mutually exclusive with `rawBody`. */
  body?: unknown;
  /** Raw request body for binary endpoints such as event posters. */
  rawBody?: NonNullable<RequestInit['body']>;
  /** Content type for `rawBody`. Defaults to application/octet-stream. */
  contentType?: string;
  /**
   * Explicit Idempotency-Key. This never makes an otherwise unsupported
   * mutation retryable; only typed header-replay operations retry mutations.
   */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Observe the final HTTP response without consuming its body. */
  onResponse?: (response: Response) => void;
}

const DEFAULT_BASE_URL = 'https://api.seatlayer.io';
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_TOTAL_TIMEOUT_MS = 60_000;

/** The API's own charset for Idempotency-Key: ^[A-Za-z0-9._:-]{1,128}$ */
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function assertValidIdempotencyKey(key: string): void {
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new TypeError(
      `Invalid Idempotency-Key ${JSON.stringify(key)}: allowed characters are A-Z a-z 0-9 . _ : - and the length must be 1-128.`,
    );
  }
}

/** Seconds the server asked for, or `null` when it did not say. */
function parseRetryAfter(response: Response, body: ApiErrorBody): number | null {
  const header = response.headers.get('retry-after');
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  }
  // Fall back to the JSON field for routes that predate the headers.
  const field = body.retryAfterSeconds;
  if (typeof field === 'number' && Number.isFinite(field) && field >= 0) return field;
  return null;
}

/** A proxy can answer with HTML; that must not hide the real status behind a parse error. */
function parseErrorBody(text: string): ApiErrorBody {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === 'object' ? (parsed as ApiErrorBody) : {};
  } catch {
    return {};
  }
}

/** The typed error for a request that got no whole answer. */
function connectionFailure(
  method: string,
  path: string,
  options: RequestOptions,
  cause: unknown,
  idempotencyKey: string | null,
): SeatLayerConnectionError {
  // A caller-initiated abort is a decision, not a failure to retry.
  if (options.signal?.aborted) throw cause;
  return new SeatLayerConnectionError(
    `Request to ${method} ${path} failed: ${(cause as Error)?.message ?? 'unknown error'}`,
    cause,
    idempotencyKey,
  );
}

/** Wait, but stop at once when the caller aborts. */
function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class HttpClient {
  readonly baseUrl: string;
  /** Whether this client is pointed at test-mode or live-mode data. */
  readonly mode: 'live' | 'test' | 'unknown';

  #secretKey: string;
  #maxRetries: number;
  #timeoutMs: number;
  #totalTimeoutMs: number;
  /** A rate-limit wait adds to the default total time limit, never to one the caller chose. */
  #waitsOutRateLimits: boolean;
  #fetch: typeof globalThis.fetch;
  /** Only for the global `fetch`: a caller's own one has its own connections. */
  #connections: Connections | undefined;

  constructor(options: ClientOptions) {
    if (!options.secretKey) {
      throw new TypeError('A SeatLayer secret key is required.');
    }
    // Caught here rather than as a 401 three network round-trips later. The
    // pk_ case is worth its own message: it is the one people paste by mistake.
    if (options.secretKey.startsWith('pk_')) {
      throw new TypeError(
        'That is a publishable key. The server SDK needs a secret key (sk_live_… or sk_test_…).',
      );
    }
    if (!options.secretKey.startsWith('sk_')) {
      throw new TypeError('A SeatLayer secret key starts with sk_live_ or sk_test_.');
    }

    this.#secretKey = options.secretKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.#maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#totalTimeoutMs = options.totalTimeoutMs ?? Math.max(DEFAULT_TOTAL_TIMEOUT_MS, this.#timeoutMs);
    this.#waitsOutRateLimits = options.totalTimeoutMs === undefined;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#connections = options.fetch ? undefined : new Connections();
    this.mode = options.secretKey.startsWith('sk_test_')
      ? 'test'
      : options.secretKey.startsWith('sk_live_')
        ? 'live'
        : 'unknown';
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const isRead = /^(get|head)$/i.test(method);
    return (await this.#request<T>(method, path, options, isRead ? 'read' : 'once')).result;
  }

  /** Internal typed-operation path for mutations backed by exact HTTP replay. */
  postWithHeaderReplay<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.mutationWithHeaderReplay<T>('POST', path, options);
  }

  /** Internal typed-operation path for any mutation backed by exact header replay. */
  async mutationWithHeaderReplay<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    return (await this.#request<T>(method, path, options, 'replay')).result;
  }

  /**
   * Internal typed-operation path for a mutation whose body names what it does,
   * so the API does it once however often it arrives. `repeated` says that it
   * was sent more than once: the answer may then be about the earlier try.
   */
  postSafeToRepeat<T>(path: string, options: RequestOptions = {}): Promise<{ result: T; repeated: boolean }> {
    return this.#request<T>('POST', path, options, 'safe');
  }

  /**
   * Internal read for text downloads such as CSV exports. The success body is
   * returned as-is instead of being parsed as JSON; errors still map as usual.
   */
  async getText(path: string, options: RequestOptions = {}): Promise<string> {
    return (await this.#request<string>('GET', path, options, 'read', 'text')).result;
  }

  async #request<T>(
    method: string,
    path: string,
    options: RequestOptions,
    repeat: Repeat,
    responseType: 'json' | 'text' = 'json',
  ): Promise<{ result: T; repeated: boolean }> {
    method = method.toUpperCase();
    if (options.body !== undefined && options.rawBody !== undefined) {
      throw new TypeError('RequestOptions body and rawBody are mutually exclusive.');
    }
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#secretKey}`,
      Accept: responseType === 'text' ? 'text/csv, application/json' : 'application/json',
      'User-Agent': `@seatlayer/server/${VERSION}`,
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.rawBody !== undefined) {
      headers['Content-Type'] = options.contentType ?? 'application/octet-stream';
    }

    let idempotencyKey: string | null = null;
    if (repeat === 'replay' || (repeat !== 'read' && options.idempotencyKey !== undefined)) {
      idempotencyKey = options.idempotencyKey ?? crypto.randomUUID();
      assertValidIdempotencyKey(idempotencyKey);
      // Generated once before the loop, so every try carries one key.
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const replayKey = repeat === 'replay' ? idempotencyKey : null;
    const requestBody = options.body !== undefined ? JSON.stringify(options.body) : options.rawBody;
    // A stream can be read once, so it cannot go out a second time.
    const totalTries = requestBody instanceof ReadableStream ? 1 : Math.max(1, this.#maxRetries);

    let deadline = Date.now() + this.#totalTimeoutMs;
    /** Sleeps before the next try, or returns false when no time is left for one. */
    const waitFor = async (ms: number, rateLimited = false): Promise<boolean> => {
      if (rateLimited && this.#waitsOutRateLimits) deadline += ms;
      else if (deadline - Date.now() - ms < SHORTEST_TRY_MS) return false;
      await sleep(ms, options.signal);
      return true;
    };

    let sent = 0;
    // Tries that got no usable answer. An answer that the first try is still running is not one.
    let failures = 0;
    let stillRunning = 0;
    let crashed: SeatLayerError | null = null;

    for (;;) {
      sent += 1;
      const lastTry = failures >= totalTries - 1;
      const limit = Math.min(
        this.#timeoutMs,
        Math.max(1, deadline - Date.now()),
        // A long download is not cut short: it is being answered.
        repeat === 'read' && sent === 1 && !lastTry && responseType === 'json'
          ? FIRST_READ_TIMEOUT_MS
          : Infinity,
      );
      const timeout = AbortSignal.timeout(limit);
      const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

      let response: Response;
      let text = '';
      try {
        response = await this.#fetch(url, {
          method,
          headers,
          signal,
          ...this.#connections?.init,
          ...(requestBody !== undefined ? { body: requestBody } : {}),
        });
        if (response.ok) options.onResponse?.(response);
        if (response.status !== 204) {
          text = await response.text().catch((cause: unknown) => {
            // A success cut off half-way is the same fault as no answer at all. A cut
            // error body still has its status, so that one maps to its typed error below.
            if (response.ok || options.signal?.aborted) throw cause;
            return '';
          });
        }
      } catch (cause) {
        if (timeout.aborted) this.#connections?.renew();
        const failure = connectionFailure(method, path, options, cause, replayKey);
        failures += 1;
        const again = repeat !== 'once' || neverSent(cause);
        if (lastTry || !again || !(await waitFor(backoffMs(failures)))) throw failure;
        continue;
      }

      if (response.ok) {
        const repeated = sent > 1;
        if (responseType === 'text') return { result: text as T, repeated };
        if (!text) return { result: undefined as T, repeated };
        try {
          return { result: JSON.parse(text) as T, repeated };
        } catch (cause) {
          throw new SeatLayerConnectionError(
            `${method} ${path} answered ${response.status} with a body that is not JSON.`,
            cause,
            replayKey,
          );
        }
      }

      const body = parseErrorBody(text);
      const retryAfter = parseRetryAfter(response, body);
      const error = errorFromResponse(
        response.status, body, response.headers.get('x-request-id'), retryAfter ?? 1, replayKey,
      );
      const fail = (reason: SeatLayerError): never => {
        options.onResponse?.(response);
        throw reason;
      };

      if (repeat === 'replay' && error.status === 409 && error.code === 'idempotency_in_progress') {
        // An earlier try is still running, and its answer will be this call's
        // answer. After a 500 nothing is running any more: the 500 is the news.
        if (crashed) return fail(crashed);
        stillRunning += 1;
        const wait = answerWaitMs(409, Math.min(stillRunning, 4), retryAfter);
        if (wait === null || !(await waitFor(wait))) return fail(error);
        continue;
      }

      failures += 1;
      if (error.status === 500) crashed = error;
      const again = isRetryableStatus(error.status)
        // A refused call did nothing. After any other failure a call that could happen twice is not repeated.
        && (repeat !== 'once' || error.status === 429)
        // The API knows when even the same key must not be sent again.
        && !(repeat === 'replay' && body.retryable === false);
      const wait = again && !lastTry ? answerWaitMs(error.status, failures, retryAfter) : null;
      if (wait === null || !(await waitFor(wait, error.status === 429))) return fail(error);
    }
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('GET', path, options);
  }

  post<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, options);
  }

  put<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, options);
  }

  patch<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, options);
  }

  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('DELETE', path, options);
  }
}

export { SeatLayerRateLimitError };
