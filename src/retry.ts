/**
 * When a call goes out again, and how long it waits first.
 *
 * Kept apart from the transport so the rules can be read in one place. Every
 * SeatLayer server SDK follows the same ones.
 */

/**
 * What a repeat of the call can do.
 *
 * - `read`: nothing. A read changes nothing.
 * - `replay`: nothing. The API answers a known `Idempotency-Key` with the first answer.
 * - `safe`: nothing. The request itself names what it did: a `bookingRef`, a
 *   hold's own key, the hold to release.
 * - `once`: it could happen twice, so it is sent again only when the API
 *   certainly did not act on it.
 */
export type Repeat = 'read' | 'replay' | 'safe' | 'once';

/** The wait before the second try. It doubles with every further try. */
const FIRST_WAIT_MS = 500;
const LONGEST_BACKOFF_MS = 8_000;
/** A rate limit that names no wait. */
const RATE_LIMIT_WAIT_MS = 1_000;

/**
 * The longest `Retry-After` the client sleeps through on its own. A rate-limit
 * window rolls over within a minute. A longer wait goes back to the caller as
 * the error, which carries the number, instead of blocking a request handler.
 */
const LONGEST_RATE_LIMIT_WAIT_MS = 60_000;
const LONGEST_UNAVAILABLE_WAIT_MS = 10_000;

/**
 * The first try of a read gets this long, then a second one goes out with the
 * full time limit. A server that is just starting can keep one request waiting
 * for many seconds while it answers the next one at once.
 */
export const FIRST_READ_TIMEOUT_MS = 5_000;
/** A try with less time than this left is not worth starting. */
export const SHORTEST_TRY_MS = 1_000;

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status < 600);
}

/** Up to a quarter longer, at most a second, so clients that failed together do not come back together. */
function withJitter(ms: number): number {
  return ms + Math.random() * Math.min(ms / 4, 1_000);
}

/** The wait after `failures` tries that got no usable answer. */
export function backoffMs(failures: number): number {
  return withJitter(Math.min(LONGEST_BACKOFF_MS, FIRST_WAIT_MS * 2 ** (failures - 1)));
}

/** The wait after an answer that may be tried again, or `null` when the API asked for more than the client waits. */
export function answerWaitMs(status: number, failures: number, retryAfterSeconds: number | null): number | null {
  const own = Math.min(LONGEST_BACKOFF_MS, FIRST_WAIT_MS * 2 ** (failures - 1));
  if (retryAfterSeconds === null) return withJitter(status === 429 ? Math.max(RATE_LIMIT_WAIT_MS, own) : own);
  const asked = retryAfterSeconds * 1_000;
  if (asked > (status === 429 ? LONGEST_RATE_LIMIT_WAIT_MS : LONGEST_UNAVAILABLE_WAIT_MS)) return null;
  return withJitter(Math.max(asked, own));
}

/** Failures of the connection itself: no byte of the request reached the API. */
const NEVER_CONNECTED = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ENETDOWN',
  'UND_ERR_CONNECT_TIMEOUT', 'ConnectionRefused',
]);

/** True only when the request certainly never went out. An unknown failure is not that. */
export function neverSent(failure: unknown): boolean {
  const cause = (failure as { cause?: unknown } | null)?.cause ?? failure;
  // Node tries every address of the host and reports the failures together.
  const each = (cause as { errors?: unknown[] } | null)?.errors;
  const failures = Array.isArray(each) && each.length > 0 ? each : [cause];
  return failures.every((one) => {
    const { code, syscall } = (one ?? {}) as { code?: unknown; syscall?: unknown };
    return typeof code === 'string' && (NEVER_CONNECTED.has(code) || (code === 'ETIMEDOUT' && syscall === 'connect'));
  });
}
