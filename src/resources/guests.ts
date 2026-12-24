import type { HttpClient } from '../http.js';

/** Who an event's guest came from: your team, a file, the API, a partner or a connected tool. */
export interface EventGuestOrigin {
  id: string;
  /** `manual`, `file`, `api`, `partner`, or the kind of a connected tool. */
  kind: string;
  label: string;
  [key: string]: unknown;
}

/** A seat on a guest's own order. */
export interface EventGuestSeat {
  /** The seat's label on the floor plan, as holds take it. */
  label: string;
  /** What orders and tickets print. */
  display: string;
  floor: string | null;
  section: string | null;
  row: string;
  seat: string;
  table?: string;
  booth?: string;
  orderId: string;
  orderNumber: number | null;
  chosenBy?: 'guest' | 'party_chooser' | 'team';
  placedVia?: 'file' | 'api' | 'dashboard' | null;
  placedFile?: string | null;
  [key: string]: unknown;
}

export type EventGuestStatus = 'invited' | 'opened' | 'chosen' | 'cancelled';

export interface EventGuest {
  id: string;
  source: EventGuestOrigin;
  reference: string | null;
  name: string;
  email: string;
  phone: string | null;
  group: string | null;
  /** `null` means the group's number of seats applies. */
  seatsAllowed: number | null;
  language: string | null;
  /** The people who choose together; `null` when the guest chooses alone. */
  party: {
    id: string;
    chooser: boolean;
    size: number;
    chooserName: string;
    source: EventGuestOrigin | null;
    [key: string]: unknown;
  } | null;
  extra: Record<string, string>;
  partner: { id: string; name: string; [key: string]: unknown } | null;
  status: EventGuestStatus;
  /** The guest's personal link. */
  link: string;
  seats: EventGuestSeat[];
  seatGivenByTeam: boolean;
  chosenAt: number | null;
  changes: number;
  backInSource: 'sent' | 'retrying' | 'cleared' | 'not_sent' | null;
  linkSentAt: number | null;
  lastReminderAt: number | null;
  createdAt: number;
  updatedAt: number;
  /** On an event series: the dates the guest comes. */
  dates?: string[];
  everyDate?: boolean;
  seatsByDate?: Record<string, EventGuestSeat[]>;
  datesChosen?: 'all' | 'some' | 'none';
  [key: string]: unknown;
}

export interface EventGuestPage {
  guests: EventGuest[];
  /** Absent once the list is exhausted. */
  nextCursor?: string;
  [key: string]: unknown;
}

/** A row that changed nothing, and why. */
export interface EventGuestProblem {
  /** Position in the request, from 0. */
  index: number;
  error: string;
  field?: string;
  [key: string]: unknown;
}

export interface EventGuestBatch {
  guests: EventGuest[];
  problems: EventGuestProblem[];
  /** Present when the call stopped before placing every seat: send the same rows with a new key. */
  pending?: { seats: number; removals: number; [key: string]: unknown };
  [key: string]: unknown;
}

export interface EventGuestImport {
  counts: {
    new: number;
    updated: number;
    removed: number;
    removedWithSeats: number;
    seatsPlaced: number;
    parties: number;
    /** Rows with a problem. */
    problems: number;
    [key: string]: unknown;
  };
  /** Rows that changed nothing. `row` counts from 1. */
  problems: Array<{ row: number; error: string; field?: string; [key: string]: unknown }>;
  /** Present when the call stopped before placing or freeing every seat. */
  pending?: { seats: number; removals: number; [key: string]: unknown };
  /** With `removeMissing`: guests who stay on the list, and why. */
  notRemoved?: Array<{ guestId: string; name: string; error: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventGuestSummary {
  total: number;
  invited: number;
  opened: number;
  chosen: number;
  cancelled: number;
  seats: { chosen: number; toChoose: number; [key: string]: unknown };
  sources: Array<EventGuestOrigin & { count: number }>;
  /** Guests per group; guests with no group are left out. */
  groups: Array<{ group: string; count: number; chosen: number; [key: string]: unknown }>;
  partners: Array<{ id: string; name: string; count: number; chosen: number; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventGuestGroups {
  groups: Array<{
    group: string | null;
    seatTypes: string[] | null;
    seatsEach: number;
    opensAt?: number | null;
    [key: string]: unknown;
  }>;
  /** The event's seat types, to choose from. */
  seatTypes: Array<{ key: string; name: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventGuestParty {
  id: string;
  chooserId: string;
  guestIds: string[];
  [key: string]: unknown;
}

export interface EventGuestSendResult {
  /** Guests emailed now. */
  queued: number;
  /** Guests asked for but not emailed. */
  skipped: number;
  /** Guests emailed later, as the daily email allowance lets them. */
  waiting?: number;
  [key: string]: unknown;
}

export interface EventGuestSeating {
  /** Guests given seats by this call. */
  seated: number;
  seatsPlaced: number;
  notSeated: Array<{ guestId: string; reason: string; [key: string]: unknown }>;
  /** More guests to work through: send it as `cursor`. */
  next: string | null;
  [key: string]: unknown;
}

export interface EventGuestPartnerResult {
  given: number;
  unchanged: number;
  seatsKept: number;
  freed: Array<{ guestId: string; seats: EventGuestSeat[]; [key: string]: unknown }>;
  notGiven: Array<{ guestId: string; reason: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventGuestHistory {
  history: Array<{ at: number; kind: string; by: string; [key: string]: unknown }>;
  /** Every seat the history mentions, by label. */
  seats?: Record<string, { label: string; display: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface EventGuestSource {
  id: string;
  kind: string;
  label: string;
  state: 'active' | 'paused' | 'stopped';
  stateReason: string | null;
  guests: number;
  lastMessageAt: number | null;
  createdAt: number;
  /** A hook address only. */
  hook?: {
    url: string;
    check: 'signature' | 'token' | 'secret';
    mapping: EventGuestSourceMapping | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface EventGuestSourceWithSecret {
  source: EventGuestSource;
  /** Returned once. Keep it on the tool's side only. */
  secret: string;
  [key: string]: unknown;
}

export interface EventGuestSourceSample {
  sample: Record<string, unknown>;
  receivedAt: number;
  [key: string]: unknown;
}

export type GuestEventName =
  | 'guest.added'
  | 'guest.seat_chosen'
  | 'guest.seat_changed'
  | 'guest.released'
  | 'guest.removed';

export interface GuestEvent {
  /** The same id the webhook for this change carries. */
  occurrenceId: string;
  event: GuestEventName;
  at: number;
  payload: {
    eventKey: string;
    seriesKey?: string | null;
    guest: { id: string; [key: string]: unknown };
    at: number;
    livemode: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** A guest to add or update. A field left out keeps what the guest has. */
export interface EventGuestInput {
  /** The guest's name. */
  name: string;
  /** The guest's email address. The same email is the same guest. */
  email: string;
  /** Phone number, or null. */
  phone?: string | null;
  /** The group the guest belongs to, or null. */
  group?: string | null;
  /** Seats the guest may choose, 1 to 20; null for the group's number. */
  seatsAllowed?: number | null;
  /** Locale tag such as `ko` or `pt-BR`, or null. */
  language?: string | null;
  /** Your own id for the person. The same reference is the same guest. */
  reference?: string | null;
  /** Any text. Guests with the same text choose together, 2 to 20 people. */
  party?: string | null;
  /** Whether this guest chooses for the party. */
  partyChooser?: boolean;
  /** Seat labels your team chose for the guest. */
  seats?: string[];
  /** Up to 10 text values of your own. */
  extra?: Record<string, string>;
  /** Partner id or name to give the guest to. */
  partner?: string | null;
  /**
   * On an event series, the dates the guest comes: event keys or `YYYY-MM-DD` days. Null for every
   * date.
   */
  dates?: string[] | null;
}

/** Finds guests by the same filters as the guest list. Filters left out match everyone. */
export interface EventGuestFilter {
  /** `invited`, `opened`, `chosen`, `cancelled`, or `not_chosen` for invited or opened. */
  status?: 'invited' | 'opened' | 'chosen' | 'cancelled' | 'not_chosen';
  /** Only guests of this group, any case. */
  group?: string;
  /** Only guests from this source: an id, or a kind such as `api` or `file`. */
  source?: string;
  /** Only the members of this party. */
  party?: string;
  /** Part of a name, an email or a reference, or a whole seat. */
  q?: string;
  /** Only guests whose seat changed at least once. */
  changed?: boolean;
  /** Only guests whose seat your team gave. */
  givenByTeam?: boolean;
  /** Only guests in a party of two or more. */
  inParty?: boolean;
  /** `pending`: only guests whose seat has not reached their source yet. */
  backInSource?: 'pending';
  /** Only the guests of this partner; `any` for guests of any partner, `none` for your own. */
  partner?: string;
}

/** Filters and paging for the guest list. */
export interface EventGuestListOptions extends EventGuestFilter {
  /**
   * On a date of an event series: `all`, `some` or `none` of the dates the guest comes are chosen.
   */
  datesChosen?: 'all' | 'some' | 'none';
  /**
   * On a date of an event series: only guests who come this date, an event key or a `YYYY-MM-DD`
   * day.
   */
  date?: string;
  /** Page size. Defaults to 50 and is capped at 200. */
  limit?: number;
  /** The `nextCursor` of the page before. */
  cursor?: string;
}

export interface AddEventGuestsParams {
  /** The guests: 1 to 1,000. */
  guests: EventGuestInput[];
  /**
   * `email` or `none`: whether SeatLayer emails the guests this call adds their link. Left out, the
   * event's own setting decides.
   */
  send?: 'email' | 'none';
}

export interface ImportEventGuestsParams {
  /** Rows read from the file, with its columns matched to guest fields: up to 20,000. */
  rows: EventGuestInput[];
  /** Whether to remove guests an earlier file added that these rows leave out. */
  removeMissing?: boolean;
  /**
   * `email` or `none`: whether SeatLayer emails the guests this call adds their link. Left out, the
   * event's own setting decides.
   */
  send?: 'email' | 'none';
  /** Whether to only answer what the rows would do. */
  dryRun?: boolean;
  /** The file's name, without a path. */
  fileName?: string;
}

export interface UpdateEventGuestParams {
  /** New name. */
  name?: string;
  /** New email address. */
  email?: string;
  /** New phone number, or null to clear it. */
  phone?: string | null;
  /** New group, or null for none. */
  group?: string | null;
  /** Seats the guest may choose, or null for the group's number. */
  seatsAllowed?: number | null;
  /** New language, or null for the event's. */
  language?: string | null;
  /** Your own text values. Only the ones sent change; null removes one. */
  extra?: Record<string, string | null>;
  /** Partner id or name, or null to take the guest back. */
  partner?: string | null;
  /** On an event series, the dates the guest comes; null for every date. */
  dates?: string[] | null;
}

/** Where one guest group may sit, and how many seats each guest chooses. */
export interface EventGuestGroupRule {
  /** The group's name, or null for guests with no group. */
  group: string | null;
  /** Category keys the group may sit in; empty for any open seat, null for not decided yet. */
  seatTypes: string[] | null;
  /** Seats each guest of the group chooses, 1 to 20. */
  seatsEach: number;
  /** When the group's seat choice opens, in epoch milliseconds; null for the list's own time. */
  opensAt?: number | null;
}

export interface CreateEventGuestPartyParams {
  /** The guests, 2 to 20, who have not chosen yet. */
  guestIds: string[];
  /** The guest who chooses for everyone. */
  chooserId: string;
}

/** The guests an email goes to, by id or by filter. */
export interface EventGuestTarget {
  /** These guests: 1 to 1,000. */
  guestIds?: string[];
  /** Every guest these filters find. */
  filter?: EventGuestFilter;
}

export interface GiveEventGuestsBestSeatsParams extends EventGuestTarget {
  /** The `next` of the call before. */
  cursor?: string;
}

export interface GiveEventGuestsToPartnerParams {
  /** The guests to give: 1 to 1,000. */
  guestIds: string[];
  /** Partner id or name, or null to take the guests back. */
  partner: string | null;
  /** Whether to only answer what would happen. */
  dryRun?: boolean;
}

/**
 * Where each guest field is in the tool's message, as dot paths such as `answers.email`. It needs
 * `email`, and `name` or both `firstName` and `lastName`.
 */
export interface EventGuestSourceMapping {
  /** Path of the email address. */
  email: string;
  /** Path of the tool's own id for the person. */
  reference?: string;
  /** Path of the full name. */
  name?: string;
  /** Path of the first name. */
  firstName?: string;
  /** Path of the last name. */
  lastName?: string;
  /** Path of the group. */
  group?: string;
  /** Path of the language. */
  language?: string;
  /** Path of the number of seats. */
  seatsAllowed?: string;
  /** Up to 10 extra fields: the name on the list, and the path. */
  extra?: Record<string, string>;
  /** How the tool says a person cancelled. */
  cancel?: { path: string; value: string };
}

export interface CreateEventGuestSourceParams {
  /** `hook`. */
  kind: 'hook';
  /** How the tool proves a call is its own: `signature` (the default), `token` or `secret`. */
  check?: 'signature' | 'token' | 'secret';
}

export interface UpdateEventGuestSourceParams {
  /** `active` or `paused`. */
  state?: 'active' | 'paused';
  /** `signature`, `token` or `secret`. */
  check?: 'signature' | 'token' | 'secret';
  /** Where each guest field is in the tool's message. */
  mapping?: EventGuestSourceMapping;
}

/** Filters for recent guest changes. */
export interface GuestEventListOptions {
  /** Only changes of this kind, such as `guest.seat_chosen`. */
  event?: GuestEventName;
  /** Only changes on this event. */
  eventKey?: string;
  /** How many. Defaults to 25 and is capped at 100. */
  limit?: number;
}

/** The API takes 1 for a filter that is on; one that is off is left out. */
function filterFields(filter: EventGuestFilter): Record<'changed' | 'givenByTeam' | 'inParty', 1 | undefined> {
  return {
    changed: filter.changed ? 1 : undefined,
    givenByTeam: filter.givenByTeam ? 1 : undefined,
    inParty: filter.inParty ? 1 : undefined,
  };
}

function withFilter(params: EventGuestTarget): Record<string, unknown> {
  if (!params.filter) return { ...params };
  return { ...params, filter: { ...params.filter, ...filterFields(params.filter) } };
}

/**
 * Guest lists: the people invited to an event, their links, parties, groups and
 * seats, and the tools they come from.
 *
 * Turn an event into a guest-list event with `whoCanBook` on `events.create` or
 * `events.update`. Guest lists need an event on SeatLayer checkout or a free one.
 */
export class Guests {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  #path(eventKey: string, suffix: string): string {
    return `/v1/events/${encodeURIComponent(eventKey)}${suffix}`;
  }

  /**
   * Add up to 1,000 guests to an event's guest list, or update them. The same email or the same
   * reference is the same guest, never a second one. Rows that changed nothing come back in
   * `problems`. Retried safely with one Idempotency-Key.
   */
  addEventGuests(
    eventKey: string,
    params: AddEventGuestsParams,
    options: { idempotencyKey?: string } = {},
  ): Promise<EventGuestBatch> {
    return this.#http.postWithHeaderReplay(this.#path(eventKey, '/guests'), {
      body: params,
      idempotencyKey: options.idempotencyKey,
    });
  }

  /** List an event's guests, one page at a time. */
  listEventGuests(eventKey: string, options: EventGuestListOptions = {}): Promise<EventGuestPage> {
    return this.#http.get(this.#path(eventKey, '/guests'), {
      query: { ...options, ...filterFields(options) },
    });
  }

  /** Read one guest. */
  retrieveEventGuest(eventKey: string, guestId: string): Promise<EventGuest> {
    return this.#http.get(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}`));
  }

  /**
   * Change a guest's details. A new email address gives the guest a new link, and the old one
   * stops. Sent once.
   */
  updateEventGuest(eventKey: string, guestId: string, params: UpdateEventGuestParams): Promise<EventGuest> {
    return this.#http.patch(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}`), { body: params });
  }

  /**
   * Remove a guest: their seats are freed and their link stops. Resolves with nothing (204). Sent
   * once.
   */
  deleteEventGuest(eventKey: string, guestId: string): Promise<void> {
    return this.#http.delete(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}`));
  }

  /** Give a guest a new link; the old one stops working. Sent once. */
  rotateEventGuestLink(eventKey: string, guestId: string): Promise<{ link: string; [key: string]: unknown }> {
    return this.#http.post(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}/link`));
  }

  /**
   * Import a guest file's rows, or check them first. With `dryRun` the answer says what the rows
   * would do, and nothing changes. When the answer has `pending`, send the same rows again with a
   * new key. Retried safely with one Idempotency-Key.
   */
  importEventGuests(
    eventKey: string,
    params: ImportEventGuestsParams,
    options: { idempotencyKey?: string } = {},
  ): Promise<EventGuestImport> {
    return this.#http.postWithHeaderReplay(this.#path(eventKey, '/guests/import'), {
      body: params,
      idempotencyKey: options.idempotencyKey,
    });
  }

  /** Count an event's guests by state, source and group. */
  retrieveEventGuestSummary(eventKey: string): Promise<EventGuestSummary> {
    return this.#http.get(this.#path(eventKey, '/guests/summary'));
  }

  /** Download an event's guest list as CSV. */
  exportEventGuestsCsv(eventKey: string): Promise<string> {
    return this.#http.getText(this.#path(eventKey, '/guests.csv'));
  }

  /** Read where each guest group may sit. */
  retrieveEventGuestGroups(eventKey: string): Promise<EventGuestGroups> {
    return this.#http.get(this.#path(eventKey, '/guest-groups'));
  }

  /** Replace where each guest group may sit. A group left out has no rule afterwards. Sent once. */
  replaceEventGuestGroups(
    eventKey: string,
    params: { groups: EventGuestGroupRule[] },
  ): Promise<EventGuestGroups> {
    return this.#http.put(this.#path(eventKey, '/guest-groups'), { body: params });
  }

  /** Make a party of guests who choose together. Sent once. */
  createEventGuestParty(eventKey: string, params: CreateEventGuestPartyParams): Promise<EventGuestParty> {
    return this.#http.post(this.#path(eventKey, '/parties'), { body: params });
  }

  /** Let another person in a party choose. Sent once. */
  updateEventGuestParty(
    eventKey: string,
    partyId: string,
    params: { chooserId: string },
  ): Promise<EventGuestParty> {
    return this.#http.patch(this.#path(eventKey, `/parties/${encodeURIComponent(partyId)}`), {
      body: params,
    });
  }

  /** End a party; each person then chooses alone. Resolves with nothing (204). Sent once. */
  deleteEventGuestParty(eventKey: string, partyId: string): Promise<void> {
    return this.#http.delete(this.#path(eventKey, `/parties/${encodeURIComponent(partyId)}`));
  }

  /** Take a guest out of a party. Resolves with nothing (204). Sent once. */
  deleteEventGuestPartyMember(eventKey: string, partyId: string, guestId: string): Promise<void> {
    return this.#http.delete(
      this.#path(eventKey, `/parties/${encodeURIComponent(partyId)}/members/${encodeURIComponent(guestId)}`),
    );
  }

  /**
   * Email guests their links now. Name the guests by id or by filter. A send bigger than the daily
   * email allowance goes out over the next days. Retried safely with one Idempotency-Key.
   */
  sendEventGuestLinks(
    eventKey: string,
    params: EventGuestTarget,
    options: { idempotencyKey?: string } = {},
  ): Promise<EventGuestSendResult> {
    return this.#http.postWithHeaderReplay(this.#path(eventKey, '/guests/send'), {
      body: withFilter(params),
      idempotencyKey: options.idempotencyKey,
    });
  }

  /**
   * Remind guests who have not chosen. A guest gets at most one reminder a week. Retried safely
   * with one Idempotency-Key.
   */
  remindEventGuests(
    eventKey: string,
    params: EventGuestTarget,
    options: { idempotencyKey?: string } = {},
  ): Promise<EventGuestSendResult> {
    return this.#http.postWithHeaderReplay(this.#path(eventKey, '/guests/reminders'), {
      body: withFilter(params),
      idempotencyKey: options.idempotencyKey,
    });
  }

  /** Free a guest's seats, so they choose again. Sent once. */
  releaseEventGuestSeats(eventKey: string, guestId: string): Promise<EventGuest> {
    return this.#http.post(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}/release`));
  }

  /** Move a guest to other seats in one step. Sent once. */
  replaceEventGuestSeats(
    eventKey: string,
    guestId: string,
    params: { seats: string[] },
  ): Promise<EventGuest> {
    return this.#http.post(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}/move`), {
      body: params,
    });
  }

  /** Give one guest these seats. Seats the guest already has are kept. Sent once. */
  giveEventGuestSeats(eventKey: string, guestId: string, params: { seats: string[] }): Promise<EventGuest> {
    return this.#http.post(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}/seats`), {
      body: params,
    });
  }

  /**
   * Give the best free seats to guests who have none. One call works through 50 guests at most.
   * While `next` is not null, call again with it as `cursor`. Sent once.
   */
  giveEventGuestsBestSeats(
    eventKey: string,
    params: GiveEventGuestsBestSeatsParams,
  ): Promise<EventGuestSeating> {
    return this.#http.post(this.#path(eventKey, '/guests/seat'), { body: withFilter(params) });
  }

  /**
   * Give guests to a partner, or take them back. A guest in a party brings the whole party. With
   * `dryRun` nothing changes. Retried safely with one Idempotency-Key.
   */
  giveEventGuestsToPartner(
    eventKey: string,
    params: GiveEventGuestsToPartnerParams,
    options: { idempotencyKey?: string } = {},
  ): Promise<EventGuestPartnerResult> {
    return this.#http.postWithHeaderReplay(this.#path(eventKey, '/guests/partner'), {
      body: params,
      idempotencyKey: options.idempotencyKey,
    });
  }

  /** List what happened to a guest, and who did it. */
  listEventGuestHistory(eventKey: string, guestId: string): Promise<EventGuestHistory> {
    return this.#http.get(this.#path(eventKey, `/guests/${encodeURIComponent(guestId)}/history`));
  }

  /** List where an event's guests come from. */
  listEventGuestSources(eventKey: string): Promise<{ sources: EventGuestSource[] }> {
    return this.#http.get(this.#path(eventKey, '/guest-sources'));
  }

  /** Make a hook address another tool sends guests to. The secret is returned once. Sent once. */
  createEventGuestSource(
    eventKey: string,
    params: CreateEventGuestSourceParams,
  ): Promise<EventGuestSourceWithSecret> {
    return this.#http.post(this.#path(eventKey, '/guest-sources'), { body: params });
  }

  /** Pause or resume a source, change how its calls are checked, or match its fields. Sent once. */
  updateEventGuestSource(
    eventKey: string,
    sourceId: string,
    params: UpdateEventGuestSourceParams,
  ): Promise<{ source: EventGuestSource }> {
    return this.#http.patch(this.#path(eventKey, `/guest-sources/${encodeURIComponent(sourceId)}`), {
      body: params,
    });
  }

  /** Stop a source for good; its guests stay on the list. Sent once. */
  deleteEventGuestSource(eventKey: string, sourceId: string): Promise<{ source: EventGuestSource }> {
    return this.#http.delete(this.#path(eventKey, `/guest-sources/${encodeURIComponent(sourceId)}`));
  }

  /** Read the first message a tool sent, to match its fields. */
  retrieveEventGuestSourceSample(eventKey: string, sourceId: string): Promise<EventGuestSourceSample> {
    return this.#http.get(this.#path(eventKey, `/guest-sources/${encodeURIComponent(sourceId)}/sample`));
  }

  /** Give a hook address a new address and secret. The secret is returned once. Sent once. */
  rotateEventGuestSourceHook(eventKey: string, sourceId: string): Promise<EventGuestSourceWithSecret> {
    return this.#http.post(
      this.#path(eventKey, `/guest-sources/${encodeURIComponent(sourceId)}/rotate-hook`),
    );
  }

  /** List recent guest changes, as webhooks send them. */
  listGuestEvents(options: GuestEventListOptions = {}): Promise<{ data: GuestEvent[] }> {
    return this.#http.get('/v1/guest-events', { query: { ...options } });
  }
}
