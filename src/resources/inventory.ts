import type { HttpClient } from '../http.js';
import type {
  AccessibilityNeed,
  BestAvailableBookResult,
  BestAvailableHoldResult,
  BookResult,
  AvailabilityRule,
  ExtendHoldResult,
  HoldInspection,
  HoldLineItem,
  HoldResult,
  InventoryBookingActivity,
  InventoryBookingDetail,
  InventoryBookingPage,
  InventoryBookingRecord,
  InventoryBookingState,
  TrustedInventoryAccess,
  UnbookResult,
} from '../types.js';

export interface BlockBestAvailableParams {
  /** How many objects to block. */
  qty: number;
  /** When the block ends, in epoch milliseconds. */
  releaseAt: number;
  /**
   * Your own reference, up to 160 characters. Send it with the labels to book these seats later.
   */
  blockRef: string;
  /** Only this category. */
  categoryKey?: string;
  /** Only this zone. */
  zoneId?: string;
  /** Objects to sit near: 1 to 10 labels. */
  nearLabels?: string[];
  /** Whether to prefer seats on an aisle. */
  preferAisle?: boolean;
  /** Only seats with at least one of these accessibility needs. */
  accessibility?: AccessibilityNeed[];
  /** Sales channels to pick from. */
  channelIds?: string[];
  /** Whether to pick from every channel. */
  ignoreChannelRestrictions?: boolean;
  /** Reason kept in the event log. */
  reason?: string;
}

export interface BlockBestAvailableResult {
  ok: true;
  labels: string[];
  items: HoldLineItem[];
  releaseAt: number;
  zoneId?: string;
  /** Too few other seats were free: the pick holds a wheelchair space or companion seat nobody asked for. */
  onlyWheelchairPlacesLeft?: true;
  [key: string]: unknown;
}

export interface PutUpForResaleParams {
  /** Object labels: 1 to 500. */
  objects: string[];
  /** Your own listing id; the API makes one when it is left out. */
  listingId?: string;
}

export interface PutUpForResaleResult {
  ok: true;
  listed: string[];
  listingId: string;
  [key: string]: unknown;
}

export interface RemoveFromResaleResult {
  ok: true;
  unlisted: string[];
  listingIds: string[];
  [key: string]: unknown;
}

export interface ResaleListing {
  label: string;
  listingId: string;
  /** The booking the object is resold from. */
  bookingRef: string;
  /** A buyer is holding it now. */
  held: boolean;
  [key: string]: unknown;
}

export interface ResaleSummary {
  /** Objects on the resale market now, and in how many listings. */
  listed: number;
  listings: number;
  held: number;
  /** Objects resold since `since`. */
  resold: number;
  since: number;
  [key: string]: unknown;
}

export interface InventoryBookingListOptions {
  /** Searches the booking reference, seat label or section. */
  q?: string;
  state?: InventoryBookingState;
  /** A sales channel's id, or `public` for seats sold with no channel. */
  channel?: string;
  /** Booked at or after, in epoch milliseconds. */
  from?: number;
  /** Booked before, in epoch milliseconds. */
  to?: number;
  limit?: number;
  cursor?: string;
}

export interface InventoryBookingChangeListOptions {
  /** The `checkpoint` or `nextAfter` of an earlier answer. */
  after?: number;
  /** Page size, capped at 200. */
  limit?: number;
}

export interface InventoryBookingChangePage {
  changes: Array<InventoryBookingActivity & { booking: InventoryBookingRecord }>;
  /** More changes to read now: send it as `after`. `null` when this was the last page. */
  nextAfter: number | null;
  /** Keep this and send it as `after` next time. */
  checkpoint: number;
  [key: string]: unknown;
}

function normalizedBookingRef(value: string): string {
  const bookingRef = typeof value === 'string' ? value.trim() : '';
  if (!bookingRef) {
    throw new TypeError('bookingRef is required and must be a non-empty stable reference.');
  }
  return bookingRef;
}

/**
 * Holds, booking, blocking, availability.
 *
 * Two complete flows, both first-class:
 *
 *   browser holds → `retrieveHold` for authoritative pricing → charge → `book({holdId})`
 *   backend books labels directly — box office, phone sales, comps
 *
 * Never price from what the browser tells you. `retrieveHold` is the
 * authoritative answer, which is why it exists as a separate call.
 */
export class Inventory {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  #path(eventKey: string, suffix: string): string {
    return `/v1/events/${encodeURIComponent(eventKey)}${suffix}`;
  }

  /**
   * A hold carries a key of its own in the body, made for this call: the API
   * answers a second try with the hold the first one made. The caller's
   * `idempotencyKey` stays the header it always was, which the API reads for
   * standing places only.
   */
  async #sendHold<T>(
    eventKey: string,
    suffix: string,
    options: { body: Record<string, unknown>; idempotencyKey?: string },
  ): Promise<T> {
    const path = this.#path(eventKey, suffix);
    if (options.body.idempotencyKey === undefined) return this.#http.post<T>(path, options);
    return (await this.#http.postSafeToRepeat<T>(path, options)).result;
  }

  /**
   * A booking is made once per `bookingRef`, however often it arrives. When a
   * try before this answer already made it, `booked` still names its objects.
   */
  async #sendBooking(
    eventKey: string,
    suffix: string,
    options: { body: Record<string, unknown>; idempotencyKey?: string },
  ): Promise<Omit<BookResult, 'bookingRef'>> {
    const { result, repeated } = await this.#http.postSafeToRepeat<Omit<BookResult, 'bookingRef'>>(
      this.#path(eventKey, suffix), options,
    );
    return repeated && Array.isArray(result.alreadyBooked)
      ? { ...result, booked: [...result.booked, ...result.alreadyBooked] }
      : result;
  }

  /**
   * Hold objects by label for a short time.
   *
   * Safe when an answer gets lost: the SDK sends the same hold again and gets
   * the one it already made. A call with `replaceHoldId` is sent once.
   */
  async hold(eventKey: string, params: TrustedInventoryAccess & {
    labels?: string[];
    selections?: Array<{ label: string; tierId?: string | null; quantity?: number }>;
    /** Overrides the event's checkout window for this hold. */
    ttlMs?: number;
    replaceHoldId?: string;
  }, options: { idempotencyKey?: string } = {}): Promise<HoldResult> {
    return this.#sendHold<HoldResult>(eventKey, '/hold', {
      body: {
        labels: params.labels,
        selections: params.selections,
        ttlMs: params.ttlMs,
        replaceHoldId: params.replaceHoldId,
        idempotencyKey: params.replaceHoldId ? undefined : crypto.randomUUID(),
        channelIds: params.channelIds,
        ignoreChannelRestrictions: params.ignoreChannelRestrictions,
        reason: params.reason,
      },
      idempotencyKey: options.idempotencyKey,
    });
  }

  /**
   * Ask us to pick the best free objects and hold them.
   *
   * The picker is the same one the buyer widget uses, so a phone order and a
   * web order get the same answer for the same inventory. `qty` above the
   * server cap is clamped, not rejected. Safe when an answer gets lost, like `hold`.
   */
  async holdBestAvailable(eventKey: string, params: TrustedInventoryAccess & {
    qty: number;
    categoryKey?: string;
    zoneId?: string;
    /** Picks objects close to these ones: 1 to 10 labels. */
    nearLabels?: string[];
    /** Starts from the aisle. */
    preferAisle?: boolean;
    /** Only seats with at least one of these accessibility needs. */
    accessibility?: AccessibilityNeed[];
    ttlMs?: number;
  }, options: { idempotencyKey?: string } = {}): Promise<BestAvailableHoldResult> {
    return this.#sendHold<BestAvailableHoldResult>(eventKey, '/best-available', {
      body: {
        idempotencyKey: crypto.randomUUID(),
        qty: params.qty,
        categoryKey: params.categoryKey,
        zoneId: params.zoneId,
        ttlMs: params.ttlMs,
        channelIds: params.channelIds,
        ignoreChannelRestrictions: params.ignoreChannelRestrictions,
        reason: params.reason,
        nearLabels: params.nearLabels,
        preferAisle: params.preferAisle,
        accessibility: params.accessibility,
      },
      idempotencyKey: options.idempotencyKey,
    });
  }

  /**
   * Pick and book in one call — the box-office shape, where payment is already
   * taken and there is no buyer session to hold against.
   *
   * Prefer this over holdBestAvailable-then-book for that case: a failure
   * between the two calls would strand inventory until the TTL expired.
   */
  async bookBestAvailable(eventKey: string, params: TrustedInventoryAccess & {
    qty: number;
    bookingRef: string;
    categoryKey?: string;
    zoneId?: string;
    /** Picks objects close to these ones: 1 to 10 labels. */
    nearLabels?: string[];
    /** Starts from the aisle. */
    preferAisle?: boolean;
    /** Only seats with at least one of these accessibility needs. */
    accessibility?: AccessibilityNeed[];
  }, options: { idempotencyKey?: string } = {}): Promise<BestAvailableBookResult> {
    const bookingRef = normalizedBookingRef(params.bookingRef);
    const result = await this.#http.post<Omit<BestAvailableBookResult, 'bookingRef'>>(
      this.#path(eventKey, '/best-available-book'), {
      body: {
        qty: params.qty,
        bookingRef,
        categoryKey: params.categoryKey,
        zoneId: params.zoneId,
        channelIds: params.channelIds,
        ignoreChannelRestrictions: params.ignoreChannelRestrictions,
        reason: params.reason,
        nearLabels: params.nearLabels,
        preferAisle: params.preferAisle,
        accessibility: params.accessibility,
      },
      idempotencyKey: options.idempotencyKey,
    });
    return { ...result, bookingRef };
  }

  /**
   * Push an active hold's expiry out by a fresh window before it lapses.
   *
   * Use this rather than release-and-re-hold when an order is taking longer
   * than the checkout window — invoiced sales, a phone order on hold. Releasing
   * first hands the seats to whoever is racing for them in between. The server
   * clamps the window and the DO caps how many times one hold can be renewed;
   * a hold that is gone, expired, or at its cap answers 409 `cannot_extend`.
   */
  extendHold(eventKey: string, params: TrustedInventoryAccess & {
    holdId: string;
    ttlMs?: number;
  }): Promise<ExtendHoldResult> {
    return this.#http.post(this.#path(eventKey, '/extend'), {
      body: {
        holdId: params.holdId,
        ttlMs: params.ttlMs,
        channelIds: params.channelIds,
        ignoreChannelRestrictions: params.ignoreChannelRestrictions,
        reason: params.reason,
      },
    });
  }

  /** Authoritative items and prices for a hold. Charge from this, not the browser. */
  retrieveHold(eventKey: string, holdId: string): Promise<HoldInspection> {
    return this.#http.get(this.#path(eventKey, `/holds/${encodeURIComponent(holdId)}`));
  }

  /**
   * Free a hold early. Requires both the labels and the hold id. Sent again
   * when an answer gets lost: `released` is then empty if the first try had
   * already freed them.
   */
  async release(eventKey: string, params: { labels: string[]; holdId: string }): Promise<{
    ok: true;
    released: string[];
  }> {
    return (await this.#http.postSafeToRepeat<{ ok: true; released: string[] }>(this.#path(eventKey, '/release'), {
      body: { labels: params.labels, holdId: params.holdId },
    })).result;
  }

  async book(eventKey: string, params: TrustedInventoryAccess & {
    /** Book a held selection… */
    holdId?: string;
    /** …or book labels outright, with no prior hold. */
    labels?: string[];
    /** Stable order reference used to reconcile and safely repeat the booking. */
    bookingRef: string;
    /**
     * Books seats set aside with `blockBestAvailable`. Send it with `labels` and without `holdId`.
     */
    blockRef?: string;
  }, options: { idempotencyKey?: string } = {}): Promise<BookResult> {
    const bookingRef = normalizedBookingRef(params.bookingRef);
    const result = await this.#sendBooking(eventKey, '/book', {
      body: {
        labels: params.labels,
        holdId: params.holdId,
        bookingRef,
        channelIds: params.channelIds,
        ignoreChannelRestrictions: params.ignoreChannelRestrictions,
        reason: params.reason,
        blockRef: params.blockRef,
      },
      idempotencyKey: options.idempotencyKey,
    });
    return { ...result, bookingRef };
  }

  /** @deprecated Prefer `book({ labels, bookingRef })`; this is the legacy Platform route. */
  async boxOfficeBook(eventKey: string, params: {
    labels: string[];
    bookingRef: string;
  }, options: { idempotencyKey?: string } = {}): Promise<BookResult> {
    const bookingRef = normalizedBookingRef(params.bookingRef);
    const result = await this.#sendBooking(eventKey, '/box-book', {
      body: { labels: params.labels, bookingRef },
      idempotencyKey: options.idempotencyKey,
    });
    return { ...result, bookingRef };
  }

  /** Reverse a booking. Requires a key with cancel authority. */
  async unbook(eventKey: string, params: { labels: string[]; bookingRef: string }): Promise<UnbookResult> {
    const bookingRef = normalizedBookingRef(params.bookingRef);
    const result = await this.#http.post<Omit<UnbookResult, 'bookingRef'>>(this.#path(eventKey, '/unbook'), {
      body: { labels: params.labels, bookingRef },
    });
    return { ...result, bookingRef };
  }

  /** Hold inventory back from sale (house seats, holds for production). */
  block(eventKey: string, params: {
    labels: string[];
    releaseAt?: number | null;
    /** Kept in the event's log, up to 280 characters. */
    reason?: string;
  }): Promise<{
    ok: true;
    blocked: string[];
  }> {
    return this.#http.post(this.#path(eventKey, '/block'), {
      body: { labels: params.labels, releaseAt: params.releaseAt, reason: params.reason },
    });
  }

  unblock(eventKey: string, params: { labels: string[] }): Promise<{ ok: true; unblocked: string[] }> {
    return this.#http.post(this.#path(eventKey, '/unblock'), { body: params });
  }

  unblockAll(eventKey: string): Promise<{ ok: true; freed: number }> {
    return this.#http.post(this.#path(eventKey, '/unblock-all'));
  }

  /** Pick the best free objects and block them until a set time. Sent once. */
  blockBestAvailable(eventKey: string, params: BlockBestAvailableParams): Promise<BlockBestAvailableResult> {
    return this.#http.post(this.#path(eventKey, '/best-available-block'), { body: params });
  }

  retrieveAvailability(eventKey: string): Promise<{ rules: Record<string, AvailabilityRule> }> {
    return this.#http.get(this.#path(eventKey, '/availability'));
  }

  updateAvailability(eventKey: string, params: {
    rules: Record<string, AvailabilityRule>;
  }): Promise<{ ok: true; hidden: string[]; rules: Record<string, AvailabilityRule> }> {
    return this.#http.post(this.#path(eventKey, '/availability'), { body: { rules: params.rules } });
  }

  /** Page stable booking-reference history for reconciliation and support. */
  listBookings(eventKey: string, options: InventoryBookingListOptions = {}): Promise<InventoryBookingPage> {
    return this.#http.get(this.#path(eventKey, '/bookings'), { query: { ...options } });
  }

  /** Retrieve one booking plus its bounded lifecycle audit trail. */
  async retrieveBooking(eventKey: string, bookingRef: string): Promise<InventoryBookingDetail> {
    return this.#http.get(
      this.#path(eventKey, `/bookings/${encodeURIComponent(normalizedBookingRef(bookingRef))}`),
    );
  }

  /** Public-manifest operation-id alias for `listBookings`. */
  listInventoryBookings(eventKey: string, options: InventoryBookingListOptions = {}): Promise<InventoryBookingPage> {
    return this.listBookings(eventKey, options);
  }

  /** Public-manifest operation-id alias for `retrieveBooking`. */
  retrieveInventoryBooking(eventKey: string, bookingRef: string): Promise<InventoryBookingDetail> {
    return this.retrieveBooking(eventKey, bookingRef);
  }

  /** Put booked objects up for resale. Sent once. */
  putUpForResale(eventKey: string, params: PutUpForResaleParams): Promise<PutUpForResaleResult> {
    return this.#http.put(this.#path(eventKey, '/actions/put-up-for-resale'), { body: params });
  }

  /** Take objects off the resale market. Sent once. */
  removeFromResale(eventKey: string, params: { objects: string[] }): Promise<RemoveFromResaleResult> {
    return this.#http.put(this.#path(eventKey, '/actions/remove-from-resale'), { body: params });
  }

  /** List the objects on the resale market now. */
  listResaleListings(eventKey: string): Promise<{ listings: ResaleListing[] }> {
    return this.#http.get(this.#path(eventKey, '/resale-listings'));
  }

  /** Count the resale market, and the seats resold since a time. */
  retrieveResaleSummary(eventKey: string, options: { since?: number } = {}): Promise<ResaleSummary> {
    return this.#http.get(this.#path(eventKey, '/resale-summary'), { query: options });
  }

  /**
   * List booking and cancellation activity after a checkpoint, oldest first. Keep the `checkpoint`
   * of one answer and send it as `after` the next time to read only what is new.
   */
  listBookingChanges(
    eventKey: string,
    options: InventoryBookingChangeListOptions = {},
  ): Promise<InventoryBookingChangePage> {
    return this.#http.get(this.#path(eventKey, '/booking-changes'), { query: { ...options } });
  }

  /** Public-manifest operation-id alias for `listBookingChanges`. */
  listInventoryBookingChanges(
    eventKey: string,
    options: InventoryBookingChangeListOptions = {},
  ): Promise<InventoryBookingChangePage> {
    return this.listBookingChanges(eventKey, options);
  }
}
