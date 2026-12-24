/**
 * Webhook signature verification.
 *
 * This is the single most security-sensitive thing an integrator writes by
 * hand, and the two classic mistakes are both easy to make and silent:
 *
 *   1. verifying against a re-serialised body (`JSON.stringify(req.body)`),
 *      which changes bytes and fails — or worse, is "fixed" by skipping
 *      verification entirely;
 *   2. comparing signatures with `===`, which leaks the expected value through
 *      timing.
 *
 * So the SDK does it, takes the RAW body, and compares in constant time.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface VerifyWebhookOptions {
  /**
   * The raw request body, exactly as received — a string or Buffer, never a
   * parsed object. Express: `express.raw({ type: 'application/json' })`.
   */
  payload: string | Uint8Array;
  /** The `X-SeatLayer-Signature` header value (`sha256=<hex>`). */
  signature: string | null | undefined;
  /** The signing secret from webhook creation. */
  secret: string;
}

export interface VerifyTimedWebhookOptions {
  /** The raw request body, as for `verifyWebhook`. */
  payload: string | Uint8Array;
  /** The `X-SeatLayer-Timed-Signature` header value (`t=<unix seconds>,v1=<hex>`). */
  timedSignature: string | null | undefined;
  /** The signing secret from webhook creation. */
  secret: string;
  /** How far the delivery's time may be from your server's clock. Default 300. */
  toleranceSeconds?: number;
}

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebhookVerificationError';
  }
}

/**
 * Verify a delivery and return its parsed payload.
 *
 * Throws `WebhookVerificationError` on any failure — treat that as "this did
 * not come from SeatLayer" and respond 401 without processing it.
 *
 * NOTE ON REPLAY: this signature covers the body only, so a captured delivery
 * stays valid. `verifyTimedWebhook` refuses an old one. With either, record
 * each event's `occurrenceId` and ignore repeats: SeatLayer sends an event
 * again when your endpoint did not answer.
 */
export function verifyWebhook<T = Record<string, unknown>>(options: VerifyWebhookOptions): T {
  const { payload, signature, secret } = options;

  if (!secret) throw new WebhookVerificationError('A webhook signing secret is required.');
  if (!signature) {
    throw new WebhookVerificationError('Missing X-SeatLayer-Signature header.');
  }

  const [scheme, provided] = signature.split('=');
  if (scheme !== 'sha256' || !provided) {
    throw new WebhookVerificationError(
      `Unsupported signature format ${JSON.stringify(signature)}; expected "sha256=<hex>".`,
    );
  }

  return verifiedPayload<T>(payload, '', provided, secret);
}

// Anything after v1 is ignored, so a later signature version can be added to the header.
const TIMED_SIGNATURE = /^t=([0-9]{1,12}),v1=([0-9a-f]{64})(?:,|$)/;

/**
 * Verify a delivery's timed signature, refuse one sent too long ago, and return
 * its parsed payload. Call it instead of `verifyWebhook`.
 *
 * Every delivery carries the `X-SeatLayer-Timed-Signature` header this reads.
 * Someone who captured a delivery cannot send it again later; a retry by
 * SeatLayer is signed anew, so it passes.
 *
 * Throws `WebhookVerificationError` on any failure.
 */
export function verifyTimedWebhook<T = Record<string, unknown>>(options: VerifyTimedWebhookOptions): T {
  const { payload, timedSignature, secret, toleranceSeconds = 300 } = options;

  if (!secret) throw new WebhookVerificationError('A webhook signing secret is required.');
  if (!timedSignature) {
    throw new WebhookVerificationError('Missing X-SeatLayer-Timed-Signature header.');
  }

  const [, sentAt, provided] = TIMED_SIGNATURE.exec(timedSignature) ?? [];
  if (!sentAt || !provided) {
    throw new WebhookVerificationError(
      `Unsupported signature format ${JSON.stringify(timedSignature)}; `
      + 'expected "t=<unix seconds>,v1=<hex>".',
    );
  }

  const event = verifiedPayload<T>(payload, `${sentAt}.`, provided, secret);
  // Written so that a tolerance that is not a number refuses the delivery.
  if (!(Math.abs(Date.now() / 1000 - Number(sentAt)) <= toleranceSeconds)) {
    throw new WebhookVerificationError(
      `The delivery was sent more than ${toleranceSeconds} seconds from this server's clock.`,
    );
  }
  return event;
}

/** The parsed payload, once `provided` is the HMAC of `prefix` and it. */
function verifiedPayload<T>(
  payload: string | Uint8Array, prefix: string, provided: string, secret: string,
): T {
  const body = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : Buffer.from(payload);
  const expected = createHmac('sha256', secret).update(prefix).update(body).digest('hex');

  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(provided, 'hex');
  // timingSafeEqual throws on length mismatch, which would itself leak a bit;
  // check length first and fail the same way either way.
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new WebhookVerificationError('Webhook signature did not match.');
  }

  try {
    return JSON.parse(body.toString('utf8')) as T;
  } catch (cause) {
    throw new WebhookVerificationError(
      `Signature verified but the body is not valid JSON: ${(cause as Error).message}`,
    );
  }
}
