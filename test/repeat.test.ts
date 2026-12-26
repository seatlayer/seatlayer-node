import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatLayer, SeatLayerConnectionError, SeatLayerError, type ClientOptions } from '../src/index.js';
import { Connections } from '../src/connections.js';
import { neverSent } from '../src/retry.js';

type Answer = { status: number; body?: unknown; retryAfter?: string } | 'lost' | 'refused' | 'silent';

const lost = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
const refused = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED', syscall: 'connect' } });

function sdkWith(answers: Answer[], options: Partial<ClientOptions> = {}) {
  const sent: Array<{ key?: string; body: Record<string, unknown> }> = [];
  const fetch = (async (_url: unknown, init: RequestInit) => {
    sent.push({
      key: (init.headers as Record<string, string>)['Idempotency-Key'],
      body: init.body === undefined ? {} : JSON.parse(init.body as string),
    });
    const next = answers.shift();
    if (!next) throw new Error('more requests than queued answers');
    if (next === 'lost') throw lost();
    if (next === 'refused') throw refused();
    if (next === 'silent') {
      return new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
      });
    }
    return new Response(JSON.stringify(next.body ?? {}), {
      status: next.status,
      headers: next.retryAfter === undefined ? {} : { 'retry-after': next.retryAfter },
    });
  }) as unknown as typeof globalThis.fetch;
  return { sdk: new SeatLayer({ secretKey: 'sk_test_abc', fetch, ...options }), sent };
}

/** Runs every wait at once and records how long each one would have been, in ms. */
function recordWaits(): number[] {
  const waits: number[] = [];
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms?: number) => {
    waits.push(ms ?? 0);
    return real(run, 0);
  }) as unknown as typeof globalThis.setTimeout);
  return waits;
}

afterEach(() => { vi.restoreAllMocks(); });

const away: Answer = { status: 503, body: { error: 'unavailable' } };
const running: Answer = { status: 409, body: { error: 'idempotency_in_progress' }, retryAfter: '1' };

describe('an API that is away for a moment', () => {
  it('is asked five times, over about seven seconds', async () => {
    const waits = recordWaits();
    const { sdk, sent } = sdkWith([away, 'refused', 'lost', away, { status: 200, body: { events: [] } }]);
    await expect(sdk.events.list()).resolves.toEqual({ events: [] });
    expect(sent).toHaveLength(5);
    [500, 1_000, 2_000, 4_000].forEach((wait, index) => {
      expect(waits[index]).toBeGreaterThanOrEqual(wait);
      expect(waits[index]).toBeLessThanOrEqual(wait * 1.25);
    });
  });

  it('gives the last failure back after the fifth try', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith([away, away, away, away, { status: 502 }]);
    await expect(sdk.events.list()).rejects.toMatchObject({ status: 502 });
    expect(sent).toHaveLength(5);
  });

  it('is not asked again when the total time limit has no room for another try', async () => {
    const { sdk, sent } = sdkWith([away], { totalTimeoutMs: 1_200 });
    await expect(sdk.events.list()).rejects.toMatchObject({ status: 503 });
    expect(sent).toHaveLength(1);
  });

  it('gets the wait of a rate limit on top of the default time limit, never of a chosen one', async () => {
    const waits = recordWaits();
    const limited: Answer = { status: 429, retryAfter: '60' };
    const { sdk, sent } = sdkWith([limited, { status: 200, body: { events: [] } }]);
    await sdk.events.list();
    expect(waits[0]).toBeGreaterThanOrEqual(60_000);
    expect(sent).toHaveLength(2);

    const chosen = sdkWith([limited], { totalTimeoutMs: 60_000 });
    await expect(chosen.sdk.events.list()).rejects.toMatchObject({ status: 429, retryAfterSeconds: 60 });
    expect(chosen.sent).toHaveLength(1);
  });

  it('gets a second read when the first one stays without an answer', async () => {
    const limits: number[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => { limits.push(ms); return real(Math.min(ms, 20)); });
    recordWaits();
    const { sdk, sent } = sdkWith(['silent', { status: 200, body: { events: [] } }]);
    await expect(sdk.events.list()).resolves.toEqual({ events: [] });
    expect(sent).toHaveLength(2);
    expect(limits).toEqual([5_000, 30_000]);
  });

  it('is given the full time limit for a change and for a download', async () => {
    const limits: number[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => { limits.push(ms); return real(ms); });
    const { sdk } = sdkWith([{ status: 200, body: { ok: true } }, { status: 200, body: 'a,b' }]);
    await sdk.events.close('ev_1');
    await sdk.orders.exportEventOrdersCsv('ev_1');
    expect(limits).toEqual([30_000, 30_000]);
  });
});

describe('a change that could happen twice', () => {
  it('is sent once when its answer is lost or is a server error', async () => {
    for (const answer of ['lost', away, { status: 500 }, { status: 408 }] as Answer[]) {
      const { sdk, sent } = sdkWith([answer]);
      await expect(sdk.inventory.block('ev_1', { labels: ['A-1'] })).rejects.toBeInstanceOf(Error);
      expect(sent).toHaveLength(1);
    }
  });

  it('is sent again when it never reached the API, or was refused by a rate limit', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith(['refused', { status: 429, retryAfter: '1' }, { status: 200, body: { ok: true } }]);
    await sdk.inventory.block('ev_1', { labels: ['A-1'] });
    expect(sent).toHaveLength(3);
  });

  it('counts as never sent only when every address of the host refused', () => {
    const both = (second: unknown) => new TypeError('fetch failed', {
      cause: Object.assign(new AggregateError([{ code: 'ECONNREFUSED' }, second]), { code: 'ECONNREFUSED' }),
    });
    expect(neverSent(both({ code: 'ETIMEDOUT', syscall: 'connect' }))).toBe(true);
    expect(neverSent(both({ code: 'ETIMEDOUT', syscall: 'read' }))).toBe(false);
    expect(neverSent(refused())).toBe(true);
    expect(neverSent(lost())).toBe(false);
    expect(neverSent(new Error('something else'))).toBe(false);
  });
});

describe('a refund', () => {
  it('is sent again with one key', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith(['lost', away, { status: 200, body: { ok: true } }]);
    await sdk.orders.refundEventOrder('ev_1', 'ord_1');
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map((one) => one.key)).size).toBe(1);
    expect(sent[0]!.key).toBeTruthy();
  });

  it('waits for the first try when that one is still running', async () => {
    const waits = recordWaits();
    const { sdk, sent } = sdkWith(['lost', running, running, running, running, running, { status: 200, body: { ok: true } }]);
    await expect(sdk.orders.refundEventOrder('ev_1', 'ord_1')).resolves.toEqual({ ok: true });
    expect(sent).toHaveLength(7);
    expect(waits.slice(1).every((wait) => wait >= 1_000)).toBe(true);
  });

  it('gives the server error back, not the key it left open', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith([{ status: 500, body: { error: 'internal' } }, running]);
    await expect(sdk.orders.refundEventOrder('ev_1', 'ord_1')).rejects.toMatchObject({ status: 500, code: 'internal' });
    expect(sent).toHaveLength(2);
  });

  it('is not sent again when the API says so', async () => {
    const { sdk, sent } = sdkWith([{ status: 502, body: { error: 'refund_unknown', retryable: false } }]);
    await expect(sdk.orders.refundEventOrder('ev_1', 'ord_1')).rejects.toMatchObject({ code: 'refund_unknown' });
    expect(sent).toHaveLength(1);
  });

  it('names its key on the error, so that the caller can finish it later', async () => {
    recordWaits();
    const refusedByApi = sdkWith([away], { maxRetries: 1 });
    const apiError = await refusedByApi.sdk.orders.refundEventOrder('ev_1', 'ord_1').catch((error) => error);
    expect(apiError).toBeInstanceOf(SeatLayerError);
    expect(apiError.idempotencyKey).toBe(refusedByApi.sent[0]!.key);

    const noAnswer = sdkWith(['lost'], { maxRetries: 1 });
    const connectionError = await noAnswer.sdk.orders.refundEventOrder('ev_1', 'ord_1').catch((error) => error);
    expect(connectionError).toBeInstanceOf(SeatLayerConnectionError);
    expect(connectionError.idempotencyKey).toBe(noAnswer.sent[0]!.key);
  });
});

describe('a hold', () => {
  const held = { status: 201, body: { ok: true, holdId: 'h_1', expiresAt: 1, items: [] } };

  it('is sent again with one key of its own, and the next hold gets another', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith(['lost', held, held, away, held]);
    await expect(sdk.inventory.hold('ev_1', { labels: ['A-1'] })).resolves.toMatchObject({ holdId: 'h_1' });
    await sdk.inventory.hold('ev_1', { labels: ['A-1'] }, { idempotencyKey: 'order-1' });
    await sdk.inventory.holdBestAvailable('ev_1', { qty: 2 });
    const keys = sent.map((one) => one.body.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[3]).toBe(keys[4]);
    expect(new Set(keys).size).toBe(3);
    expect(sent.map((one) => one.key)).toEqual([undefined, undefined, 'order-1', undefined, undefined]);
  });

  it('that replaces another hold carries no key and is sent once', async () => {
    const { sdk, sent } = sdkWith(['lost']);
    await expect(sdk.inventory.hold('ev_1', { labels: ['A-1'], replaceHoldId: 'h_0' }))
      .rejects.toBeInstanceOf(SeatLayerConnectionError);
    expect(sent).toEqual([{ key: undefined, body: { labels: ['A-1'], replaceHoldId: 'h_0' } }]);
  });

  it('is released again when the answer got lost', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith(['lost', { status: 200, body: { ok: true, released: [] } }]);
    await expect(sdk.inventory.release('ev_1', { labels: ['A-1'], holdId: 'h_1' })).resolves.toMatchObject({ ok: true });
    expect(sent[1]).toEqual(sent[0]);
  });
});

describe('a booking', () => {
  it('that a lost try already made still names its objects', async () => {
    recordWaits();
    const repeated: Answer = { status: 200, body: { ok: true, booked: [], alreadyBooked: ['A-1'] } };
    const { sdk, sent } = sdkWith(['lost', repeated, repeated]);
    const params = { labels: ['A-1'], bookingRef: 'order-1' };
    await expect(sdk.inventory.book('ev_1', params)).resolves.toMatchObject({ booked: ['A-1'], bookingRef: 'order-1' });
    expect(sent).toHaveLength(2);
    // Without a lost try the answer is passed on as it is.
    await expect(sdk.inventory.book('ev_1', params)).resolves.toMatchObject({ booked: [], alreadyBooked: ['A-1'] });
  });

  it.each<[string, (sdk: SeatLayer) => Promise<unknown>]>([
    ['a season booking', (sdk) => sdk.seasons.bookSeasonHold('sea_1', 'sop_1', {
      bookActionId: 'book-1', bookingRef: 'order-1',
    })],
    ['a season cancel', (sdk) => sdk.seasons.cancelSeasonBooking('sea_1', 'book-1', {
      cancelActionId: 'cancel-1', bookingRef: 'order-1', planActivationId: 'pa_1', rightDisposition: 'release',
    })],
    ['a renewal', (sdk) => sdk.seasons.commitSeasonRenewalOffer('sea_1', 'sro_1', {
      commitActionId: 'commit-1', orderRef: 'order-1', bookingRef: 'order-1', planActivationId: 'pa_1',
    })],
    ['a run booking', (sdk) => sdk.performanceGroups.bookPerformanceGroupHold('pg_1', 'pgh_1', {
      bookActionId: 'book-1', bookingRef: 'order-1',
    })],
  ])('%s goes out again under its action id', async (_name, call) => {
    recordWaits();
    const { sdk, sent } = sdkWith(['lost', { status: 503, body: { error: 'temporarily_unavailable' } }, { status: 200, body: {} }]);
    await call(sdk);
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[2]).toEqual(sent[0]);
  });

  it('a changed deadline of a renewal is sent once', async () => {
    recordWaits();
    const { sdk, sent } = sdkWith(['lost', { status: 200, body: {} }]);
    await expect(sdk.seasons.extendSeasonRenewalOffer('sea_1', 'sro_1', 1)).rejects.toBeInstanceOf(SeatLayerConnectionError);
    expect(sent).toHaveLength(1);
  });
});

describe('against a real socket', () => {
  let server: Server | undefined;
  afterEach(() => { server?.closeAllConnections(); server?.close(); });

  async function listen(handle: (request: IncomingMessage, response: ServerResponse, count: number) => void) {
    let count = 0;
    server = createServer((request, response) => handle(request, response, ++count));
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('knows a refused connection from a dropped one', async () => {
    const baseUrl = await listen((request) => request.socket.destroy());
    const dropped = new SeatLayer({ secretKey: 'sk_test_abc', baseUrl });
    const droppedError = await dropped.inventory.block('ev_1', { labels: ['A-1'] }).catch((error) => error);
    expect(neverSent(droppedError.cause)).toBe(false);

    await new Promise<void>((resolve) => { server!.close(() => resolve()); });
    const refusedError = await new SeatLayer({ secretKey: 'sk_test_abc', baseUrl, maxRetries: 1 })
      .inventory.block('ev_1', { labels: ['A-1'] }).catch((error) => error);
    expect(neverSent(refusedError.cause)).toBe(true);
  });

  it('leaves the connections of a try that got no answer', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const baseUrl = await listen((_request, response, count) => {
      if (count > 1) response.end('{"events":[]}');
    });
    const sdk = new SeatLayer({ secretKey: 'sk_test_abc', baseUrl, timeoutMs: 200 });
    await expect(sdk.events.list()).resolves.toEqual({ events: [] });
    await sdk.events.list();
    const dispatchers = fetch.mock.calls.map(([, init]) => init?.dispatcher);
    expect(dispatchers).toEqual([undefined, expect.any(Object), expect.any(Object)]);
    expect(dispatchers[2]).toBe(dispatchers[1]);
  });

  it('keeps to the dispatcher that the application put in place', async () => {
    await fetch('data:,');
    const connections = new Connections();
    connections.renew();
    expect(connections.init.dispatcher).toBeDefined();
    const place = globalThis as Record<symbol, unknown>;
    const keys = Object.getOwnPropertySymbols(place).filter((key) => key.description?.startsWith('undici.globalDispatcher'));
    const usual = keys.map((key) => place[key]);
    class ProxyAgent {}
    try {
      keys.forEach((key) => { place[key] = new ProxyAgent(); });
      expect(connections.init).toEqual({});
      connections.renew();
      expect(connections.init).toEqual({});
    } finally {
      keys.forEach((key, index) => { place[key] = usual[index]; });
    }
  });
});
