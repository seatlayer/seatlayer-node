import { expect, vi } from 'vitest';
import { SeatLayer } from '../src/index.js';

export type StubResponse = {
  status: number;
  body?: unknown;
  /** Sent as-is instead of JSON, for CSV downloads. */
  rawBody?: string;
  headers?: Record<string, string>;
};

export function stubFetch(responses: StubResponse[]) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = vi.fn(async (url: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('stubFetch: more requests than queued responses');
    return new Response(next.rawBody ?? (next.body === undefined ? null : JSON.stringify(next.body)), {
      status: next.status,
      headers: { 'content-type': 'application/json', ...(next.headers ?? {}) },
    });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls, responses };
}

export const GENERATED_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One operation in a table: the call, the request it must send, and what it returns. */
export interface OperationCase {
  name: string;
  run: (sdk: SeatLayer) => Promise<unknown>;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path plus query string, exactly as sent. */
  path: string;
  /** Parsed JSON body; leave out when no body may be sent. */
  body?: unknown;
  /** A caller key, 'generated' for a header-replay call without one, or absent for no header. */
  idempotencyKey?: string;
  /** True for a hold, whose body carries a key made for that call. */
  holdKey?: boolean;
  response?: StubResponse;
  /** When present, the resolved value must equal this. */
  returns?: unknown;
}

/** Runs every case against one queued stub, then checks each request and that the queue drained. */
export async function expectOperations(cases: OperationCase[]) {
  const stub = stubFetch(cases.map((entry) => entry.response ?? { status: 200, body: { ok: true } }));
  const sdk = new SeatLayer({ secretKey: 'sk_test_abc', fetch: stub.fetch, maxRetries: 3 });
  const results: unknown[] = [];
  for (const entry of cases) results.push(await entry.run(sdk));

  expect(stub.calls).toHaveLength(cases.length);
  cases.forEach((entry, index) => {
    const call = stub.calls[index]!;
    const url = new URL(call.url);
    const headers = call.init.headers as Record<string, string>;
    expect(`${entry.name}: ${call.init.method} ${url.pathname}${url.search}`)
      .toBe(`${entry.name}: ${entry.method} ${entry.path}`);
    const sent = call.init.body === undefined ? undefined : JSON.parse(call.init.body as string);
    if (entry.holdKey) {
      expect(sent.idempotencyKey, `${entry.name} makes a key for the hold`).toMatch(GENERATED_KEY);
      delete sent.idempotencyKey;
    }
    expect(sent, `${entry.name} body`).toEqual(entry.body);
    if (entry.idempotencyKey === undefined) {
      expect(headers['Idempotency-Key'], `${entry.name} sends no Idempotency-Key`).toBeUndefined();
    } else if (entry.idempotencyKey === 'generated') {
      expect(headers['Idempotency-Key'], `${entry.name} generates a key`).toMatch(GENERATED_KEY);
    } else {
      expect(headers['Idempotency-Key'], `${entry.name} sends the caller key`).toBe(entry.idempotencyKey);
    }
    if ('returns' in entry) expect(results[index], `${entry.name} result`).toEqual(entry.returns);
  });
  expect(stub.responses).toHaveLength(0);
}
