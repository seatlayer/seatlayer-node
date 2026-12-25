import { describe, expect, it } from 'vitest';
import { SeatLayer } from '../src/index.js';
import { expectOperations, stubFetch } from './operations.js';

describe('Key, chart, webhook, customer and performance group operations', () => {
  it('maps the key check, panorama manifests, webhook secrets and replays, customer sign-in and group updates', async () => {
    await expectOperations([
      {
        name: 'retrieveMe',
        run: (sdk) => sdk.retrieveMe(),
        method: 'GET', path: '/v1/me',
      },
      {
        name: 'createPanoramaManifestJob',
        run: (sdk) => sdk.charts.createPanoramaManifestJob(
          'c/1',
          { text: 'scope,key\n', format: 'csv', expectedUpdatedAt: 1798848000000 },
        ),
        method: 'POST', path: '/v1/charts/c%2F1/panorama-manifests',
        body: { text: 'scope,key\n', format: 'csv', expectedUpdatedAt: 1798848000000 },
      },
      {
        name: 'retrievePanoramaManifestJob',
        run: (sdk) => sdk.charts.retrievePanoramaManifestJob('c/1', 'job/1'),
        method: 'GET', path: '/v1/charts/c%2F1/panorama-manifests/job%2F1',
      },
      {
        name: 'rotateWebhookSecret',
        run: (sdk) => sdk.webhooks.rotateSecret('wh/1'),
        method: 'POST', path: '/v1/webhooks/wh%2F1/rotate-secret',
        body: {},
      },
      {
        name: 'replayWebhookDelivery',
        run: (sdk) => sdk.webhooks.replayDelivery('wh/1', 'del/1'),
        method: 'POST', path: '/v1/webhooks/wh%2F1/deliveries/del%2F1/retry',
      },
      {
        name: 'createCustomerHandoff',
        run: (sdk) => sdk.customers.createCustomerHandoff(
          { email: 'priya@example.com', name: 'New name', memberId: '8821', returnPath: '/spring-gala', host: 'tickets.example.com' },
        ),
        method: 'POST', path: '/v1/customer-handoffs',
        body: { email: 'priya@example.com', name: 'New name', memberId: '8821', returnPath: '/spring-gala', host: 'tickets.example.com' },
      },
      {
        name: 'revokeCustomerHandoffs',
        run: (sdk) => sdk.customers.revokeCustomerHandoffs({ memberId: '8821', email: 'priya@example.com' }),
        method: 'POST', path: '/v1/customer-handoffs/revoke',
        body: { memberId: '8821', email: 'priya@example.com' },
      },
      {
        name: 'updatePerformanceGroup',
        run: (sdk) => sdk.performanceGroups.updatePerformanceGroup(
          'pg/1',
          { expectedRevision: 7, name: 'New name', externalRef: null, selectionMode: 'same_seat', audience: 'public', salesState: 'open', checkoutMode: 'integrator' },
        ),
        method: 'PATCH', path: '/v1/performance-groups/pg%2F1',
        body: { expectedRevision: 7, name: 'New name', externalRef: null, selectionMode: 'same_seat', audience: 'public', salesState: 'open', checkoutMode: 'integrator' },
      },
    ]);
  });
});

describe('Event lifecycle, prices and group bookings', () => {
  it('maps copy, end, unarchive, prices, group discounts, group bookings and check-ins', async () => {
    await expectOperations([
      {
        name: 'copyEvent',
        run: (sdk) => sdk.events.copy(
          'ev a/1',
          { name: 'New name', slug: 'gala-2', startsAt: null, copyBlocks: false, copyChannels: true },
          { idempotencyKey: 'copy-event-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/duplicate',
        body: { name: 'New name', slug: 'gala-2', startsAt: null, copyBlocks: false, copyChannels: true },
        idempotencyKey: 'copy-event-1',
      },
      {
        name: 'endEvent',
        run: (sdk) => sdk.events.end('ev a/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/end',
      },
      {
        name: 'unarchiveEvent',
        run: (sdk) => sdk.events.unarchive('ev a/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/unarchive',
      },
      {
        name: 'retrieveEventPricing',
        run: (sdk) => sdk.events.retrieveEventPricing('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/pricing',
      },
      {
        name: 'updateEventPricing',
        run: (sdk) => sdk.events.updateEventPricing(
          'ev a/1',
          { expectedRevision: 7, categories: [{ key: 'std', price: 30 }, { key: 'vip', price: null }, { key: 'circle', tiers: [{ id: 'adult', price: 40 }, { id: 'child', price: 20.5 }] }] },
        ),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/pricing',
        body: { expectedRevision: 7, categories: [{ key: 'std', price: 30 }, { key: 'vip', price: null }, { key: 'circle', tiers: [{ id: 'adult', price: 40 }, { id: 'child', price: 20.5 }] }] },
      },
      {
        name: 'listSeatPrices',
        run: (sdk) => sdk.events.listSeatPrices('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/seat-prices',
      },
      {
        name: 'updateSeatPrices',
        run: (sdk) => sdk.events.updateSeatPrices(
          'ev a/1',
          { expectedRevision: 7, set: [{ labels: ['A-1', 'A-2'], price: 0 }, { labels: ['B-1'], tiers: { adult: 150 } }], clear: ['C-1'] },
        ),
        method: 'PATCH', path: '/v1/events/ev%20a%2F1/seat-prices',
        body: { expectedRevision: 7, set: [{ labels: ['A-1', 'A-2'], price: 0 }, { labels: ['B-1'], tiers: { adult: 150 } }], clear: ['C-1'] },
      },
      {
        name: 'deleteSeatPrices',
        run: (sdk) => sdk.events.deleteSeatPrices('ev a/1', { expectedRevision: 7 }),
        method: 'DELETE', path: '/v1/events/ev%20a%2F1/seat-prices',
        body: { expectedRevision: 7 },
      },
      {
        name: 'listEventGroupDiscounts',
        run: (sdk) => sdk.events.listEventGroupDiscounts('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/group-discounts',
      },
      {
        name: 'replaceEventGroupDiscounts',
        run: (sdk) => sdk.events.replaceEventGroupDiscounts(
          'ev a/1',
          { groupDiscounts: [{ minTickets: 4, kind: 'percent', percent: 10 }, { id: 'gd_1', minTickets: 10, kind: 'amount', amountMinor: 1000, ticketTypes: [{ categoryKey: 'stalls', tierId: null }, { categoryKey: 'circle', tierId: 'adult' }], startsAt: 1798848000000, endsAt: null }] },
        ),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/group-discounts',
        body: { groupDiscounts: [{ minTickets: 4, kind: 'percent', percent: 10 }, { id: 'gd_1', minTickets: 10, kind: 'amount', amountMinor: 1000, ticketTypes: [{ categoryKey: 'stalls', tierId: null }, { categoryKey: 'circle', tierId: 'adult' }], startsAt: 1798848000000, endsAt: null }] },
      },
      {
        name: 'retrieveEventGroupBookings',
        run: (sdk) => sdk.events.retrieveEventGroupBookings('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/group-bookings',
      },
      {
        name: 'updateEventGroupBookings',
        run: (sdk) => sdk.events.updateEventGroupBookings(
          'ev a/1',
          { enabled: true, minSeats: 10, maxSeats: 30, firstPaymentPercent: null, payByDays: 14, maxUnpaidSeats: 0 },
        ),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/group-bookings',
        body: { enabled: true, minSeats: 10, maxSeats: 30, firstPaymentPercent: null, payByDays: 14, maxUnpaidSeats: 0 },
      },
      {
        name: 'listEventGroups',
        run: (sdk) => sdk.events.listEventGroups('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/group-bookings/groups',
      },
      {
        name: 'sendGroupLeaderLink',
        run: (sdk) => sdk.events.sendGroupLeaderLink('ev a/1', 'grp/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/group-bookings/groups/grp%2F1/new-link',
      },
      {
        name: 'listEventCheckIns',
        run: (sdk) => sdk.events.listEventCheckIns('ev a/1', { cursor: 'c/1', limit: 10 }),
        method: 'GET', path: '/v1/events/ev%20a%2F1/check-ins?cursor=c%2F1&limit=10',
      },
    ]);
  });

  it('copies an event with no body when nothing is overridden', async () => {
    await expectOperations([
      { name: 'copy', run: (sdk) => sdk.events.copy('ev_1'), method: 'POST', path: '/v1/events/ev_1/duplicate', idempotencyKey: 'generated' },
    ]);
  });

  it('sends each single-attempt price write once', async () => {
    for (const run of [
      (sdk: SeatLayer) => sdk.events.updateEventPricing('ev_1', { expectedRevision: 1, categories: [] }),
      (sdk: SeatLayer) => sdk.events.updateSeatPrices('ev_1', { expectedRevision: 1, clear: ['A-1'] }),
      (sdk: SeatLayer) => sdk.events.deleteSeatPrices('ev_1', { expectedRevision: 1 }),
    ]) {
      const stub = stubFetch([{ status: 503, body: { error: 'unavailable' } }, { status: 200, body: {} }]);
      await expect(run(new SeatLayer({ secretKey: 'sk_test_abc', fetch: stub.fetch }))).rejects.toMatchObject({ status: 503 });
      expect(stub.calls).toHaveLength(1);
    }
  });
});

describe('Resale, best-available blocks and booking changes', () => {
  it('maps the inventory operations', async () => {
    await expectOperations([
      {
        name: 'blockBestAvailable',
        run: (sdk) => sdk.inventory.blockBestAvailable(
          'ev a/1',
          { qty: 3, releaseAt: 1798848000000, blockRef: 'offer-1', categoryKey: 'stalls', zoneId: 'zone-1', nearLabels: ['A-1'], preferAisle: true, accessibility: ['step-free'], channelIds: ['ch_1'], ignoreChannelRestrictions: true, reason: 'Reseat' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/best-available-block',
        body: { qty: 3, releaseAt: 1798848000000, blockRef: 'offer-1', categoryKey: 'stalls', zoneId: 'zone-1', nearLabels: ['A-1'], preferAisle: true, accessibility: ['step-free'], channelIds: ['ch_1'], ignoreChannelRestrictions: true, reason: 'Reseat' },
      },
      {
        name: 'putUpForResale',
        run: (sdk) => sdk.inventory.putUpForResale('ev a/1', { objects: ['A-1', 'A-2'], listingId: 'listing-1' }),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/actions/put-up-for-resale',
        body: { objects: ['A-1', 'A-2'], listingId: 'listing-1' },
      },
      {
        name: 'removeFromResale',
        run: (sdk) => sdk.inventory.removeFromResale('ev a/1', { objects: ['A-1', 'A-2'] }),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/actions/remove-from-resale',
        body: { objects: ['A-1', 'A-2'] },
      },
      {
        name: 'listResaleListings',
        run: (sdk) => sdk.inventory.listResaleListings('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/resale-listings',
      },
      {
        name: 'retrieveResaleSummary',
        run: (sdk) => sdk.inventory.retrieveResaleSummary('ev a/1', { since: 1798848000000 }),
        method: 'GET', path: '/v1/events/ev%20a%2F1/resale-summary?since=1798848000000',
      },
      {
        name: 'listInventoryBookingChanges',
        run: (sdk) => sdk.inventory.listBookingChanges('ev a/1', { after: 41, limit: 10 }),
        method: 'GET', path: '/v1/events/ev%20a%2F1/booking-changes?after=41&limit=10',
      },
    ]);
  });
});

describe('Guests resource', () => {
  it('maps all 30 guest list operations', async () => {
    await expectOperations([
      {
        name: 'addEventGuests',
        run: (sdk) => sdk.guests.addEventGuests(
          'ev a/1',
          { guests: [{ name: 'Sarah Mitchell', email: 'sarah@example.com', phone: '+44 20 7946 0000', group: 'Diamond', seatsAllowed: 2, language: 'ko', reference: 'CRM-1', party: 'table 4', partyChooser: true, seats: ['H-14-25'], extra: { Country: 'Korea' }, partner: 'porg_1', dates: ['2027-02-01'] }, { name: 'Alex Kim', email: 'alex@example.com', phone: null, dates: null }], send: 'none' },
          { idempotencyKey: 'add-event-guests-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests',
        body: { guests: [{ name: 'Sarah Mitchell', email: 'sarah@example.com', phone: '+44 20 7946 0000', group: 'Diamond', seatsAllowed: 2, language: 'ko', reference: 'CRM-1', party: 'table 4', partyChooser: true, seats: ['H-14-25'], extra: { Country: 'Korea' }, partner: 'porg_1', dates: ['2027-02-01'] }, { name: 'Alex Kim', email: 'alex@example.com', phone: null, dates: null }], send: 'none' },
        idempotencyKey: 'add-event-guests-1',
      },
      {
        name: 'listEventGuests',
        run: (sdk) => sdk.guests.listEventGuests(
          'ev a/1',
          { status: 'not_chosen', group: 'Diamond', source: 'api', party: 'pty_1', q: 'sar ah', changed: true, givenByTeam: true, inParty: true, backInSource: 'pending', partner: 'none', datesChosen: 'some', date: '2027-02-01', limit: 10, cursor: 'c/1' },
        ),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guests?status=not_chosen&group=Diamond&source=api&party=pty_1&q=sar+ah&changed=1&givenByTeam=1&inParty=1&backInSource=pending&partner=none&datesChosen=some&date=2027-02-01&limit=10&cursor=c%2F1',
      },
      {
        name: 'retrieveEventGuest',
        run: (sdk) => sdk.guests.retrieveEventGuest('ev a/1', 'gst/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guests/gst%2F1',
      },
      {
        name: 'updateEventGuest',
        run: (sdk) => sdk.guests.updateEventGuest(
          'ev a/1',
          'gst/1',
          { name: 'New name', email: 'priya@example.com', phone: null, group: 'Diamond', seatsAllowed: 2, language: null, extra: { Country: null, Diet: 'vegan' }, partner: null, dates: ['ev_1'] },
        ),
        method: 'PATCH', path: '/v1/events/ev%20a%2F1/guests/gst%2F1',
        body: { name: 'New name', email: 'priya@example.com', phone: null, group: 'Diamond', seatsAllowed: 2, language: null, extra: { Country: null, Diet: 'vegan' }, partner: null, dates: ['ev_1'] },
      },
      {
        name: 'deleteEventGuest',
        run: (sdk) => sdk.guests.deleteEventGuest('ev a/1', 'gst/1'),
        method: 'DELETE', path: '/v1/events/ev%20a%2F1/guests/gst%2F1',
        response: { status: 204 }, returns: undefined,
      },
      {
        name: 'rotateEventGuestLink',
        run: (sdk) => sdk.guests.rotateEventGuestLink('ev a/1', 'gst/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/gst%2F1/link',
      },
      {
        name: 'importEventGuests',
        run: (sdk) => sdk.guests.importEventGuests(
          'ev a/1',
          { rows: [{ name: 'Sarah Mitchell', email: 'sarah@example.com', phone: '+44 20 7946 0000', group: 'Diamond', seatsAllowed: 2, language: 'ko', reference: 'CRM-1', party: 'table 4', partyChooser: true, seats: ['H-14-25'], extra: { Country: 'Korea' }, partner: 'porg_1', dates: ['2027-02-01'] }, { name: 'Alex Kim', email: 'alex@example.com', phone: null, dates: null }], removeMissing: true, send: 'none', dryRun: true, fileName: 'guests.xlsx' },
          { idempotencyKey: 'import-event-guests-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/import',
        body: { rows: [{ name: 'Sarah Mitchell', email: 'sarah@example.com', phone: '+44 20 7946 0000', group: 'Diamond', seatsAllowed: 2, language: 'ko', reference: 'CRM-1', party: 'table 4', partyChooser: true, seats: ['H-14-25'], extra: { Country: 'Korea' }, partner: 'porg_1', dates: ['2027-02-01'] }, { name: 'Alex Kim', email: 'alex@example.com', phone: null, dates: null }], removeMissing: true, send: 'none', dryRun: true, fileName: 'guests.xlsx' },
        idempotencyKey: 'import-event-guests-1',
      },
      {
        name: 'retrieveEventGuestSummary',
        run: (sdk) => sdk.guests.retrieveEventGuestSummary('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guests/summary',
      },
      {
        name: 'exportEventGuestsCsv',
        run: (sdk) => sdk.guests.exportEventGuestsCsv('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guests.csv',
        response: { status: 200, rawBody: 'name,email\nSarah,sarah@example.com\n' },
        returns: 'name,email\nSarah,sarah@example.com\n',
      },
      {
        name: 'retrieveEventGuestGroups',
        run: (sdk) => sdk.guests.retrieveEventGuestGroups('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guest-groups',
      },
      {
        name: 'replaceEventGuestGroups',
        run: (sdk) => sdk.guests.replaceEventGuestGroups(
          'ev a/1',
          { groups: [{ group: 'Diamond', seatTypes: ['vip'], seatsEach: 2, opensAt: 1798848000000 }, { group: null, seatTypes: null, seatsEach: 1 }] },
        ),
        method: 'PUT', path: '/v1/events/ev%20a%2F1/guest-groups',
        body: { groups: [{ group: 'Diamond', seatTypes: ['vip'], seatsEach: 2, opensAt: 1798848000000 }, { group: null, seatTypes: null, seatsEach: 1 }] },
      },
      {
        name: 'createEventGuestParty',
        run: (sdk) => sdk.guests.createEventGuestParty(
          'ev a/1',
          { guestIds: ['gst_1', 'gst_2'], chooserId: 'gst_1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/parties',
        body: { guestIds: ['gst_1', 'gst_2'], chooserId: 'gst_1' },
      },
      {
        name: 'updateEventGuestParty',
        run: (sdk) => sdk.guests.updateEventGuestParty('ev a/1', 'pty/1', { chooserId: 'gst_1' }),
        method: 'PATCH', path: '/v1/events/ev%20a%2F1/parties/pty%2F1',
        body: { chooserId: 'gst_1' },
      },
      {
        name: 'deleteEventGuestParty',
        run: (sdk) => sdk.guests.deleteEventGuestParty('ev a/1', 'pty/1'),
        method: 'DELETE', path: '/v1/events/ev%20a%2F1/parties/pty%2F1',
        response: { status: 204 }, returns: undefined,
      },
      {
        name: 'deleteEventGuestPartyMember',
        run: (sdk) => sdk.guests.deleteEventGuestPartyMember('ev a/1', 'pty/1', 'gst/1'),
        method: 'DELETE', path: '/v1/events/ev%20a%2F1/parties/pty%2F1/members/gst%2F1',
        response: { status: 204 }, returns: undefined,
      },
      {
        name: 'sendEventGuestLinks',
        run: (sdk) => sdk.guests.sendEventGuestLinks(
          'ev a/1',
          { filter: { status: 'not_chosen', group: 'Diamond', changed: true } },
          { idempotencyKey: 'send-event-guest-links-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/send',
        body: { filter: { status: 'not_chosen', group: 'Diamond', changed: 1 } },
        idempotencyKey: 'send-event-guest-links-1',
      },
      {
        name: 'remindEventGuests',
        run: (sdk) => sdk.guests.remindEventGuests(
          'ev a/1',
          { filter: { status: 'not_chosen', group: 'Diamond', changed: true } },
          { idempotencyKey: 'remind-event-guests-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/reminders',
        body: { filter: { status: 'not_chosen', group: 'Diamond', changed: 1 } },
        idempotencyKey: 'remind-event-guests-1',
      },
      {
        name: 'releaseEventGuestSeats',
        run: (sdk) => sdk.guests.releaseEventGuestSeats('ev a/1', 'gst/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/gst%2F1/release',
      },
      {
        name: 'replaceEventGuestSeats',
        run: (sdk) => sdk.guests.replaceEventGuestSeats('ev a/1', 'gst/1', { seats: ['H-14-25', 'H-14-26'] }),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/gst%2F1/move',
        body: { seats: ['H-14-25', 'H-14-26'] },
      },
      {
        name: 'giveEventGuestSeats',
        run: (sdk) => sdk.guests.giveEventGuestSeats('ev a/1', 'gst/1', { seats: ['H-14-25', 'H-14-26'] }),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/gst%2F1/seats',
        body: { seats: ['H-14-25', 'H-14-26'] },
      },
      {
        name: 'giveEventGuestsBestSeats',
        run: (sdk) => sdk.guests.giveEventGuestsBestSeats(
          'ev a/1',
          { filter: { status: 'not_chosen', group: 'Diamond', changed: true }, cursor: 'c/1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/seat',
        body: { filter: { status: 'not_chosen', group: 'Diamond', changed: 1 }, cursor: 'c/1' },
      },
      {
        name: 'giveEventGuestsToPartner',
        run: (sdk) => sdk.guests.giveEventGuestsToPartner(
          'ev a/1',
          { guestIds: ['gst_1', 'gst_2'], partner: null, dryRun: true },
          { idempotencyKey: 'give-event-guests-to-partner-1' },
        ),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guests/partner',
        body: { guestIds: ['gst_1', 'gst_2'], partner: null, dryRun: true },
        idempotencyKey: 'give-event-guests-to-partner-1',
      },
      {
        name: 'listEventGuestHistory',
        run: (sdk) => sdk.guests.listEventGuestHistory('ev a/1', 'gst/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guests/gst%2F1/history',
      },
      {
        name: 'listEventGuestSources',
        run: (sdk) => sdk.guests.listEventGuestSources('ev a/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guest-sources',
      },
      {
        name: 'createEventGuestSource',
        run: (sdk) => sdk.guests.createEventGuestSource('ev a/1', { kind: 'hook', check: 'signature' }),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guest-sources',
        body: { kind: 'hook', check: 'signature' },
      },
      {
        name: 'updateEventGuestSource',
        run: (sdk) => sdk.guests.updateEventGuestSource(
          'ev a/1',
          'src/1',
          { state: 'paused', check: 'signature', mapping: { email: 'answers.email', firstName: 'answers.first', lastName: 'answers.last', extra: { Country: 'answers.country' }, cancel: { path: 'status', value: 'cancelled' } } },
        ),
        method: 'PATCH', path: '/v1/events/ev%20a%2F1/guest-sources/src%2F1',
        body: { state: 'paused', check: 'signature', mapping: { email: 'answers.email', firstName: 'answers.first', lastName: 'answers.last', extra: { Country: 'answers.country' }, cancel: { path: 'status', value: 'cancelled' } } },
      },
      {
        name: 'deleteEventGuestSource',
        run: (sdk) => sdk.guests.deleteEventGuestSource('ev a/1', 'src/1'),
        method: 'DELETE', path: '/v1/events/ev%20a%2F1/guest-sources/src%2F1',
      },
      {
        name: 'retrieveEventGuestSourceSample',
        run: (sdk) => sdk.guests.retrieveEventGuestSourceSample('ev a/1', 'src/1'),
        method: 'GET', path: '/v1/events/ev%20a%2F1/guest-sources/src%2F1/sample',
      },
      {
        name: 'rotateEventGuestSourceHook',
        run: (sdk) => sdk.guests.rotateEventGuestSourceHook('ev a/1', 'src/1'),
        method: 'POST', path: '/v1/events/ev%20a%2F1/guest-sources/src%2F1/rotate-hook',
      },
      {
        name: 'listGuestEvents',
        run: (sdk) => sdk.guests.listGuestEvents({ event: 'guest.added', eventKey: 'ev_1', limit: 10 }),
        method: 'GET', path: '/v1/guest-events?event=guest.added&eventKey=ev_1&limit=10',
      },
    ]);
  });

  it('leaves out a guest filter that is off', async () => {
    await expectOperations([
      {
        name: 'listEventGuests',
        run: (sdk) => sdk.guests.listEventGuests('ev_1', { changed: false, inParty: true }),
        method: 'GET', path: '/v1/events/ev_1/guests?inParty=1',
      },
      {
        name: 'remindEventGuests',
        run: (sdk) => sdk.guests.remindEventGuests('ev_1', { filter: { status: 'opened', changed: false } }),
        method: 'POST', path: '/v1/events/ev_1/guests/reminders',
        body: { filter: { status: 'opened' } }, idempotencyKey: 'generated',
      },
    ]);
  });

  it('retries a guest batch with the same key, and never makes a second hook secret', async () => {
    const batch = stubFetch([{ status: 503, body: { error: 'unavailable' } }, { status: 201, body: { guests: [], problems: [] } }]);
    const sdk = new SeatLayer({ secretKey: 'sk_test_abc', fetch: batch.fetch });
    await sdk.guests.addEventGuests('ev_1', { guests: [{ name: 'Sarah', email: 'sarah@example.com' }] });
    const keys = batch.calls.map((call) => (call.init.headers as Record<string, string>)['Idempotency-Key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);

    const hook = stubFetch([{ status: 503, body: { error: 'unavailable' } }, { status: 201, body: {} }]);
    await expect(new SeatLayer({ secretKey: 'sk_test_abc', fetch: hook.fetch })
      .guests.createEventGuestSource('ev_1', { kind: 'hook' })).rejects.toMatchObject({ status: 503 });
    expect(hook.calls).toHaveLength(1);
  });
});
