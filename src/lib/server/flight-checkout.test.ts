import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleFlightItinerary, flightOptions } from '../../features/flights/flight-fixtures.test-data.ts'
import { checkoutOffer, readCheckoutTicket, scanFlightCheckouts, updateFlightCheckout } from './flight-checkout.ts'
import { searchLiveFlights } from './flight-search.ts'
import { emptyFlightRequest } from '../../features/flights/flight-request.ts'
import type { FlightSearchEvent } from '../../features/flights/flight-search.ts'

test('guest checkout verifies each charge, resumes the same browser to remove and restore it, and verifies the handoff fresh', async (context) => {
  const env = process.env
  process.env = { ...env, HAI_API_KEY: 'test-key', SESSION_SIGNING_SECRET: 's'.repeat(32) }
  context.after(() => { process.env = env })
  const offer = { ...flightOptions[0], airline: 'TAP Air Portugal', departureTime: '06:00', arrivalTime: '14:25',
    origin: 'LHR', destination: 'SFO', sourceUrl: 'https://www.google.com/travel/flights/search' }
  const request = { ...sampleFlightItinerary.requests[0], seat: 'Any seat' as const, baggage: 'Personal item' as const, extras: { insurance: true } }
  const initial = checkoutOffer(offer, request)!
  assert.ok(readCheckoutTicket(initial))
  assert.equal(checkoutOffer({ ...offer, separateTickets: true }, request), undefined)
  assert.equal(checkoutOffer({ ...offer, startingPrice: true }, request), undefined)
  const stroller = checkoutOffer(offer, { ...request, extras: { stroller: true } })
  assert.ok(stroller)
  assert.deepEqual(readCheckoutTicket(stroller)?.wanted, [{ id: 'stroller', label: 'one baby stroller or pushchair' }])
  assert.equal(readCheckoutTicket(initial + 's'), undefined)
  assert.equal(checkoutOffer({ ...offer, sourceUrl: 'https://www.google.com.example.org/travel/flights' }, request), undefined)
  const flightQuote = 'LHR SFO 8 February 2027 06:00 – 14:25'
  const link = 'https://www.flytap.com/booking/draft'
  const proof = 'iVBORw0KGgo='
  const sessions = new Map<string, { turn: string; selected: boolean; interactive: boolean }>()
  let resumed = 0
  let created = 0
  let cursor = 0
  let staleFreshPage = false
  context.mock.method(globalThis, 'fetch', async (value: string, init: RequestInit) => {
    const url = new URL(value)
    const [, id, resource] = url.pathname.split('/').slice(3)
    if (init?.method === 'POST') {
      const input = JSON.parse(String(init.body))
      const turn = /Return turn ([\w-]+)/.exec(input.message ?? input.messages)?.[1]
      assert.ok(turn)
      if (resource === 'messages') {
        assert.equal(id, 'checkout-1')
        assert.match(input.message, /only travel insurance/)
        const previous = sessions.get(id)!
        sessions.set(id, { ...previous, turn, selected: input.message.includes('add only') })
        resumed++
        return Response.json({})
      }
      const session = `checkout-${++created}`
      const interactive = Boolean(input.idle_timeout_s)
      if (!interactive) assert.equal(input.overrides['agent.environments[kind=web].start_url'], link)
      sessions.set(session, { turn, selected: !interactive && staleFreshPage ? true : (sessions.get('checkout-1')?.selected ?? true), interactive })
      return Response.json({ id: session })
    }
    const session = sessions.get(id)!
    const totalQuote = `Total £${session.selected ? 330 : 310}`
    const lines = [{ id: 'fare', label: 'Flight fare', amountMinor: 31000, quote: 'Flight fare £310', editable: false },
      ...(session.selected ? [{ id: 'insurance', label: 'Travel insurance', amountMinor: 2000, quote: 'Travel insurance £20', editable: true }] : [])]
    const summary = [flightQuote, ...lines.map(({ quote }) => quote), totalQuote].join('\n')
    if (resource === 'changes') return Response.json({
      status: session.interactive ? 'idle' : 'completed',
      first_index: cursor++,
      new_events: [{ type: 'AgentEvent', timestamp: '2026-11-28T13:17:00Z', data: {
        kind: 'observation_event',
        metadata: { url: link, text: summary },
        image: { type: 'base64', source: proof, media_type: 'image/png' },
      }}, { type: 'AgentEvent', timestamp: '2026-11-28T13:17:01Z', data: {
        kind: 'observation_event',
        metadata: { url: link, text: `${summary}\nCurrency GBP` },
      }}],
    })
    return Response.json({ status: { status: 'idle' }, latest_answer: {
      turn: session.turn, outcome: 'summary', currency: 'GBP', flightQuote, totalQuote,
      totalMinor: session.selected ? 33000 : 31000, lines, link,
    } })
  })

  const signal = new AbortController().signal
  const prepared = await updateFlightCheckout(readCheckoutTicket(initial)!, undefined, signal)
  assert.ok('checkout' in prepared, JSON.stringify(prepared))
  assert.equal(prepared.checkout.link, link)
  assert.equal(prepared.checkout.evidence.insurance.imageUrl, `data:image/png;base64,${proof}`)
  const removed = await updateFlightCheckout(readCheckoutTicket(prepared.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.ok('checkout' in removed, JSON.stringify(removed))
  assert.equal(removed.checkout.link, link)
  assert.deepEqual(removed.checkout.expenses.map(({ id }) => id), ['fare'])
  const repeated = await updateFlightCheckout(readCheckoutTicket(prepared.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.match('error' in repeated ? repeated.error : '', /changed or expired/)
  const restored = await updateFlightCheckout(readCheckoutTicket(removed.checkout.token)!, { id: 'insurance', selected: true }, signal)
  assert.ok('checkout' in restored, JSON.stringify(restored))
  assert.equal(restored.checkout.link, link)
  assert.deepEqual(restored.checkout.expenses.map(({ id }) => id), ['fare', 'insurance'])
  staleFreshPage = true
  const changed = await updateFlightCheckout(readCheckoutTicket(restored.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.ok('checkout' in changed, JSON.stringify(changed))
  assert.deepEqual(changed.checkout.expenses.map(({ id }) => id), ['fare'])
  assert.equal(changed.checkout.link, undefined)
  assert.equal(resumed, 3)
  assert.equal(created, 5)
})

test('a live scan automatically opens airline checkouts and preserves partial and blocked fares', async (context) => {
  const flightUrl = 'https://www.google.com/travel/flights/search'
  const departure = '2099-02-08'
  const offers = ['TAP Air Portugal', 'British Airways', 'United'].map((airline, index) => ({
    airline, origin: 'LHR', destination: 'SFO', amountMinor: 20_000 + index * 1_000, currency: 'GBP',
    quote: `${airline} 06:00 – 14:25 £${200 + index * 10}`, departureTime: '06:00', arrivalTime: '14:25', duration: '16h 25m',
    departureDate: departure, returnDate: '', stops: 1, layoverMinutes: 50,
  }))
  const charges = [
    ['fare', 'Flight fare', 250], ['taxes', 'Taxes', 20], ['bag', '2 cabin bags', 30],
    ['checked-bags', '2 checked suitcases', 50], ['seat', '2 window seats', 24], ['bike', 'Bicycle', 40], ['insurance', 'Travel insurance', 12],
  ].map(([id, label, pounds]) => ({ id, label, quote: `${label} £${pounds}`, amountMinor: Number(pounds) * 100, editable: true }))

  const sessions = new Map<string, { answer: unknown; page: string; text: string; itinerary?: string }>()
  const checkoutStarts: string[] = []
  const forced: string[] = []
  let clock = Date.now()
  context.mock.method(Date, 'now', () => clock)
  context.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/force_answer')) {
      assert.equal(init.method, 'POST')
      forced.push(url.pathname.split('/').at(-2)!)
      return new Response(null, { status: 204 })
    }
    if (init?.method === 'POST') {
      const { messages, idle_timeout_s } = JSON.parse(String(init.body))
      const turn = /Return turn ([\w-]+)/.exec(messages)?.[1]
      if (!turn) {
        sessions.set('results', { answer: { fares: offers }, page: flightUrl, text: offers.map(({ quote }) => quote).join('\n') })
        return Response.json({ id: 'results' })
      }
      const [, tripJson, wantedJson] = /quoted flight: ({.*?})\..*?before passenger details: (\[.*?\])\./.exec(messages) ?? []
      const trip = JSON.parse(tripJson)
      assert.equal(trip.travellers, 2)
      assert.equal(trip.fareClass, 'Business')
      assert.equal(trip.departureDate, departure)
      assert.equal(idle_timeout_s, undefined)
      assert.deepEqual(JSON.parse(wantedJson).map(({ label }: { label: string }) => label), [
        'one overhead cabin bag per traveller', '2 checked suitcases total', 'window seat per traveller', 'one checked bicycle', 'travel insurance for this trip',
      ])
      const index = offers.findIndex(({ airline }) => airline === trip.airline)
      checkoutStarts.push(trip.airline)
      const id = `checkout-${index}`
      const flightQuote = 'LHR SFO'
      const timesQuote = '06:00 – 14:25'
      const partyQuote = '2 Adults'
      const cabinQuote = 'Business'
      const lines = index === 1 ? charges.filter(({ id }) => id !== 'bike' && id !== 'seat') : charges
      const totalMinor = lines.reduce((total, { amountMinor }) => total + amountMinor, 0)
      const totalQuote = `Total £${totalMinor / 100}`
      const itinerary = [flightQuote, departure, timesQuote, partyQuote, cabinQuote].join('\n')
      const text = [...lines.map(({ quote }) => quote), totalQuote].join('\n')
      const domain = ['flytap.com', 'britishairways.com', 'united.com'][index]
      const answer = index === 2 ? { turn, outcome: 'passenger_details_required', lines: [] }
        : { ...(index === 0 && { turn, outcome: 'summary' }), flightQuote, dateQuote: departure, timesQuote,
          partyQuote, cabinQuote, lines, totalQuote, totalMinor, currency: 'GBP' }
      sessions.set(id, { answer, page: `https://www.${domain}/checkout`, text, itinerary })
      return Response.json({ id })
    }
    const [, id, changes] = /\/sessions\/([\w-]+)(\/changes)?$/.exec(url.pathname) ?? []
    const session = sessions.get(id)!
    const running = Boolean(changes && id === 'checkout-1' && !forced.includes(id))
    if (running) clock += 90_000
    const observations = session.itinerary ? [[new URL('/itinerary', session.page).href, session.itinerary], [session.page, session.text]]
      : [[session.page, session.text]]
    return changes ? Response.json({ status: running ? 'running' : 'completed', new_events: observations.map(([url, text]) => ({
      type: 'AgentEvent', timestamp: '2026-11-28T13:00:00Z', data: { kind: 'observation_event', metadata: { url, text } },
    })) }) : Response.json({ latest_answer: session.answer })
  })
  const events: FlightSearchEvent[] = []
  await searchLiveFlights({ ...emptyFlightRequest, flightUrl, departure, travellers: 2, fareClass: 'Business',
    baggage: 'Cabin bag', seat: 'Window', extras: { checkedBags: 2, bike: true, insurance: true },
  }, 'test-key', (event) => events.push(event), new AbortController().signal, scanFlightCheckouts)

  assert.deepEqual(checkoutStarts.sort(), offers.map(({ airline }) => airline).sort())
  assert.deepEqual(forced, ['checkout-1'])
  const initial = events.find((event) => event.type === 'shortlist')
  assert.ok(initial?.options.every(({ expenses }) => expenses.length === 1))
  const final = events.findLast((event) => event.type === 'shortlist')
  assert.deepEqual(final?.options.map((option) => [option.checkoutPricing?.status, option.expenses.reduce((sum, line) => sum + line.amountMinor, 0)]),
    [['verified', 42_600], ['partial', 36_200], ['unavailable', 22_000]])
  assert.equal(final?.options[0].evidence?.['checked-bags'].sourceUrl, 'https://www.flytap.com/checkout')
  assert.equal(final?.options[0].expenses.some(({ removable }) => removable), false)
  assert.match(final?.options[1].checkoutPricing?.note ?? '', /window seat.*bicycle/)
  assert.match(final?.options[2].checkoutPricing?.note ?? '', /requires passenger details/)
  assert.equal(events.at(-1)?.type, 'complete')
})
