import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  SeatLayer,
  type ChartLinkedEvent,
  type EventDiscountCodeBatch,
  type EventSalesWindow,
  type SeasonAmendmentResult,
} from '../src/index.js';
import { expectOperations, stubFetch } from './operations.js';

describe('Options added to existing calls in 0.11.0', () => {
  it('sends each one as its contract describes', async () => {
    await expectOperations([
      {
        name: 'createEvent',
        run: (sdk) => sdk.events.create({
          chartId: 'c_1',
          salesCloseAt: '2027-03-01T18:00:00+01:00',
          autoEndAt: 1798848000000,
          whoCanBook: 'guests',
          bookingMode: 'free',
          buyerCheckout: 'seatlayer',
        }, { idempotencyKey: 'event-1' }),
        method: 'POST', path: '/v1/events',
        body: {
          chartId: 'c_1',
          salesCloseAt: '2027-03-01T18:00:00+01:00',
          autoEndAt: 1798848000000,
          whoCanBook: 'guests',
          bookingMode: 'free',
          buyerCheckout: 'seatlayer',
        },
        idempotencyKey: 'event-1',
      },
      {
        name: 'replaceEventBookingFee',
        run: (sdk) => sdk.events.replaceEventBookingFee('ev_1', {
          bookingFeeMinor: 100,
          bookingFeeRule: { percentBp: 500, lowestMinor: 150, types: [{ categoryKey: 'stalls', tierId: 'child', fixedMinor: 0, percentBp: 0 }] },
        }),
        method: 'PUT', path: '/v1/events/ev_1/booking-fee',
        body: {
          bookingFeeMinor: 100,
          bookingFeeRule: { percentBp: 500, lowestMinor: 150, types: [{ categoryKey: 'stalls', tierId: 'child', fixedMinor: 0, percentBp: 0 }] },
        },
      },
      {
        name: 'createEventDiscountCode',
        run: (sdk) => sdk.events.createEventDiscountCode('ev_1', {
          code: 'EARLY',
          kind: 'percent',
          percent: 10,
          ticketTypes: [{ categoryKey: 'stalls', tierId: 'adult' }],
          minTickets: 4,
          oncePerCustomer: true,
        }),
        method: 'POST', path: '/v1/events/ev_1/discount-codes',
        body: {
          code: 'EARLY',
          kind: 'percent',
          percent: 10,
          ticketTypes: [{ categoryKey: 'stalls', tierId: 'adult' }],
          minTickets: 4,
          oncePerCustomer: true,
        },
      },
      {
        name: 'updateEventDiscountCode',
        run: (sdk) => sdk.events.updateEventDiscountCode('ev_1', 'code_1', {
          ticketTypes: null,
          minTickets: null,
          oncePerCustomer: false,
        }),
        method: 'PATCH', path: '/v1/events/ev_1/discount-codes/code_1',
        body: {
          ticketTypes: null,
          minTickets: null,
          oncePerCustomer: false,
        },
      },
      {
        name: 'holdBestAvailable',
        run: (sdk) => sdk.inventory.holdBestAvailable('ev_1', { qty: 2, nearLabels: ['A-1'], preferAisle: true, accessibility: ['wheelchair'] }),
        method: 'POST', path: '/v1/events/ev_1/best-available',
        body: { qty: 2, nearLabels: ['A-1'], preferAisle: true, accessibility: ['wheelchair'] }, holdKey: true,
      },
      {
        name: 'bookBestAvailable',
        run: (sdk) => sdk.inventory.bookBestAvailable('ev_1', {
          qty: 2,
          bookingRef: 'order-1',
          nearLabels: ['A-1'],
          preferAisle: true,
          accessibility: ['wheelchair'],
        }),
        method: 'POST', path: '/v1/events/ev_1/best-available-book',
        body: {
          qty: 2,
          bookingRef: 'order-1',
          nearLabels: ['A-1'],
          preferAisle: true,
          accessibility: ['wheelchair'],
        },
      },
      {
        name: 'bookObjects',
        run: (sdk) => sdk.inventory.book('ev_1', {
          labels: ['A-1', 'A-2'],
          bookingRef: 'order-1',
          blockRef: 'offer-1',
        }),
        method: 'POST', path: '/v1/events/ev_1/book',
        body: {
          labels: ['A-1', 'A-2'],
          bookingRef: 'order-1',
          blockRef: 'offer-1',
        },
      },
      {
        name: 'blockObjects',
        run: (sdk) => sdk.inventory.block('ev_1', { labels: ['A-1'], reason: 'House seats' }),
        method: 'POST', path: '/v1/events/ev_1/block',
        body: { labels: ['A-1'], reason: 'House seats' },
      },
      {
        name: 'listInventoryBookings',
        run: (sdk) => sdk.inventory.listBookings('ev_1', { channel: 'public', from: 1798848000000, to: 1798848000001 }),
        method: 'GET', path: '/v1/events/ev_1/bookings?channel=public&from=1798848000000&to=1798848000001',
      },
      {
        name: 'updateChannel',
        run: (sdk) => sdk.channels.updateChannel('ev_1', 'ch_1', {
          priceOverrides: [{ categoryKey: 'stalls', tierId: null, price: 25 }],
          expectedPricingVersion: 3,
          salesEndAt: null,
        }),
        method: 'PATCH', path: '/v1/events/ev_1/channels/ch_1',
        body: {
          priceOverrides: [{ categoryKey: 'stalls', tierId: null, price: 25 }],
          expectedPricingVersion: 3,
          salesEndAt: null,
        },
      },
      {
        name: 'createDesignerSession',
        run: (sdk) => sdk.sessions.createDesignerSession({
          workspaceId: 'ws_1',
          chartId: 'c_1',
          allowedOrigin: 'https://app.example',
          locale: 'de',
        }),
        method: 'POST', path: '/v1/designer/sessions',
        body: {
          workspaceId: 'ws_1',
          chartId: 'c_1',
          allowedOrigin: 'https://app.example',
          locale: 'de',
        },
      },
      {
        name: 'verifyWebhook',
        run: (sdk) => sdk.webhooks.sendTest('wh/1'),
        method: 'POST', path: '/v1/webhooks/wh%2F1/verify',
      },
      {
        name: 'createPerformanceGroup',
        run: (sdk) => sdk.performanceGroups.createPerformanceGroup({
          name: 'Run',
          eventKeys: ['ev_1', 'ev_2'],
          inclusionMode: 'flexible_dates',
          selectionMode: 'per_performance',
          audience: 'public',
          checkoutMode: 'seatlayer',
        }, { idempotencyKey: 'run-1' }),
        method: 'POST', path: '/v1/performance-groups',
        body: {
          name: 'Run',
          eventKeys: ['ev_1', 'ev_2'],
          inclusionMode: 'flexible_dates',
          selectionMode: 'per_performance',
          audience: 'public',
          checkoutMode: 'seatlayer',
        },
        idempotencyKey: 'run-1',
      },
      {
        name: 'validateSeason',
        run: (sdk) => sdk.seasons.validateSeason({ eventKeys: ['ev_1', 'ev_2'], workspaceId: 'ws_1' }),
        method: 'POST', path: '/v1/seasons/validate',
        body: { eventKeys: ['ev_1', 'ev_2'], workspaceId: 'ws_1' },
      },
      {
        name: 'createSeason',
        run: (sdk) => sdk.seasons.createSeason({
          name: '2027',
          eventKeys: ['ev_1', 'ev_2'],
          workspaceId: 'ws_1',
        }, { idempotencyKey: 'season-1' }),
        method: 'POST', path: '/v1/seasons',
        body: {
          name: '2027',
          eventKeys: ['ev_1', 'ev_2'],
          workspaceId: 'ws_1',
        },
        idempotencyKey: 'season-1',
      },
      {
        name: 'updateSeason',
        run: (sdk) => sdk.seasons.updateSeason('se_1', {
          expectedRevision: 2,
          singleTicketsAt: '2027-03-01T18:00:00+01:00',
        }, { idempotencyKey: 'season-2' }),
        method: 'PATCH', path: '/v1/seasons/se_1',
        body: {
          expectedRevision: 2,
          singleTicketsAt: '2027-03-01T18:00:00+01:00',
        },
        idempotencyKey: 'season-2',
      },
      {
        name: 'createSeasonBuyerAccessSession',
        run: (sdk) => sdk.seasons.createSeasonBuyerAccessSession('se_1', {
          allowedOrigin: 'https://app.example',
          includePublic: true,
          planActivationId: 'pa_1',
          purpose: 'rehearsal',
          buyerEmail: 'sarah@example.com',
          buyerName: null,
          channelIds: ['chn_1'],
        }),
        method: 'POST', path: '/v1/seasons/se_1/buyer-access-sessions',
        body: {
          allowedOrigin: 'https://app.example',
          includePublic: true,
          planActivationId: 'pa_1',
          purpose: 'rehearsal',
          buyerEmail: 'sarah@example.com',
          buyerName: null,
          channelIds: ['chn_1'],
        },
      },
      {
        name: 'createSeasonAmendment',
        run: (sdk) => sdk.seasons.createSeasonAmendment('se_1', {
          eventKey: 'ev_1',
          kind: 'reschedule',
          startsAt: 1798848000000,
          planActivationId: 'pa_1',
          notifyCustomers: true,
        }, { idempotencyKey: 'amend-1' }),
        method: 'POST', path: '/v1/seasons/se_1/amendments',
        body: {
          eventKey: 'ev_1',
          kind: 'reschedule',
          startsAt: 1798848000000,
          planActivationId: 'pa_1',
          notifyCustomers: true,
        },
        idempotencyKey: 'amend-1',
      },
      {
        name: 'createSeasonHolderImportFromSeason',
        run: (sdk) => sdk.seasons.createSeasonHolderImportFromSeason('se_1', {
          sourceSeasonId: 'se_0',
          successorPlanActivationId: 'pa_1',
          packageMap: { pa_0: 'pa_1' },
        }, { idempotencyKey: 'import-1' }),
        method: 'POST', path: '/v1/seasons/se_1/imports/from-season',
        body: {
          sourceSeasonId: 'se_0',
          successorPlanActivationId: 'pa_1',
          packageMap: { pa_0: 'pa_1' },
        },
        idempotencyKey: 'import-1',
      },
      {
        name: 'createSeasonPerformances',
        run: (sdk) => sdk.seasons.createSeasonPerformances('se_1', {
          titlePattern: 'Match {n}',
          timezone: 'Europe/London',
          repeat: 'dates',
          dates: [1798848000000],
          attachToPlanKeys: ['plan_1'],
          notifyCustomers: true,
        }, { idempotencyKey: 'dates-1' }),
        method: 'POST', path: '/v1/seasons/se_1/performances',
        body: {
          titlePattern: 'Match {n}',
          timezone: 'Europe/London',
          repeat: 'dates',
          dates: [1798848000000],
          attachToPlanKeys: ['plan_1'],
          notifyCustomers: true,
        },
        idempotencyKey: 'dates-1',
      },
      {
        name: 'attachSeasonPlanPerformance',
        run: (sdk) => sdk.seasons.attachSeasonPlanPerformance('se_1', 'plan_1', { eventKey: 'ev_1', notifyCustomers: true }, { idempotencyKey: 'attach-1' }),
        method: 'POST', path: '/v1/seasons/se_1/plans/plan_1/performances',
        body: { eventKey: 'ev_1', notifyCustomers: true },
        idempotencyKey: 'attach-1',
      },
      {
        name: 'deleteSeasonPlanPerformance',
        run: (sdk) => sdk.seasons.deleteSeasonPlanPerformance('se_1', 'plan_1', 'ev_1', { notifyCustomers: true, idempotencyKey: 'detach-1' }),
        method: 'DELETE', path: '/v1/seasons/se_1/plans/plan_1/performances/ev_1?notifyCustomers=true',
        idempotencyKey: 'detach-1',
      },
      {
        name: 'listSeasonOccurrences',
        run: (sdk) => sdk.seasons.listSeasonOccurrences('se_1', { planActivationId: 'pa_1' }),
        method: 'GET', path: '/v1/seasons/se_1/occurrences?planActivationId=pa_1',
      },
      {
        name: 'listSeasonOutbox',
        run: (sdk) => sdk.seasons.listSeasonOutbox('se_1', { state: 'undelivered', cursor: 'c1' }),
        method: 'GET', path: '/v1/seasons/se_1/outbox?state=undelivered&cursor=c1',
      },
      {
        name: 'listOrders',
        run: (sdk) => sdk.orders.listOrders({ email: 'sarah@example.com', number: '78541876' }),
        method: 'GET', path: '/v1/orders?email=sarah%40example.com&number=78541876',
      },
      {
        name: 'updateEventSeries',
        run: (sdk) => sdk.eventSeries.updateEventSeries('ev_1', { salesOpenAt: '2027-03-01T18:00:00+01:00', website: 'on' }, { idempotencyKey: 'series-1' }),
        method: 'PATCH', path: '/v1/event-series/ev_1',
        body: { salesOpenAt: '2027-03-01T18:00:00+01:00', website: 'on' },
        idempotencyKey: 'series-1',
      },
      {
        name: 'getReadiness',
        run: (sdk) => sdk.ready({ deep: true }),
        method: 'GET', path: '/health/ready?deep=1',
      },
      {
        name: 'updateEvent',
        run: (sdk) => sdk.events.update('ev_1', { startsAt: 1798848000000, expectedEventRevision: 4, notifyBuyers: true }),
        method: 'PATCH', path: '/v1/events/ev_1',
        body: { startsAt: 1798848000000, expectedEventRevision: 4, notifyBuyers: true },
      },
      {
        name: 'updateChart, metadata only',
        run: (sdk) => sdk.charts.update('c_1', { name: 'Main hall', issues: 0, externalRef: null }),
        method: 'PUT', path: '/v1/charts/c_1',
        body: { name: 'Main hall', issues: 0, externalRef: null },
      },
    ]);
  });

  it('leaves out what is not given', async () => {
    const stub = stubFetch(Array.from({ length: 4 }, () => ({ status: 200, body: {} })));
    const sdk = new SeatLayer({ secretKey: 'sk_test_abc', fetch: stub.fetch });
    await sdk.ready();
    await sdk.inventory.block('ev_1', { labels: ['A-1'] });
    await sdk.channels.updateChannel('ev_1', 'ch_1', { priceOverrides: [], expectedPricingVersion: 0 });
    await sdk.seasons.deleteSeasonPlanPerformance('se_1', 'plan_1', 'ev_1');

    expect(new URL(stub.calls[0]!.url).search).toBe('');
    expect(stub.calls[1]!.init.body).toBe('{"labels":["A-1"]}');
    expect(stub.calls[2]!.init.body).toBe('{"priceOverrides":[],"expectedPricingVersion":0}');
    expect(new URL(stub.calls[3]!.url).search).toBe('');
  });
});

describe('Answer fields the types name since 0.11.0', () => {
  it('reads each one without a cast', () => {
    const sdk = new SeatLayer({ secretKey: 'sk_test_abc', fetch: stubFetch([]).fetch });
    type Answer<T extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<T>>;

    expectTypeOf<Answer<typeof sdk.charts.publish>['linkedEvents']>()
      .toEqualTypeOf<ChartLinkedEvent[] | undefined>();
    expectTypeOf<Answer<typeof sdk.events.close>['sales']>()
      .toEqualTypeOf<EventSalesWindow | undefined>();
    expectTypeOf<EventDiscountCodeBatch['prefix']>().toEqualTypeOf<string | null>();
    expectTypeOf<EventDiscountCodeBatch['maxUses']>().toEqualTypeOf<number | null>();
    expectTypeOf<Answer<typeof sdk.performanceGroups.retrievePerformanceGroup>['performanceGroup']['inclusionMode']>()
      .toEqualTypeOf<'fixed' | 'flexible_dates'>();
    expectTypeOf<Answer<typeof sdk.seasons.listSeasons>['seasons'][number]['planCount']>()
      .toEqualTypeOf<number>();
    expectTypeOf<Answer<typeof sdk.seasons.listSeasonOccurrences>['planActivationId']>()
      .toEqualTypeOf<string>();
    expectTypeOf<Answer<typeof sdk.seasons.validateSeasonBuyerRehearsal>['rehearsal']['planActivationIds']>()
      .toEqualTypeOf<string[]>();
    expectTypeOf<Answer<typeof sdk.seasons.createSeasonBuyerAccessSession>['purpose']>()
      .toEqualTypeOf<'sale' | 'rehearsal'>();
    expectTypeOf<SeasonAmendmentResult['customersNotified']>().toEqualTypeOf<boolean | undefined>();
  });

  it('takes a webhook event name this version does not know', async () => {
    await expectOperations([{
      name: 'createWebhook',
      run: (sdk) => sdk.webhooks.create({
        url: 'https://example.com/hook', events: ['seat.booked', 'something.new'],
      }),
      method: 'POST', path: '/v1/webhooks',
      body: { url: 'https://example.com/hook', events: ['seat.booked', 'something.new'] },
    }]);
  });
});
