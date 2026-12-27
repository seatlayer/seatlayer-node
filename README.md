# SeatLayer Node.js SDK: seat booking, reserved seating and season ticket API

[![CI](https://github.com/seatlayer/seatlayer-node/actions/workflows/ci.yml/badge.svg)](https://github.com/seatlayer/seatlayer-node/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@seatlayer/server?label=%40seatlayer%2Fserver)](https://www.npmjs.com/package/@seatlayer/server)
[![Node.js](https://img.shields.io/node/v/@seatlayer/server.svg)](https://www.npmjs.com/package/@seatlayer/server)
[![License: MIT](https://img.shields.io/badge/license-MIT-111827.svg)](LICENSE)

Book reserved seats from an Express route or a Next.js route handler: `@seatlayer/server` is
SeatLayer's official TypeScript SDK for Node.js 20.19.4 and newer. It reads the seats a buyer holds
with their real prices, books them under your own order id, and runs box office sales, season
tickets and signed webhooks, with no runtime dependencies and types for both ESM and CommonJS.

## What SeatLayer is

SeatLayer is reserved-seat ticketing and seating software: organizers sell with hosted checkout,
a box office, door check-in and season tickets, and platforms add the same seat maps, with 3D
seat views, through the SeatLayer SDK and API. One chart drives the 2D map, the 3D venue and the
view from each seat (3D for venues up to 60,000 seats; the 2D map benchmarked at 200,000 seats).

[Website](https://seatlayer.io/) · [For developers](https://seatlayer.io/developers/) ·
[Season tickets](https://seatlayer.io/season-tickets/) · [Pricing](https://seatlayer.io/pricing/) ·
[Live demo](https://seatlayer.io/demo/)

[`@seatlayer/server` on npm](https://www.npmjs.com/package/@seatlayer/server) ·
[Node.js server SDK guide](https://docs.seatlayer.io/server-sdk/node/) ·
[SeatLayer SDK and API overview](https://seatlayer.io/developers/) ·
[SeatLayer JavaScript seat map SDK](https://www.npmjs.com/package/@seatlayer/js) ·
[Server API reference](https://docs.seatlayer.io/server-api/events/)

> **Server-side only.** This package authenticates with your secret key. Never bundle it into a
> browser, a mobile app, or anything a ticket buyer can open. Browser surfaces get short-lived,
> origin-bound tokens that you mint here. See [Embedding the control room](#embedding-the-control-room).

**What SeatLayer keeps and what you keep.** With your own checkout, SeatLayer keeps the seats:
holds, bookings, the prices set on the chart, sales channels and webhooks. Your platform keeps the
buyer, the payment, the order, the tickets and refunds, and no booking method takes buyer, payment
or ticket data. For events and seasons sold through SeatLayer's checkout, `orders` lists those
orders and refunds, cancels and resends event orders; season orders are refunded and resent with
`seasons.refundSeasonOrder` and `seasons.resendSeasonOrderTickets`. `holders` manages season ticket holders: their tickets, transfers,
returns and renewals.

**How it works:** the buyer picks and holds seats in your website or app with your public key. Your server then reads the hold, takes the payment through your own provider, and books the seats with this SDK and your secret key.

**Start here:** [Quickstart](https://docs.seatlayer.io/start/quickstart/) · [Holds and checkout](https://docs.seatlayer.io/buyer-sdk/holds-and-checkout/) · [Node.js server SDK guide](https://docs.seatlayer.io/server-sdk/node/) · [SDK catalog](https://docs.seatlayer.io/sdk-catalog.json) · [Pricing](https://seatlayer.io/pricing/): 100 sold seats free every month, then 10¢ down to 5¢ per sold seat. No subscription, and purchased credits never expire. Test mode is free.

## Install the Node.js seat booking SDK

```bash
npm install @seatlayer/server
```

Requires Node 20.19.4 or newer. No runtime dependencies.

### Versions

From 1.0.0 on, a 1.x update can add calls, options and answer fields, but it never removes or
renames one, so your code keeps working. An update may drop a Node.js version that its makers no
longer support.

**Coming from 0.x?** Set `"@seatlayer/server": "^1.0.0"` in your `package.json`. A range such as
`^0.13.0` does not reach it. The
[changelog](https://github.com/seatlayer/seatlayer-node/blob/main/CHANGELOG.md) says what to check
in your code.

## Quick start

```ts
import { SeatLayer } from '@seatlayer/server';

const seatlayer = new SeatLayer(process.env.SEATLAYER_SECRET_KEY!);

// 1. Materialize a published catalog template as the organiser's draft chart.
// Replace this placeholder with a template id from your catalog.
const { meta: chart } = await seatlayer.templates.instantiateTemplate('your-published-template');
await seatlayer.charts.publish(chart.id);

// 2. Create an event on it.
const { meta: event } = await seatlayer.events.create({
  chartId: chart.id,
  name: 'Spring Gala',
  startsAt: Date.parse('2026-09-12T19:30:00Z'),
  currency: 'EUR', // omit to inherit the workspace currency
  region: 'western-europe', // nearest to the event venue; India uses 'asia-pacific'
});

// 3. Sell four seats over the phone.
const held = await seatlayer.inventory.holdBestAvailable(event.key, { qty: 4 });
// … take payment against held.items, which carry authoritative prices …
await seatlayer.inventory.book(event.key, { holdId: held.holdId, bookingRef: 'order-8842' });
```

## Event hosting region

Pass `region` to `events.create` based on the **event venue**, not your API server or office.
It controls the initial placement of the Event's live inventory; an existing Event
cannot be moved later. Omit it to inherit the workspace default (`western-europe` for new accounts).
Set that default with `workspaces.create({ name, defaultRegion })` or
`workspaces.update(workspaceId, { defaultRegion })`; changing it affects only future Events.

- `western-europe`, `eastern-europe`, `north-america-east`, `north-america-west`, `south-america`
- `asia-pacific`, `northeast-asia`, `southeast-asia`, `oceania`, `africa`, `middle-east`

The hint is best effort, not a data-residency guarantee. See the
[full Event region guide](https://docs.seatlayer.io/server-api/event-regions/).

## Test vs live

Keys carry their own mode. `sk_test_…` keys can only touch test-mode events, and `sk_live_…` keys
only live ones; crossing them returns `403 mode_mismatch`, surfaced as
`SeatLayerAuthError` with `isModeMismatch === true`.

```ts
const seatlayer = new SeatLayer(process.env.SEATLAYER_SECRET_KEY!);
if (process.env.NODE_ENV === 'production' && seatlayer.mode !== 'live') {
  throw new Error('Refusing to boot production against test-mode seating data.');
}
```

## Book reserved seats from Node.js

**Buyer picks seats in the browser.** Your frontend holds them; your backend confirms the price and
books. Never price from what the browser sent you: `retrieveHold` is the authoritative answer.

```ts
const hold = await seatlayer.inventory.retrieveHold(eventKey, holdId);
if (hold.status !== 'active') throw new Error('Hold is no longer active.');
if (!hold.items.length) throw new Error('Hold has no items.');
const currency = hold.items[0]!.currency;
if (!hold.items.every((item) => item.currency === currency)) {
  throw new Error('A hold must use one currency.');
}
const total = hold.items.reduce((sum, item) => sum + item.unitPrice * (item.quantity ?? 1), 0);
// … charge `total` in `currency` …
await seatlayer.inventory.book(eventKey, { holdId, bookingRef: charge.id });
```

**Your backend picks the seats.** Phone orders, box office, comps. No browser involved.

```ts
// Payment already taken: book outright, so nothing is stranded if a second call fails.
await seatlayer.inventory.bookBestAvailable(eventKey, { qty: 2, bookingRef: 'phone-1183' });

// Or name the seats yourself.
await seatlayer.inventory.book(eventKey, { labels: ['A-1', 'A-2'], bookingRef: 'comp-14' });
```

`bookingRef` is your stable link between a SeatLayer booking and your own order. The SDK
trims it, refuses an empty value before making a request, and echoes the normalized reference in
booking and cancellation results. It is not a SeatLayer Order id.

## Booking History

`listBookings` and `retrieveBooking` show what was booked: seat labels, category, section and
channel, quantities and the price set on each seat when it was booked; `retrieveBooking` also
lists the changes since, up to the latest 200. They hold no buyer, payment or ticket details.

```ts
const page = await seatlayer.inventory.listBookings(eventKey, {
  q: 'A-12',
  state: 'booked',
  limit: 50,
});

const detail = await seatlayer.inventory.retrieveBooking(
  eventKey,
  page.bookings[0].bookingRef,
);
```

To release booked inventory, first record the refund or cancellation in your own system, then
cancel with the same reference that booked it:

```ts
await seatlayer.inventory.unbook(eventKey, {
  labels: ['A-12'],
  bookingRef: 'order-8842',
});
```

`unbook` puts the seats back on sale and records the change. It does not refund money or cancel,
email or re-scan tickets your platform issued.

## Season tickets (Fixed Renewable Seasons)

`seatlayer.seasons` has all 104 season operations: create a season from its dates
and Plans, sell one seat across every date with the browser `SeasonPicker`, import
last season's holders, offer and take renewals with your checkout or SeatLayer's,
move or cancel a date for every holder at once, set season seats aside, and read
sales and seat reports with CSV exports.

Use a test key and test Events to validate the complete fixed Plan before
creating anything. Validation is read-only and returns exact incompatibility
codes, Event fields, and remediation.

```ts
const checked = await seatlayer.seasons.validateSeason({
  eventKeys: ['ev_test_thursday_1', 'ev_test_thursday_2'],
});
if (!checked.valid) throw new Error(JSON.stringify(checked.issues));

const { season: draft } = await seatlayer.seasons.createSeason({
  name: 'Thursday series',
  edition: '2026–27',
  eventKeys: checked.eventKeys,
}, { idempotencyKey: 'season-2026-thursday' });

const activation = await seatlayer.seasons.activateSeason(draft.key, draft.revision);
const active = await seatlayer.seasons.waitForSeasonLifecycle(activation);
const plan = active.season.plans.find((candidate) => candidate.publicationState === 'draft')!;

const publication = await seatlayer.seasons.publishSeasonPlan(
  active.season.key,
  plan.key,
  active.season.revision,
);
const published = await seatlayer.seasons.waitForSeasonLifecycle(publication);
```

Activating a season does not publish its Plans, and publishing does not open
sales: `openSeasonSales` does. With your own checkout, until a checkout test or
the buyer rehearsal below has passed, `openSeasonSales` answers with a
`checkout_test_missing` warning. The season stays off your SeatLayer website
until you set `audience: 'public'`.
Create all additional fixed Plans while the Season is still a draft. Each Plan
is immutable after activation; published Plans can be superseded only while
sales are closed or ended.

A test season never becomes live. `duplicateSeasonToLive` copies it onto the
live events you name, as a new season with its sales closed. If a lifecycle call
answers before it has finished, wait with `waitForSeasonLifecycle` instead of
sending a new action.

### Season buyer integration

Create a buyer session for one website origin on your server, keep its `bss_`
token in memory and pass it to the JavaScript `SeasonPicker`. Before charging,
read the season hold: it lists the event, seat, category, optional tier and
quantity for each date but no price (`pricingAuthority` is `"host"` and
`authoritativeAmountIncluded` is `false`), so you calculate and charge the
package price yourself. Book and cancel with ids you choose and keep, so a
repeat is safe; a cancellation says what happens to the holder's renewal right
through `rightDisposition`.

```ts
const session = await seatlayer.seasons.createSeasonBuyerAccessSession(seasonKey, {
  allowedOrigin: 'https://tickets.example.com',
  includePublic: true,
});
const { hold } = await seatlayer.seasons.retrieveSeasonHold(seasonKey, operationId);
const booked = await seatlayer.seasons.bookSeasonHold(seasonKey, operationId, {
  bookActionId: 'sba_order_1183', bookingRef: 'order_1183',
});
await seatlayer.seasons.waitForSeasonBooking(seasonKey, booked);
await seatlayer.seasons.cancelSeasonBooking(seasonKey, 'sba_order_1183', {
  cancelActionId: 'sca_order_1183', bookingRef: 'order_1183',
  planActivationId: session.planActivationId, rightDisposition: 'preserve',
});
await seatlayer.seasons.validateSeasonBuyerRehearsal(seasonKey);
```

Before you open sales, run one test hold, booking and cancellation with their
webhooks, then call `validateSeasonBuyerRehearsal(seasonKey)`. It finds those
test records itself, so it takes no body.

### Incumbent import and same-seat renewal

Dry-run the exact prior Contract/Plan/seat-set mapping before committing it.
Every row carries a caller-stable row id, opaque holder and prior Contract
references, and may retain the incumbent booking reference. Invalid or
conflicting rows do not create a Contract or Seat Right.

```ts
const importInput = {
  successorPlanActivationId: published.plan.activationId!,
  rows: [{
    rowId: 'row_ada',
    holderRef: 'holder_ada',
    priorPlanActivationId: 'spa_2026_saturday',
    priorContractRef: 'legacy_contract_ada',
    existingBookingRef: 'legacy_booking_ada',
    labels: ['A-12'],
  }],
};

const dryRun = await seatlayer.seasons.createSeasonHolderImport(
  seasonKey,
  { ...importInput, dryRun: true },
  { idempotencyKey: 'incumbents-2027-dry-run' },
);
if (dryRun.import.rejectedCount) throw new Error(JSON.stringify(dryRun.import.rows));

await seatlayer.seasons.createSeasonHolderImport(
  seasonKey,
  importInput,
  { idempotencyKey: 'incumbents-2027-commit' },
);
const deadlineAt = Date.parse('2027-06-30T23:59:59Z');
const created = await seatlayer.seasons.createSeasonRenewalOffers(
  seasonKey,
  { successorPlanActivationId: importInput.successorPlanActivationId, deadlineAt },
  { idempotencyKey: 'renewal-offers-2027' },
);
// Above 100 contracts the answer is { job, batchId }: a renewal_run job makes the
// offers. Follow it with retrieveSeasonBulkJob, then page them with
// listSeasonRenewalOffers ({ cursor: page.nextCursor }).
if ('job' in created) return followRenewalRun(created.job, created.batchId);
const { offers } = created;

// A buyer's renewal click is not a payment. Commit only after your own
// checkout has taken the payment for this Plan.
const inspected = await seatlayer.seasons.inspectSeasonRenewalOffer(seasonKey, offers[0]!.offerId);
const accepted = await seatlayer.seasons.commitSeasonRenewalOffer(seasonKey, inspected.offer.offerId, {
  commitActionId: 'sba_renewal_ada_2027',
  orderRef: 'order_ada_2027',
  bookingRef: 'booking_ada_2027',
  planActivationId: inspected.offer.successorPlanActivationId,
});
const terminal = await seatlayer.seasons.waitForSeasonRenewal(seasonKey, accepted);
if (terminal.offer.state === 'partial_terminal') reconcile(terminal.offer.commitOutcomes);
```

Renewal intent normally comes from a browser session bound to the exact `buyerRef`/holder. For
a renewal taken by phone or at the box office, record it with your secret key first:
`createSeasonRenewalIntent(seasonKey, offerId)`, then take the payment and commit. A decline
can carry the holder's reason: `declineSeasonRenewalOffer(seasonKey, offerId, { reason })`.
To give a holder more time, call `extendSeasonRenewalOffer(seasonKey, offerId, deadlineAt)`
before the offer lapses; nothing is extended by default.

### Renewal with SeatLayer checkout

When SeatLayer takes the season's payments, renew a holder with no hosted page: read the price,
start a checkout, and send the holder to pay. Paying renews the offer on every date.

```ts
const quote = await seatlayer.seasons.retrieveSeasonRenewalQuote(seasonKey, offerId);
if (quote.problem === null) {
  const started = await seatlayer.seasons.createSeasonRenewalCheckout(
    seasonKey,
    offerId,
    { returnUrl: 'https://tickets.yourclub.example/renewed' },
    { idempotencyKey: `renew-${offerId}` },
  );
  redirect(started.payment.url!);
}
```

For one holder, `holders.createHolderRenewalCheckout(holderRef, offerId, params)` and
`holders.declineHolderRenewalOffer(holderRef, offerId, { reason })` do the same for an offer of
theirs.

### Season seats

Season seats are the seats a season sets aside on every date before its sales open. A season
buyer's hold then doesn't have to ask each date, and single-ticket buyers see those seats as
unavailable. They are off for every season until you send `inventoryMode: 'block'` on
`createSeason` or `updateSeason`. The season needs one package, and its sales must not have opened.

```ts
await seatlayer.seasons.updateSeason(seasonKey, { expectedRevision: revision, inventoryMode: 'block' });

let { job } = await seatlayer.seasons.setAsideSeasonBlock(seasonKey, {
  expectedRevision: revision,
  keepForSingleTickets: { sectionIds: ['sec_family'] },
});
while (job.state === 'planning' || job.state === 'running') {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  ({ job } = await seatlayer.seasons.retrieveSeasonBulkJob(seasonKey, job.jobId));
}
const { block } = await seatlayer.seasons.retrieveSeasonBlock(seasonKey);

// Release unsold season seats to single sale. Leave out `at` to release now.
await seatlayer.seasons.releaseSeasonBlock(seasonKey, {
  expectedRevision: block.revision,
  scope: { all: true },
  at: '2026-12-01T09:00:00Z',
});
```

- On an active season, block mode turns on by itself once every date has the seats, and
  `season.block.ready` is sent once. On a draft, `publishSeason` turns it on.
  `season.block.released` is sent once a release has run.
- In block mode, a date cancel (`createSeasonAmendment`, kind `cancel`) or
  `markSeasonPerformancePast` first takes the date off every season seat. Until that finishes the
  answer is a `202`: check it with `isSeasonDateLeavePending(result)`, then send the same request
  again after `Retry-After`.
- Refusals come through `SeatLayerError` with `code`, and nothing changes. For example
  `409 season_block_packages` (more than one package), `409 season_block_on_sale` (sales have
  opened), or `409 block_not_ready` from `openSeasonSales` before block mode is on.
- A partner's seat on a date (one a sales channel sells there) stays out of the block. It is
  listed in `block.notFreeOnEveryDate` with reason `channel`.

The [Season seats docs](https://docs.seatlayer.io/server-api/seasons/#season-seats) list every refusal.

## Guest lists and prices

Put named guests on an event and give each one a personal link to choose their seats.
`seatlayer.guests` adds them one by one, from a file or from a tool that sends you rows, gives them
seats, and tells you what changed. The event says who may book: `guests` (only the people on its
list) or `both` (guests choose first, then everyone), with SeatLayer checkout or free bookings.

```ts
const { meta: event } = await seatlayer.events.create({
  chartId,
  name: 'Members evening',
  bookingMode: 'free',
  whoCanBook: 'guests',
});

await seatlayer.guests.addEventGuests(event.key, {
  guests: [{ name: 'Sarah', email: 'sarah@example.com', seatsAllowed: 2 }],
  send: 'email',   // SeatLayer emails each new guest their link
});

const { guests } = await seatlayer.guests.listEventGuests(event.key, { status: 'chosen' });
```

Change what an event's tickets cost, or give single seats their own price. The revision you last
read stops two writers overwriting each other.

```ts
const { revision } = await seatlayer.events.retrieveEventPricing(eventKey);
await seatlayer.events.updateEventPricing(eventKey, {
  expectedRevision: revision,
  categories: [{ key: 'stalls', price: 45 }, { key: 'balcony', price: 30 }],   // every category, once
});
```

`seatlayer.events` also has group discounts (`replaceEventGroupDiscounts`), group bookings
(`updateEventGroupBookings`), and the tickets scanned at the door (`listEventCheckIns`).
`inventory.listBookingChanges` lists each new booking and cancellation once, and
`inventory.putUpForResale` puts a booked seat back on the market. `customers.createCustomerHandoff`
signs your own members in to their SeatLayer pages.

## Private allocations

`seatlayer.channels` manages event allocations and mints short-lived buyer access for a browser.
A channel id is routing/reporting metadata, never authority. Authenticate the buyer in your own
backend, then mint an event- and origin-bound bearer:

```ts
const access = await seatlayer.channels.createBuyerAccessSession(eventKey, {
  channelIds: ['chn_partner_a'],
  includePublic: false,
  allowedOrigin: 'https://tickets.marketplace.example',
  buyerRef: 'buyer_318',
});

// Return only access.token + access.expiresAt to the browser. Never the secret key.
```

For a managed invitation URL, use `createAccessLink`, persist the show-once URL immediately, and
use `rotateAccessLink` or `revokeAccessLink` if it is misplaced. In channel reports, `bookedValue`
is the total of the prices set on the booked seats, and `includesBookedValue` says whether the report includes it. `revenue` and `includesRevenue` are older names for the same values and still work.

## Listing and pagination

`list()` returns one page plus a `nextCursor`. When you want everything, `listAll()` pages for you
and yields as it goes. It is an async iterator rather than an array, because the point of paginating is
to *not* hold an unbounded list in memory.

```ts
// One page, your own paging.
const page = await seatlayer.events.list({ limit: 50 });
page.events;      // EventMeta[]
page.nextCursor;  // undefined once exhausted

// Or let the SDK walk it.
for await (const event of seatlayer.events.listAll()) {
  await sync(event);
}
```

Listing events includes live availability `counts` by default, which costs the server one
round-trip **per event**. `listAll()` turns them off automatically, since walking a whole catalogue is
exactly when you don't want that, and you can control it explicitly:

```ts
await seatlayer.events.list({ limit: 50, counts: false });
```

To list only the dates of one event series, pass its key:

```ts
await seatlayer.events.list({ seriesKey: 'ser_1' });
```

## Keeping a hold alive

When an order takes longer than the checkout window (an invoice, a phone sale), extend rather than
release and re-hold. Releasing first hands the seats to whoever is racing for them in between.

```ts
try {
  await seatlayer.inventory.extendHold(eventKey, { holdId, ttlMs: 10 * 60_000 });
} catch (error) {
  if (error instanceof SeatLayerConflictError) {
    // Gone, expired, or at its renewal cap: the buyer has to re-pick.
  }
}
```

## Embedding the control room

Your secret key never reaches a browser. Mint a scoped token instead and hand that to the widget.

```ts
const session = await seatlayer.sessions.createManageSession(eventKey, {
  allowedOrigin: 'https://box-office.yourplatform.com',
  capabilities: ['event:view', 'event:block'],
  expiresInSeconds: 3600,
});
```

The raw API safely defaults an omitted list to view-only (`event:view`). The SDK deliberately
requires an explicit non-empty `capabilities` list so the browser authority is visible during code
review. Grant only what the page needs. `event:cancel` puts a booking back on sale; it does not
refund anyone. To refund an order that SeatLayer's checkout took, grant `event:refund`.

The same pattern embeds the Designer in your own UI:

```ts
const { meta: chart } = await seatlayer.charts.create({ name: 'Riverside Theatre' });
const { session: designer } = await seatlayer.sessions.createDesignerSession({
  workspaceId,
  chartId: chart.id,
  allowedOrigin: 'https://app.yourplatform.com',
  authority: 'edit',
});
```

You can name both by your own ids instead: `workspace: { externalRef: 'club_42' }` and
`chart: { externalRef: 'main-ground' }`. The first call with a new id makes them.

## Webhooks

Verify every delivery against the **raw** body. Re-serialising it (`JSON.stringify(req.body)`)
changes the bytes and verification will fail.

```ts
import express from 'express';
import { verifyTimedWebhook, WebhookVerificationError } from '@seatlayer/server';

app.post('/webhooks/seatlayer', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const event = verifyTimedWebhook({
      payload: req.body,                                   // Buffer, not parsed JSON
      timedSignature: req.header('X-SeatLayer-Timed-Signature'),
      secret: process.env.SEATLAYER_WEBHOOK_SECRET!,
    });

    // SeatLayer sends an event again when your endpoint did not answer, so
    // ignore an occurrenceId you have already handled.
    if (await alreadyProcessed(event.occurrenceId)) return res.sendStatus(200);

    await handle(event);
    res.sendStatus(200);
  } catch (error) {
    if (error instanceof WebhookVerificationError) return res.sendStatus(401);
    throw error;
  }
});
```

In a Next.js route handler, pass `await request.text()` as `payload`.

`verifyTimedWebhook` refuses a delivery signed more than five minutes ago, so a captured one cannot
be sent to you again later. Set another limit with `toleranceSeconds`. `verifyWebhook` still checks
the older `X-SeatLayer-Signature` header, which has no time in it. `webhooks.sendTest(webhookId)`
sends a test delivery to your address and returns what it answered.

## Errors

```ts
import {
  SeatLayerAuthError,
  SeatLayerConflictError,
  SeatLayerRateLimitError,
} from '@seatlayer/server';

try {
  await seatlayer.inventory.holdBestAvailable(eventKey, { qty: 6 });
} catch (error) {
  if (error instanceof SeatLayerConflictError && error.isSoldOut) {
    return showAlternativeDates();          // a business outcome, not a bug
  }
  if (error instanceof SeatLayerRateLimitError) {
    return retryAfter(error.retryAfterSeconds);
  }
  if (error instanceof SeatLayerAuthError && error.isModeMismatch) {
    throw new Error('Test key pointed at a live event (or the reverse).');
  }
  throw error;
}
```

Every error carries `status`, `code`, `body`, and `requestId`. Quote the request id in support
requests.

## Reliability

**When the API is slow or away.** The SDK sends a call again after a dropped connection, a time-out,
and a 408, 429 or 5xx answer. By default it sends it up to five times and waits about 0.5, 1, 2 and
4 seconds in between, or as long as `Retry-After` says (up to 60 seconds after a 429, up to 10 after
other answers). The first try of a read gets 5 seconds, because a server that is just starting can
keep one request waiting while it answers the next one at once. Every other try gets `timeoutMs`,
and the whole call `totalTimeoutMs`. Only the wait a 429 asks for may go past the default total; a
total you set yourself is never passed.

**What is safe to send again.**

| Call | After a lost answer or a 5xx |
| --- | --- |
| Reads | Sent again |
| The 52 changes with exact header replay (below), refunds among them | Sent again with the same `Idempotency-Key`. While the first try is still running, the SDK waits for its answer |
| `inventory.hold`, `inventory.holdBestAvailable` | Sent again with a key made for that call, so you get the hold the first try made. `hold` with `replaceHoldId` is sent once |
| `inventory.book`, `inventory.boxOfficeBook` | Sent again: one `bookingRef` books each seat once |
| `seasons.bookSeasonHold`, `performanceGroups.bookPerformanceGroupHold`, `seasons.commitSeasonRenewalOffer`, `seasons.cancelSeasonBooking` | Sent again: your action id names the booking, the renewal or the cancel, so it is made once |
| `inventory.release` | Sent again |
| Every other change, and `request` with a change | Sent once |

A change that is sent once still goes out again when it never reached the API (the connection was
refused) and after a 429, because the API did nothing in both cases.

**When every try fails.** You get the last failure: a `SeatLayerError` with the API's `status` and
`code`, or a `SeatLayerConnectionError` when there was no usable answer. After a
`SeatLayerConnectionError` or a 5xx the change may still have been made. For the 52 changes the
error has `idempotencyKey`: send the same call with `{ idempotencyKey: error.idempotencyKey }` to
finish it. For a booking send the same `bookingRef` again, and for a season or run booking the same
action id too. For any other change, read the state first.

**Exact header replay.** Fifty-two mutations use it: `charts.create`, `charts.copy`, `templates.instantiateTemplate`,
`events.create`, `workspaces.create`, `performanceGroups.createPerformanceGroup`; 31 Season
operations (`createSeason`, `updateSeason`, `deleteSeason`, `publishSeason`, `createSeasonPlan`,
`updateSeasonPlan`, `deleteSeasonPlan`, `duplicateSeasonToLive`, `createSeasonHolderImport`,
`createSeasonHolderImportFromSeason`, `createSeasonRenewalOffers`, `createSeasonAmendment`,
`createSeasonPerformances`, `attachSeasonPerformances`, `deleteSeasonPerformance`,
`markSeasonPerformancePast`, `attachSeasonPlanPerformance`, `deleteSeasonPlanPerformance`,
`replaceSeasonPackagePrices`, `replaceSeasonStandingAreas`, `replaceSeasonTables`,
`createSeasonChannel`, `createSeasonCheckoutTest`, `refundSeasonOrder`, `cancelSeasonOrder`,
`cancelSeasonOrderDate`, `refundSeasonPerformance`, `releaseSeasonLapsedOffers`,
`createSeasonRenewalCheckout`, `setAsideSeasonBlock`, and `releaseSeasonBlock`);
`holders.updateHolder`, `holders.createHolderTransfer`, `holders.createHolderReturn`, and
`holders.createHolderRenewalCheckout`; `orders.refundEventOrder` and `orders.cancelEventOrder`;
`eventSeries.createEventSeries`, `eventSeries.addEventSeriesDates`, and
`eventSeries.updateEventSeries`; `events.copy`; and `guests.addEventGuests`,
`guests.importEventGuests`, `guests.sendEventGuestLinks`, `guests.remindEventGuests`, and
`guests.giveEventGuestsToPartner`. The SDK generates one `Idempotency-Key` and reuses it for every
attempt.

```ts
new SeatLayer({
  secretKey: process.env.SEATLAYER_SECRET_KEY!,
  maxRetries: 5,           // the most times one call is sent; 1 turns repeats off
  timeoutMs: 30_000,       // one try
  totalTimeoutMs: 60_000,  // the whole call, with every try and wait
});
```

## Escape hatch

For surface this SDK does not wrap yet. Raw reads are sent again like any read. Raw changes are sent
once, because the SDK cannot know that an unknown operation is safe to repeat:

```ts
await seatlayer.request('POST', '/v1/events/ev_1/some-new-route', { body: { … } });
```

## API surface

The client exposes these resources. Performance Groups cover runs, sessions, holds, and bookings;
Seasons cover catalogue, plan, sales, buyer-session, booking, renewal, occurrence, reporting,
outbox, and support operations, plus performances, package prices, holders, season orders, hosted
renewals, and seat reports. The CSV exports (`seasons.exportSeasonHoldersCsv`,
`seasons.exportSeasonOrdersCsv`, `orders.exportEventOrdersCsv`) resolve with the CSV text as a
string.

| Resource | Methods |
| --- | --- |
| `charts` | `list` `listAll` `create` `retrieve` `update` `delete` `copy` `archive` `unarchive` `publish` `createPanoramaManifestJob` `retrievePanoramaManifestJob` |
| `templates` | `instantiateTemplate` |
| `events` | `list` `listAll` `create` `retrieve` `retrieveConfigurationBinding` `updateConfigurationBinding` `update` `delete` `updatePoster` `deletePoster` `updateChart` `close` `reopen` `archive` `retrieveHoldTtl` `updateHoldTtl` `listTicketReleases` `updateTicketReleases` `closeTicketRelease` `retrieveReport` `retrieveLog` `retrieveEventBuyerCheckout` `replaceEventBuyerCheckout` `retrieveEventPaymentGateway` `replaceEventPaymentGateway` `retrieveEventSalesReadiness` `preflightEventSales` `transitionEventSales` `retrieveEventBookingFee` `replaceEventBookingFee` `listEventDiscountCodes` `createEventDiscountCode` `updateEventDiscountCode` `endEventDiscountCode` `deleteEventDiscountCode` `unarchive` `end` `copy` `retrieveEventPricing` `updateEventPricing` `listSeatPrices` `updateSeatPrices` `deleteSeatPrices` `listEventGroupDiscounts` `replaceEventGroupDiscounts` `retrieveEventGroupBookings` `updateEventGroupBookings` `listEventGroups` `sendGroupLeaderLink` `listEventCheckIns` |
| `guests` | `addEventGuests` `listEventGuests` `retrieveEventGuest` `updateEventGuest` `deleteEventGuest` `rotateEventGuestLink` `importEventGuests` `retrieveEventGuestSummary` `exportEventGuestsCsv` `retrieveEventGuestGroups` `replaceEventGuestGroups` `createEventGuestParty` `updateEventGuestParty` `deleteEventGuestParty` `deleteEventGuestPartyMember` `sendEventGuestLinks` `remindEventGuests` `releaseEventGuestSeats` `replaceEventGuestSeats` `giveEventGuestSeats` `giveEventGuestsBestSeats` `giveEventGuestsToPartner` `listEventGuestHistory` `listEventGuestSources` `createEventGuestSource` `updateEventGuestSource` `deleteEventGuestSource` `retrieveEventGuestSourceSample` `rotateEventGuestSourceHook` `listGuestEvents` |
| `eventSeries` | `createEventSeries` `listEventSeries` `retrieveEventSeries` `addEventSeriesDates` `updateEventSeries` |
| `orders` | `listOrders` `retrieveOrder` `listOrderTickets` `listEventOrders` `retrieveEventOrder` `exportEventOrdersCsv` `refundEventOrder` `cancelEventOrder` `resendEventOrderTickets` |
| `holders` | `listCustomers` `retrieveHolder` `updateHolder` `revokeHolderSessions` `listHolderSeasons` `listHolderTickets` `retrieveHolderTicket` `createHolderTransfer` `listHolderTransfers` `cancelHolderTransfer` `acceptHolderTransfer` `createHolderReturn` `createHolderRenewalCheckout` `declineHolderRenewalOffer` |
| `customers` | `createCustomerHandoff` `revokeCustomerHandoffs` |
| `inventory` | `hold` `holdBestAvailable` `bookBestAvailable` `extendHold` `retrieveHold` `release` `book` `boxOfficeBook` `unbook` `block` `unblock` `unblockAll` `retrieveAvailability` `updateAvailability` `listBookings` `retrieveBooking` `listInventoryBookings` `retrieveInventoryBooking` `blockBestAvailable` `putUpForResale` `removeFromResale` `listResaleListings` `retrieveResaleSummary` `listBookingChanges` `listInventoryBookingChanges` |
| `channels` | `listChannels` `createChannel` `updateChannel` `updateChannelAssignments` `listChannelAllocation` `retrieveChannelAccessPreview` `pauseChannel` `unpauseChannel` `archiveChannel` `retrieveChannelReport` `createBuyerAccessSession` `listBuyerAccessSessions` `revokeBuyerAccessSession` `createAccessLink` `listAccessLinks` `rotateAccessLink` `revokeAccessLink` |
| `sessions` | `createManageSession` `revokeManageSession` `createDesignerSession` `revokeDesignerSession` |
| `webhooks` | `list` `create` `update` `delete` `listDeliveries` `sendTest` `rotateSecret` `replayDelivery` |
| `workspaces` | `list` `create` `retrieve` `update` |
| `performanceGroups` | `listPerformanceGroups` `createPerformanceGroup` `retrievePerformanceGroup` `deletePerformanceGroup` `activatePerformanceGroup` `closePerformanceGroup` `retrievePerformanceGroupLifecycle` `createPerformanceGroupBuyerAccessSession` `listPerformanceGroupBuyerAccessSessions` `revokePerformanceGroupBuyerAccessSession` `retrievePerformanceGroupHold` `bookPerformanceGroupHold` `retrievePerformanceGroupBooking` `updatePerformanceGroup` |
| `seasons` | 104 organizer operations for catalogue and Plan lifecycle, performances and package prices (with price types), standing areas, whole tables, sales channels and their private links, sales windows, buyer access and booking, checkout tests, holder imports and the holder list, season orders, renewals and hosted renewal links, renewal quotes and checkouts, occurrence amendments (postpone, cancel) and inventory returns, bulk refunds of a cancelled date and the release of lapsed renewal offers with the jobs that run them, sales and seat reports, CSV exports, audit, outbox, and support export, plus polling helpers |

The client itself has `retrieveMe()`, which checks the key and reads what it belongs to, and
`ready()`.

Full reference: [SeatLayer Server API](https://docs.seatlayer.io/server-api/events/)

## Frequently asked questions

### What does the SeatLayer API do for a ticketing platform?

SeatLayer gives your Node.js backend one API for seating charts, live seat holds, booking, box
office sales and season tickets, with official SDKs in Node.js, Python, PHP, Java, Go, Ruby and
.NET. Buyers pick seats on the same SeatLayer map on the web, iOS, Android, Flutter and React
Native, and your server books what they hold with your own order id, so a retried booking never
sells a seat twice. You pay only for sold seats: 100 a month are free, then 10¢ down to 5¢ a seat,
with no subscription, and holds and test mode cost nothing. Its measured results are under Scale
evidence below.

### How much does the SeatLayer API cost?

Building and testing is free: test mode has no time limit, needs no card and uses no credits. Live,
with your own checkout, you pay one credit per confirmed sold seat: the first 100 sold seats each
month are free, then 10¢ down to 5¢ a seat, with no subscription, and purchased credits never
expire. Designing charts, showing the map, holds and releases never use a credit. An event that
sells through SeatLayer's checkout costs $0.50 per ticket instead, and your first 25 tickets are
free.

### How do I book seats from Node.js?

Create a client with your secret key, read the buyer's hold with `inventory.retrieveHold` to get the
real seats and prices, take the payment, then call
`inventory.book(eventKey, { holdId, bookingRef })` with your own order id as `bookingRef`. For phone
orders, the box office and comps, `inventory.bookBestAvailable` picks and books the best available seats in
one call, with no browser involved. Keep that `bookingRef` for the order: it finds the booking again
in `inventory.listBookings` and cancels it with `inventory.unbook`.

### How do I stop two buyers taking the same seat?

In the SeatLayer picker, a buyer's seats are held when they go to checkout; with the headless `SeatingChart`, your page calls `hold()`. The hold keeps those seats for that buyer for a set time, which you can change
per event, and every other buyer sees them taken. Your server reads the hold with
`inventory.retrieveHold`, charges from the prices it returns rather than anything the browser sent,
and books it; `inventory.extendHold` gives a slow checkout more time without letting the seats go.
If a booking call times out, check `inventory.listBookings` for that `bookingRef`, or repeat the exact same
booking with the same hold and `bookingRef`: seats already booked under it are not sold again,
though the repeat can return an empty booked list.

### Can I use my own payment provider?

Yes. Nothing in this SDK takes a payment: your server charges the hold's total through the provider
you already use, then books the seats with your order id as `bookingRef`, and SeatLayer never
touches the money. If you would rather SeatLayer run the checkout for an event
(`events.replaceEventBuyerCheckout`), buyers pay through one of 14 payment gateways, including
Stripe, PayPal and Square, straight into your own account.

### How do I sell season tickets and renewals through an API?

The season API is in this SDK: `seatlayer.seasons` has all 104 season operations. You create a season
from its dates with `createSeason`, the buyer chooses one seat in the browser `SeasonPicker` and the
season hold takes it on every date at once, and your server books it with `bookSeasonHold`; for the
next season, `createSeasonRenewalOffers` offers each holder the same seat. `setAsideSeasonBlock`
sets season seats aside on every date before sales open, and with your own checkout each season seat
uses one SDK credit per date, like any other sold seat.

### Does it work with Express and Next.js?

Yes. In Express, give the webhook route `express.raw({ type: 'application/json' })` so
`verifyWebhook` gets the raw body; in a Next.js route handler, pass `await request.text()`. Call it
from server code on the Node.js runtime, which Next.js route handlers use by default; the package
ships TypeScript types for ESM and CommonJS. The [Next.js example](https://github.com/seatlayer/seatlayer-nextjs-example) has
an `/api/hold` route that reads a hold and books it.

## Continue your Node.js integration

- [Follow the Node.js server SDK guide](https://docs.seatlayer.io/server-sdk/node/)
  for installation, authentication, and the full hold-to-booking flow.
- [Handle errors, retries, and safe booking repeats](https://docs.seatlayer.io/server-sdk/reliability/)
  before connecting a production order flow.
- [Verify SeatLayer webhooks](https://docs.seatlayer.io/server-sdk/webhooks/)
  to react to holds, expiry, and bookings on your server.
- [Browse the SeatLayer server API reference](https://docs.seatlayer.io/server-api/events/)
  for every endpoint behind this SDK.
- [Generate clients from the SeatLayer OpenAPI description](https://docs.seatlayer.io/openapi.json)
  or explore the raw API surface.
- [Point AI coding agents at the SeatLayer docs index](https://docs.seatlayer.io/llms.txt)
  (`llms.txt`) for an agent-readable map of the documentation.
- [Explore every SeatLayer SDK on GitHub](https://github.com/seatlayer)
  across web, mobile, and server.
- [Season ticket API guide](https://seatlayer.io/guides/season-ticket-api/): build a season end to end.
- [Box office](https://seatlayer.io/box-office/): sell at the counter from the same live seats.
- [SDK and API overview](https://seatlayer.io/developers/) and [pricing](https://seatlayer.io/pricing/).

### Other SeatLayer SDKs

| Surface | Package or source |
| --- | --- |
| JavaScript | [`@seatlayer/js`](https://www.npmjs.com/package/@seatlayer/js) |
| React | [`@seatlayer/react`](https://www.npmjs.com/package/@seatlayer/react) |
| Vue | [`@seatlayer/vue`](https://www.npmjs.com/package/@seatlayer/vue) |
| Angular | [`@seatlayer/angular`](https://www.npmjs.com/package/@seatlayer/angular) |
| React Native | [`@seatlayer/react-native`](https://www.npmjs.com/package/@seatlayer/react-native) |
| iOS | [`seatlayer-ios`](https://github.com/seatlayer/seatlayer-ios) |
| Flutter | [`seatlayer`](https://pub.dev/packages/seatlayer) |
| Android | [`seatlayer-android`](https://github.com/seatlayer/seatlayer-android) |
| Node.js (server) | [`@seatlayer/server`](https://www.npmjs.com/package/@seatlayer/server) (this package) |
| Python (server) | [`seatlayer`](https://pypi.org/project/seatlayer/) |
| PHP (server) | [`seatlayer/seatlayer-php`](https://packagist.org/packages/seatlayer/seatlayer-php) |
| Ruby (server) | [`seatlayer`](https://rubygems.org/gems/seatlayer) |
| .NET (server) | [`SeatLayer`](https://www.nuget.org/packages/SeatLayer) |
| Java (server) | [`io.seatlayer:seatlayer-java`](https://central.sonatype.com/artifact/io.seatlayer/seatlayer-java) |
| Go (server) | [`github.com/seatlayer/seatlayer-go`](https://pkg.go.dev/github.com/seatlayer/seatlayer-go) |

## Scale evidence

Benchmarked on public 100,000-, 150,000- and 200,000-seat venue fixtures on 15 September 2026: 200,000 seats chart-ready in 1.95 s, desktop, local production build. For stadium-size on-sales, SeatLayer Enterprise adds a virtual waiting room inside your own page. In a full-scale benchmark on 15 December 2026, 100,000 buyers arrived for one 36,000-seat event within 11 minutes, with zero server errors. Method, fixtures and run files: https://github.com/seatlayer/seatlayer-performance. Live 200,000-seat stadium demo: https://app.seatlayer.io/demo/play/century-stadium-200k.

## Development

```bash
pnpm install
pnpm validate   # typecheck, tests, build, publint + attw
```

## License

MIT
