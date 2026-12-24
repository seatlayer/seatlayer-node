import type { HttpClient } from '../http.js';
import type {
  ArchiveEventResult,
  EventCounts,
  EventConfigurationBinding,
  EventConfigurationBindingUpdateParams,
  EventDetail,
  EventEnvelope,
  EventLogPage,
  EventMeta,
  EventReportEnvelope,
  EventSectionState,
  KeyMode,
  EventHostingRegion,
  SalesAliasResult,
  TicketReleaseList,
  TicketReleaseReplaceInput,
} from '../types.js';

export interface EventListOptions {
  workspaceId?: string;
  externalRef?: string;
  /** Page size. Clamped server-side; asking for more is not an error. */
  limit?: number;
  cursor?: string;
  /** Include live availability counts. One server round-trip per event. */
  counts?: boolean;
  /** Only the dates of this event series. */
  seriesKey?: string;
}

export interface EventPage {
  events: Array<EventMeta & { sold: number; counts?: EventCounts }>;
  /** Absent once the list is exhausted. */
  nextCursor?: string;
}

export interface EventChartUpdateResult {
  ok: boolean;
  updated: boolean;
  meta: EventMeta;
}

interface EventUpdateFields {
  name: string;
  startsAt: number | null;
  venue: string | null;
  externalRef: string | null;
  currency: string | null;
  description: string | null;
  endsAt: number | null;
  timezone: string | null;
  locale: string | null;
  /** When the doors open, in epoch milliseconds. */
  doorsAt: number | null;
  sectionStates: Record<string, EventSectionState>;
  /** When online sales open: epoch milliseconds, or ISO 8601 with an offset. */
  salesOpenAt: EventTime | null;
  /** When online sales stop. */
  salesCloseAt: EventTime | null;
  /** When the event ends by itself. */
  autoEndAt: EventTime | null;
  /** 1 to 100. */
  maxTicketsPerOrder: number | null;
  /** 1 to 1000. */
  maxTicketsPerBuyer: number | null;
  /** Only members signed in through your own login may buy. */
  membersOnly: boolean;
  whoCanBook: EventWhoCanBook;
  /** When guests may choose their seats, and until when they may change them. */
  seatChoice: { opensAt?: number | null; changeDeadline?: number | null };
  /** Who sends the guests' links. */
  guestLinks: { sender: 'seatlayer' | 'organizer' };
  /** Whether one person in each party chooses everyone's seats. */
  parties: { chooseTogether: boolean };
  /** Whether guests may change a seat your team gave them. */
  teamSeats: 'fixed' | 'changeable';
  /** On a date of a series: the same seat every date or one for each, and who comes to which. */
  guestDates: { seat?: 'same' | 'each'; attendance?: 'every' | 'own' };
  /** What guests read first: one text for each language code, up to 600 characters. */
  guestInstructions: Record<string, string>;
}

/** Epoch milliseconds, or an ISO 8601 time with an offset. */
export type EventTime = number | string;

/** Who may book: everyone, only the guest list, or guests first and then everyone. */
export type EventWhoCanBook = 'anyone' | 'guests' | 'both';

interface EventUpdateOptions {
  /** Refuses the change with 409 `event_revision_conflict` when the event was changed since. */
  expectedEventRevision?: number;
  /** Emails ticket holders about a new time or venue. Off by default. */
  notifyBuyers?: boolean;
}

/** Event updates must contain at least one supported field. */
export type EventUpdateParams = EventUpdateOptions & {
  [K in keyof EventUpdateFields]: Pick<EventUpdateFields, K> & Partial<Omit<EventUpdateFields, K>>;
}[keyof EventUpdateFields];

/** Raw image input accepted by fetch; Node Buffers satisfy ArrayBufferView. */
export type PosterImage = Blob | ArrayBuffer | ArrayBufferView;

/** Where an event is in its sales lifecycle. */
export type EventSalesState = 'setup' | 'testable' | 'live' | 'paused' | 'ended';

/** Who takes payment: SeatLayer's hosted checkout, or your own (`integrator`). */
export type EventBuyerCheckout = 'seatlayer' | 'integrator';

export interface EventBuyerCheckoutOption {
  value: EventBuyerCheckout;
  selected: boolean;
  eligible: boolean;
  blockers: Array<{ reason: string; count?: number; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventBuyerCheckoutState {
  buyerCheckout: EventBuyerCheckout | null;
  revision: number;
  salesState: EventSalesState;
  paymentGateway: unknown;
  options: EventBuyerCheckoutOption[];
  [key: string]: unknown;
}

export interface EventBuyerCheckoutReplaceResult extends EventBuyerCheckoutState {
  ok: boolean;
  changed: boolean;
  from?: string | null;
  paymentGatewayCleared?: boolean;
  meta: Record<string, unknown>;
}

export interface EventPaymentGatewayOptions {
  assigned: string | null;
  assignedConnectionId: string | null;
  buyerCheckout: string | null;
  eventMode: KeyMode;
  eventCurrency: string | null;
  options: Array<{
    connectionId: string;
    provider: string;
    mode: string;
    currency: string | null;
    eligible: boolean;
    problem?: string;
    [key: string]: unknown;
  }>;
  problem: string | null;
  [key: string]: unknown;
}

export interface EventPaymentGatewayAssignment {
  assigned: string | null;
  assignedConnectionId: string | null;
  [key: string]: unknown;
}

export interface EventSalesReadiness {
  state: EventSalesState;
  revision: number;
  path: EventBuyerCheckout | null;
  readiness: Record<string, boolean>;
  required: string[];
  gatewayRefusal: unknown;
  [key: string]: unknown;
}

export interface EventSalesPreflightResult {
  ok: true;
  preflight: { id: string; order_id: string; [key: string]: unknown };
  reused: boolean;
  [key: string]: unknown;
}

export interface EventSalesTransitionResult {
  ok: boolean;
  changed: boolean;
  state: EventSalesState;
  revision: number;
  from?: EventSalesState;
  meta: Record<string, unknown>;
  [key: string]: unknown;
}

/** A booking fee that depends on the price or the ticket type. */
export interface EventBookingFeeRule {
  /** Percent of the ticket's price, in basis points: 500 is 5%. */
  percentBp?: number | null;
  /** Lowest and highest fee for one ticket, in minor units. */
  lowestMinor?: number | null;
  highestMinor?: number | null;
  /**
   * Ticket types with their own fee, up to 500. Without a `tierId` it is the whole category; a part
   * left out is the category's, else the event's.
   */
  types?: Array<{
    categoryKey: string;
    tierId?: string | null;
    fixedMinor?: number | null;
    percentBp?: number | null;
  }> | null;
}

export interface EventBookingFee {
  bookingFeeMinor: number | null;
  bookingFeeRule: EventBookingFeeRule | null;
  /** The fee each ticket type pays now. */
  prices: Array<{
    categoryKey: string;
    tierId: string | null;
    priceMinor: number;
    bookingFeeMinor: number;
    [key: string]: unknown;
  }>;
  currency: string | null;
  confirmedOrders: number;
  editable: boolean;
  available: boolean;
  reason: string | null;
  [key: string]: unknown;
}

/** A ticket type a discount code works for; without a `tierId`, the whole category. */
export interface EventDiscountCodeTicketType {
  categoryKey: string;
  tierId?: string | null;
}

/** What a code and a batch of codes have in common. */
export interface EventDiscountTerms {
  id: string;
  kind: 'percent' | 'amount';
  percent: number | null;
  amountMinor: number | null;
  currency: string | null;
  startsAt: number | null;
  endsAt: number | null;
  maxUses: number | null;
  /** The ticket types it works for; null is all of them. */
  ticketTypes: EventDiscountCodeTicketType[] | null;
  /** Tickets an order needs for the code. */
  minTickets: number | null;
  oncePerCustomer: boolean;
  state: string;
  status: string;
  uses: number;
  discountGivenMinor: number;
  createdAt: number;
  updatedAt: number;
  [key: string]: unknown;
}

export interface EventDiscountCode extends EventDiscountTerms {
  code: string;
}

/** Codes made together from one prefix, with the settings they share. */
export interface EventDiscountCodeBatch extends EventDiscountTerms {
  prefix: string | null;
  /** How many codes the batch has. */
  codes: number;
}

export interface EventDiscountCodeList {
  codes: EventDiscountCode[];
  batches?: EventDiscountCodeBatch[];
  /** True when the key lacks `event:pricing`: each `code` is hidden then. */
  textsHidden?: true;
}

export interface CreateEventDiscountCodeParams {
  code: string;
  kind: 'percent' | 'amount';
  /** Required when `kind` is `percent`. */
  percent?: number;
  /** Required when `kind` is `amount`. */
  amountMinor?: number;
  startsAt?: number | null;
  endsAt?: number | null;
  maxUses?: number | null;
  active?: boolean;
  /** Limits the code to some ticket types; null is all of them. */
  ticketTypes?: EventDiscountCodeTicketType[] | null;
  /** Tickets an order needs for the code: 1 to 100. */
  minTickets?: number | null;
  /** Whether each buyer can use the code once only. */
  oncePerCustomer?: boolean;
}

export interface UpdateEventDiscountCodeParams extends Partial<CreateEventDiscountCodeParams> {
  /** Pause a code, or make it active again. */
  state?: 'active' | 'paused';
}

export interface CopyEventParams {
  /** The copy's name. */
  name?: string;
  /** The copy's event key. */
  slug?: string;
  /** The copy's start in epoch milliseconds, or null for none. */
  startsAt?: number | null;
  /** Whether to carry the seats you blocked. Defaults to true. */
  copyBlocks?: boolean;
  /** Whether to carry channels and their seats, never their access links. Defaults to false. */
  copyChannels?: boolean;
}

export interface UnarchiveEventResult {
  status: 'active';
  state: EventSalesState;
  revision: number;
  changed: boolean;
  [key: string]: unknown;
}

/** One ticket type's price in a category. */
export interface EventTierPrice {
  /** Ticket type id. */
  id: string;
  /** Price in major currency units. */
  price: number;
}

/** One category's price, or its ticket types' prices. */
export interface EventCategoryPrice {
  /** Category key. */
  key: string;
  /** Price in major currency units, for a category without ticket types. */
  price?: number | null;
  /** Prices of the category's ticket types. */
  tiers?: EventTierPrice[];
}

export interface UpdateEventPricingParams {
  /** Revision from the latest pricing read. */
  expectedRevision: number;
  /** Every category of the event, with its price or its ticket types' prices. */
  categories: EventCategoryPrice[];
}

export interface EventPricing {
  /** Send it back as `expectedRevision`. */
  revision: number;
  currency: string;
  catalog: {
    categories: Array<{
      key: string;
      label: string;
      price: number | null;
      tiers: Array<{ id: string; name: string; price: number; [key: string]: unknown }>;
      /** Whether the prices are the event's own or still follow the chart. */
      source: 'event' | 'chart';
      used: boolean;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface EventPricingResult {
  ok: true;
  revision: number;
  changed: boolean;
  [key: string]: unknown;
}

/** Seats that get the same price. */
export interface SeatPriceSet {
  /** Seat labels: 1 to 10,000. */
  labels: string[];
  /** Price in major currency units. */
  price?: number;
  /** One price for each ticket type id, for a category with ticket types. */
  tiers?: Record<string, number>;
}

export interface UpdateSeatPricesParams {
  /** Revision from the latest price read. */
  expectedRevision: number;
  /** Seats that get a price of their own. */
  set?: SeatPriceSet[];
  /** Seat labels that go back to their ticket type's price. */
  clear?: string[];
}

export interface SeatPriceList {
  /** Send it back as `expectedRevision`. */
  revision: number;
  currency: string;
  count: number;
  seats: Array<{
    label: string;
    price?: number;
    tiers?: Record<string, number>;
    categoryKey?: string;
    section?: string | null;
    row?: string;
    seat?: string;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export interface SeatPricesResult {
  ok: true;
  changed: boolean;
  revision: number;
  /** How many seats have their own price now. */
  count: number;
  /** The seats that changed. */
  labels: string[];
  [key: string]: unknown;
}

/** One group discount in a replacement list. */
export interface EventGroupDiscountInput {
  /** Id of a discount to keep; leave it out for a new one. */
  id?: string;
  /** Tickets an order needs: 2 to 100. */
  minTickets: number;
  /** `percent` or `amount`. */
  kind: 'percent' | 'amount';
  /** Percent off, from 1 to 99, for a `percent` discount. */
  percent?: number | null;
  /** Amount off in minor currency units, for an `amount` discount. */
  amountMinor?: number | null;
  /** Ticket types it applies to; left out or null, all of them. */
  ticketTypes?: Array<{ categoryKey: string; tierId?: string | null }> | null;
  /** Start in epoch milliseconds. */
  startsAt?: number | null;
  /** End in epoch milliseconds. */
  endsAt?: number | null;
}

export interface EventGroupDiscountList {
  groupDiscounts: Array<{
    id: string;
    minTickets: number;
    kind: 'percent' | 'amount';
    percent: number | null;
    amountMinor: number | null;
    currency: string;
    ticketTypes: Array<{ categoryKey: string; tierId: string | null; [key: string]: unknown }> | null;
    startsAt: number | null;
    endsAt: number | null;
    /** Orders it was used on, and what it took off them. */
    orders: number;
    givenMinor: number;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export interface UpdateEventGroupBookingsParams {
  /** Whether groups can book. */
  enabled?: boolean;
  /** Smallest group: 2 to 100. */
  minSeats?: number;
  /** Largest group: 2 to 100. */
  maxSeats?: number;
  /** Percent to pay when booking, 1 to 99, or null when a group pays for every seat at once. */
  firstPaymentPercent?: number | null;
  /** How many days before the event the last day to pay is: 1 to 365. */
  payByDays?: number;
  /** Most seats all groups together keep unpaid: 0 to 5,000. */
  maxUnpaidSeats?: number;
}

export interface EventGroupBookings {
  enabled: boolean;
  minSeats: number;
  maxSeats: number;
  firstPaymentPercent: number | null;
  payByDays: number;
  maxUnpaidSeats: number;
  /** The last day to pay as the event's date stands now, in epoch milliseconds. */
  payBy: number | null;
  /** Groups booked so far, and their seats. */
  groups: number;
  places: number;
  editable: boolean;
  /** Why the event cannot take groups. */
  reason: string | null;
  [key: string]: unknown;
}

export interface EventGroup {
  id: string;
  name: string;
  leader: { name: string | null; email: string; [key: string]: unknown };
  places: number;
  paid: number;
  unpaid: number;
  sections: string[];
  currency: string;
  stillToPayMinor: number;
  payBy: number | null;
  createdAt: number;
  [key: string]: unknown;
}

export interface EventGroupList {
  groups: EventGroup[];
  totals: {
    groups: number;
    paidInFull: number;
    places: number;
    paid: number;
    unpaid: number;
    stillToPay: Array<{ currency: string; minor: number }>;
    nextPayBy: number | null;
    unpaidLimit: number | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface EventCheckInListOptions {
  /** The `nextCursor` of the page before. */
  cursor?: string;
  /** Page size. Defaults to 25 and is capped at 100. */
  limit?: number;
}

export interface EventCheckInPage {
  checkIns: Array<{
    ticketId: string;
    /** Present when the key may read orders. */
    orderId?: string;
    eventKey: string;
    label: string;
    checkedInAt: number;
    [key: string]: unknown;
  }>;
  nextCursor: string | null;
  [key: string]: unknown;
}

export class Events {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /**
   * One page of events. Pass `cursor` from the previous page's `nextCursor`.
   *
   * Live availability `counts` cost one round-trip per event server-side. They
   * are included by default because most callers want them; pass
   * `counts: false` when paging a whole catalogue, where you almost certainly
   * do not.
   */
  list(options: EventListOptions = {}): Promise<EventPage> {
    return this.#http.get('/v1/events', {
      query: {
        workspaceId: options.workspaceId,
        externalRef: options.externalRef,
        limit: options.limit,
        cursor: options.cursor,
        ...(options.counts === false ? { counts: '0' } : {}),
        seriesKey: options.seriesKey,
      },
    });
  }

  /**
   * Every event, paging transparently. Defaults to `counts: false` — you are
   * walking the whole list, so per-event availability is rarely what you want
   * and always what it costs.
   *
   *   for await (const event of seatlayer.events.listAll()) { … }
   */
  async *listAll(options: Omit<EventListOptions, 'cursor'> = {}): AsyncGenerator<EventMeta> {
    let cursor: string | undefined;
    do {
      const page = await this.list({ counts: false, ...options, cursor });
      for (const event of page.events) yield event;
      cursor = page.nextCursor;
    } while (cursor);
  }

  create(params: {
    chartId: string;
    name?: string;
    slug?: string;
    startsAt?: number | null;
    venue?: string | null;
    externalRef?: string | null;
    /** Three-letter override. Defaults to the organisation currency. */
    currency?: string | null;
    description?: string | null;
    endsAt?: number | null;
    /** IANA time-zone name used to render local event times. */
    timezone?: string | null;
    /** Event-specific BCP-47 language tag. */
    locale?: string | null;
    /** A poster previously staged through the API. */
    posterAssetId?: string | null;
    /** A secret-key client is always pinned to its own mode. */
    mode?: KeyMode;
    /** Live-inventory region nearest the venue. Defaults to Western Europe. */
    region?: EventHostingRegion;
    /** Stops online sales at this time. */
    salesCloseAt?: EventTime | null;
    /** Ends the event at this time. */
    autoEndAt?: EventTime | null;
    /**
     * `guests` and `both` are for guest lists, and need `buyerCheckout: 'seatlayer'` or
     * `bookingMode: 'free'`; else 422 `who_can_book_needs_seatlayer_checkout`.
     */
    whoCanBook?: EventWhoCanBook;
    /** `free` makes bookings nobody pays for, on an event that starts in setup, with sales closed. */
    bookingMode?: 'paid' | 'free';
    /**
     * `seatlayer` lets SeatLayer checkout take the payment, on an event that starts in setup.
     * Without it your server books the seats, and the event is live at once.
     */
    buyerCheckout?: EventBuyerCheckout;
  }, options: { idempotencyKey?: string } = {}): Promise<EventEnvelope> {
    return this.#http.postWithHeaderReplay('/v1/events', {
      body: params,
      idempotencyKey: options.idempotencyKey,
    });
  }

  retrieve(eventKey: string): Promise<EventDetail> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}`);
  }

  /** Read the Event's exact immutable configuration binding and audit history. */
  retrieveConfigurationBinding(eventKey: string): Promise<EventConfigurationBinding> {
    return this.#http.get(
      `/v1/events/${encodeURIComponent(eventKey)}/event-configuration`,
    );
  }

  /**
   * Bind an exact published version, or pass `configuration: null` to detach.
   * This compare-and-set mutation is deliberately single-attempt because the
   * public operation does not promise exact response replay.
   */
  updateConfigurationBinding(
    eventKey: string,
    params: EventConfigurationBindingUpdateParams,
  ): Promise<EventConfigurationBinding> {
    return this.#http.put(
      `/v1/events/${encodeURIComponent(eventKey)}/event-configuration`,
      { body: params },
    );
  }

  /** Change an event. Only the fields you send change; `null` clears one that can be empty. */
  update(eventKey: string, params: EventUpdateParams): Promise<EventEnvelope> {
    return this.#http.patch(`/v1/events/${encodeURIComponent(eventKey)}`, { body: params });
  }

  delete(eventKey: string): Promise<{ ok: true }> {
    return this.#http.delete(`/v1/events/${encodeURIComponent(eventKey)}`);
  }

  /** Upload raw PNG, JPEG, or WebP bytes. The API validates magic bytes. */
  updatePoster(eventKey: string, image: PosterImage): Promise<EventEnvelope> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/poster`, {
      rawBody: image as NonNullable<RequestInit['body']>,
    });
  }

  deletePoster(eventKey: string): Promise<EventEnvelope> {
    return this.#http.delete(`/v1/events/${encodeURIComponent(eventKey)}/poster`);
  }

  /** Move a live event onto the latest published version of its chart. */
  updateChart(eventKey: string, params: {
    acknowledgeDroppedAssignments?: boolean;
    reason?: string;
  } = {}): Promise<EventChartUpdateResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/update-chart`, { body: params });
  }

  /** Stop buyer sales. Existing holds keep their TTL. */
  close(eventKey: string): Promise<SalesAliasResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/close`);
  }

  /**
   * Open a paused event's sales again. A date its season cancelled never opens again:
   * `409 season_date_cancelled`.
   */
  reopen(eventKey: string): Promise<SalesAliasResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/reopen`);
  }

  archive(eventKey: string): Promise<ArchiveEventResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/archive`);
  }

  /** Restore an archived event. Buyer sales stay paused until you open them again. Sent once. */
  unarchive(eventKey: string): Promise<UnarchiveEventResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/unarchive`);
  }

  /** End an event: no more sales anywhere, the box office included. Sent once. */
  end(eventKey: string): Promise<SalesAliasResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/end`);
  }

  /**
   * Copy an event and its settings, and optionally its blocked seats and channels. Retried safely
   * with one Idempotency-Key.
   */
  copy(
    eventKey: string,
    params: CopyEventParams = {},
    options: { idempotencyKey?: string } = {},
  ): Promise<EventEnvelope> {
    return this.#http.postWithHeaderReplay(`/v1/events/${encodeURIComponent(eventKey)}/duplicate`, {
      body: Object.keys(params).length ? params : undefined,
      idempotencyKey: options.idempotencyKey,
    });
  }

  /** List releases with current quota consumption. */
  listTicketReleases(eventKey: string): Promise<TicketReleaseList> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/releases`);
  }

  /**
   * Replace the complete, ordered release list. This remains single-attempt:
   * the public contract has no replay guarantee, so callers decide whether a
   * failed response should be read back or submitted again.
   */
  updateTicketReleases(
    eventKey: string,
    releases: TicketReleaseReplaceInput[],
  ): Promise<TicketReleaseList> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/releases`, {
      body: { releases },
    });
  }

  /** Close a single release immediately, retaining its reporting provenance. */
  closeTicketRelease(eventKey: string, releaseId: string): Promise<TicketReleaseList> {
    return this.#http.post(
      `/v1/events/${encodeURIComponent(eventKey)}/releases/${encodeURIComponent(releaseId)}/close`,
    );
  }

  /** Read the checkout window (ms) buyers get for this event. */
  retrieveHoldTtl(eventKey: string): Promise<{ holdTtlMs: number | null }> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/hold-ttl`);
  }

  updateHoldTtl(eventKey: string, holdTtlMs: number | null): Promise<{
    ok: true;
    holdTtlMs: number | null;
  }> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/hold-ttl`, {
      body: { holdTtlMs },
    });
  }

  retrieveReport(eventKey: string): Promise<EventReportEnvelope> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/report`);
  }

  retrieveLog(eventKey: string, options: { limit?: number; before?: number } = {}): Promise<EventLogPage> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/log`, { query: options });
  }

  /** Retrieve who takes payment for an event, and what blocks changing it. */
  retrieveEventBuyerCheckout(eventKey: string): Promise<EventBuyerCheckoutState> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/buyer-checkout`);
  }

  /**
   * Choose SeatLayer checkout or your own for an event. Compare-and-set on
   * `expectedRevision`; sent once, so read the state back after an unknown outcome.
   */
  replaceEventBuyerCheckout(eventKey: string, params: {
    buyerCheckout: EventBuyerCheckout;
    expectedRevision: number;
  }): Promise<EventBuyerCheckoutReplaceResult> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/buyer-checkout`, { body: params });
  }

  /** Retrieve an event's payment gateway and the connected gateways it could use. */
  retrieveEventPaymentGateway(eventKey: string, options: {
    /** Check the options against this currency instead of the event's. */
    currency?: string;
  } = {}): Promise<EventPaymentGatewayOptions> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/payment-gateway`, {
      query: { currency: options.currency },
    });
  }

  /** Assign one of the organisation's connected gateways to an event. Sent once. */
  replaceEventPaymentGateway(eventKey: string, params?: {
    connectionId?: string | null;
    provider?: string | null;
  }): Promise<EventPaymentGatewayAssignment> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/payment-gateway`, { body: params });
  }

  /** Retrieve what an event still needs before its next sales step. */
  retrieveEventSalesReadiness(eventKey: string): Promise<EventSalesReadiness> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/sales/readiness`);
  }

  /** Record a test order as the event's sales preflight. Sent once. */
  preflightEventSales(eventKey: string, params: { orderId: string }): Promise<EventSalesPreflightResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/sales/preflight`, { body: params });
  }

  /**
   * Move an event's sales to testable, live, paused or ended. Compare-and-set
   * on `expectedRevision`; sent once. A date its season cancelled never opens again:
   * moving it to `testable` or `live` answers `409 season_date_cancelled`.
   */
  transitionEventSales(eventKey: string, params: {
    to: EventSalesState;
    expectedRevision: number;
    reason?: string;
  }): Promise<EventSalesTransitionResult> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/sales/transition`, { body: params });
  }

  /** Retrieve an event's booking fee. */
  retrieveEventBookingFee(eventKey: string): Promise<EventBookingFee> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/booking-fee`);
  }

  /**
   * Set an event's booking fee in minor units, or clear it with `null`. A `bookingFeeRule` makes it
   * depend on the price or the ticket type, with `bookingFeeMinor` as its fixed part; `null` goes
   * back to that part alone, and leaving the rule out keeps a saved one while the number does not
   * change. Sent once.
   */
  replaceEventBookingFee(eventKey: string, params: {
    bookingFeeMinor: number | null;
    bookingFeeRule?: EventBookingFeeRule | null;
  }): Promise<EventBookingFee> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/booking-fee`, { body: params });
  }

  /** List an event's discount codes. */
  listEventDiscountCodes(eventKey: string): Promise<EventDiscountCodeList> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/discount-codes`);
  }

  /** Create a discount code for an event. Sent once. */
  createEventDiscountCode(
    eventKey: string,
    params: CreateEventDiscountCodeParams,
  ): Promise<{ code: EventDiscountCode }> {
    return this.#http.post(`/v1/events/${encodeURIComponent(eventKey)}/discount-codes`, { body: params });
  }

  /** Change or pause a discount code. Sent once. */
  updateEventDiscountCode(
    eventKey: string,
    codeId: string,
    params: UpdateEventDiscountCodeParams,
  ): Promise<{ code: EventDiscountCode }> {
    return this.#http.patch(
      `/v1/events/${encodeURIComponent(eventKey)}/discount-codes/${encodeURIComponent(codeId)}`,
      { body: params },
    );
  }

  /** End a discount code for good. */
  endEventDiscountCode(eventKey: string, codeId: string): Promise<{ code: EventDiscountCode }> {
    return this.#http.post(
      `/v1/events/${encodeURIComponent(eventKey)}/discount-codes/${encodeURIComponent(codeId)}/end`,
    );
  }

  /** Delete a discount code nobody has used. Resolves with nothing (204). Sent once. */
  deleteEventDiscountCode(eventKey: string, codeId: string): Promise<void> {
    return this.#http.delete(
      `/v1/events/${encodeURIComponent(eventKey)}/discount-codes/${encodeURIComponent(codeId)}`,
    );
  }

  /** Read the event's ticket-type prices and their revision. */
  retrieveEventPricing(eventKey: string): Promise<EventPricing> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/pricing`);
  }

  /**
   * Replace the event's ticket-type prices. Send every category once. The expected revision stops
   * two writers overwriting each other. Sent once.
   */
  updateEventPricing(eventKey: string, params: UpdateEventPricingParams): Promise<EventPricingResult> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/pricing`, { body: params });
  }

  /** List the seats that have their own price. */
  listSeatPrices(eventKey: string): Promise<SeatPriceList> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/seat-prices`);
  }

  /**
   * Set or clear the price of single seats. Send only the seats that change. Clears apply before
   * sets. Sent once.
   */
  updateSeatPrices(eventKey: string, params: UpdateSeatPricesParams): Promise<SeatPricesResult> {
    return this.#http.patch(`/v1/events/${encodeURIComponent(eventKey)}/seat-prices`, { body: params });
  }

  /** Clear every seat's own price. Sent once. */
  deleteSeatPrices(eventKey: string, params: { expectedRevision: number }): Promise<SeatPricesResult> {
    return this.#http.delete(`/v1/events/${encodeURIComponent(eventKey)}/seat-prices`, { body: params });
  }

  /** List the event's group discounts. */
  listEventGroupDiscounts(eventKey: string): Promise<EventGroupDiscountList> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/group-discounts`);
  }

  /**
   * Replace the event's group discounts. A discount left out is gone; orders that used it stay as
   * they are. Sent once.
   */
  replaceEventGroupDiscounts(
    eventKey: string,
    params: { groupDiscounts: EventGroupDiscountInput[] },
  ): Promise<EventGroupDiscountList> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/group-discounts`, { body: params });
  }

  /** Read the event's group booking settings. */
  retrieveEventGroupBookings(eventKey: string): Promise<EventGroupBookings> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/group-bookings`);
  }

  /** Change the event's group booking settings. A setting left out stays as it is. Sent once. */
  updateEventGroupBookings(
    eventKey: string,
    params: UpdateEventGroupBookingsParams,
  ): Promise<EventGroupBookings> {
    return this.#http.put(`/v1/events/${encodeURIComponent(eventKey)}/group-bookings`, { body: params });
  }

  /** List the event's groups with what is paid and still to pay. */
  listEventGroups(eventKey: string): Promise<EventGroupList> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/group-bookings/groups`);
  }

  /** Email a group's leader a new link and end the old one. Sent once. */
  sendGroupLeaderLink(
    eventKey: string,
    groupId: string,
  ): Promise<{ sentTo: string; [key: string]: unknown }> {
    return this.#http.post(
      `/v1/events/${encodeURIComponent(eventKey)}/group-bookings/groups/${encodeURIComponent(groupId)}/new-link`,
    );
  }

  /** List the tickets let in at the door, newest first. */
  listEventCheckIns(eventKey: string, options: EventCheckInListOptions = {}): Promise<EventCheckInPage> {
    return this.#http.get(`/v1/events/${encodeURIComponent(eventKey)}/check-ins`, { query: { ...options } });
  }
}
