import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SeatLayer,
  SeatLayerConnectionError,
  SeatLayerError,
  SeatLayerRateLimitError,
} from '../src/index.js';

type Answer = { status: number; body?: string; headers?: Record<string, string> };

function stubbed(answers: Answer[], maxRetries = 3) {
  const sent: RequestInit[] = [];
  const fetch = (async (_url: unknown, init: RequestInit) => {
    sent.push(init);
    const next = answers.shift();
    if (!next) throw new Error('more requests than queued answers');
    return new Response(next.body ?? '{}', { status: next.status, headers: next.headers });
  }) as unknown as typeof globalThis.fetch;
  return { sdk: new SeatLayer({ secretKey: 'sk_test_abc', fetch, maxRetries }), sent };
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

let server: Server | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

/** A server that promises a longer body than it sends, then drops the connection. */
async function cutServer(cutAnswers: number, status = 200) {
  const requests: string[] = [];
  server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    if (requests.length <= cutAnswers) {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': '100' });
      response.write('{"events":', () => request.socket.destroy());
      return;
    }
    response.setHeader('Content-Type', 'application/json');
    response.end('{"events":[]}');
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { requests, sdk: new SeatLayer({ secretKey: 'sk_test_abc', baseUrl: `http://127.0.0.1:${port}` }) };
}

describe('a connection cut half-way through the answer', () => {
  it('is retried for a read', async () => {
    const { sdk, requests } = await cutServer(1);
    await expect(sdk.events.list()).resolves.toEqual({ events: [] });
    expect(requests).toHaveLength(2);
  });

  it('is a SeatLayerConnectionError for a mutation, which is sent once', async () => {
    const { sdk, requests } = await cutServer(1);
    await expect(sdk.events.close('gala')).rejects.toBeInstanceOf(SeatLayerConnectionError);
    expect(requests).toEqual(['POST /v1/events/gala/close']);
  });

  it('still maps an error status whose body was cut', async () => {
    const { sdk } = await cutServer(1, 409);
    await expect(sdk.events.close('gala')).rejects.toMatchObject({ status: 409 });
  });

  it('is a SeatLayerConnectionError when a success is not JSON', async () => {
    const { sdk } = stubbed([{ status: 200, body: '<html>' }]);
    await expect(sdk.events.close('gala')).rejects.toBeInstanceOf(SeatLayerConnectionError);
  });
});

describe('Retry-After', () => {
  it('waits what a 503 asks for before it retries', async () => {
    const waits = recordWaits();
    const { sdk, sent } = stubbed([
      { status: 503, headers: { 'retry-after': '5' } },
      { status: 200, body: '{"events":[]}' },
    ]);
    await sdk.events.list();
    expect(sent).toHaveLength(2);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThanOrEqual(5_000);
    expect(waits[0]).toBeLessThanOrEqual(6_000);
  });

  it('gives a long 503 wait back at once', async () => {
    const { sdk, sent } = stubbed([{ status: 503, headers: { 'retry-after': '600' } }]);
    await expect(sdk.events.list()).rejects.toBeInstanceOf(SeatLayerError);
    expect(sent).toHaveLength(1);
  });

  it('waits up to a minute for a rate limit, and gives a longer one back at once', async () => {
    const waits = recordWaits();
    const short = stubbed([
      { status: 429, headers: { 'retry-after': '60' } },
      { status: 200, body: '{"events":[]}' },
    ]);
    await short.sdk.events.list();
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThanOrEqual(60_000);
    expect(waits[0]).toBeLessThanOrEqual(61_000);

    const long = stubbed([{ status: 429, headers: { 'retry-after': '3600' } }]);
    const error = await long.sdk.events.list().catch((caught) => caught);
    expect(error).toBeInstanceOf(SeatLayerRateLimitError);
    expect(error.retryAfterSeconds).toBe(3600);
    expect(long.sent).toHaveLength(1);
  });

  it('stops waiting when the caller aborts', async () => {
    const { sdk, sent } = stubbed([{ status: 429, headers: { 'retry-after': '30' } }]);
    const controller = new AbortController();
    const call = sdk.request('GET', '/v1/events', { signal: controller.signal });
    setTimeout(() => controller.abort(new Error('stop')), 10);
    await expect(call).rejects.toThrow('stop');
    expect(sent).toHaveLength(1);
  });
});

it('sends the package version in the User-Agent', async () => {
  const { sdk, sent } = stubbed([{ status: 200 }]);
  await sdk.ready();
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  expect((sent[0]!.headers as Record<string, string>)['User-Agent']).toBe(`@seatlayer/server/${version}`);
});
