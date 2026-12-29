import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyFlightRequest } from '../../features/flights/flight-request.ts'
import type { FlightSearchEvent } from '../../features/flights/flight-search.ts'
import { hasObservedPrice, hasOfferTimes, searchLiveFlights } from './flight-search.ts'
import { flightDateSamples, flightSources, isFlightSourcePage } from './flight-sources.ts'

test('a separate charge must match the GBP amount and exact source text', () => {
  assert.equal(hasObservedPrice('TAP Air Portugal · Cabin bag £28.50', 'Cabin bag £28.50', 2850), true)
  assert.equal(hasObservedPrice('British Airways\nfrom £1,234', 'from £1,234', 123400), true)
  assert.equal(hasObservedPrice('Price £95.', '£95', 9500), true)
  assert.equal(hasObservedPrice('Price £950', '£95', 9500), false)
  assert.equal(hasObservedPrice('Price £95.50', '£95', 9500), false)
  assert.equal(hasObservedPrice('Price £95,000', '£95', 9500), false)
  assert.equal(hasObservedPrice('Trip total 19,99 £', '19,99 £', 1999), true)
  assert.equal(hasObservedPrice('Trip total 119,99 £', '19,99 £', 1999), false)
  assert.equal(hasObservedPrice('Trip total £ 19 . 99', '£ 19 . 99', 1999), true)
  assert.equal(hasObservedPrice('07:25 £200', '07:25 £200', 2500), false)
  assert.equal(hasObservedPrice('Seat selection £28.50', 'Cabin bag £28.50', 2850), false)
  assert.equal(hasObservedPrice('Price €95', '€95', 9500), false)
})

test('an offer quote contains the matching local departure and arrival times', () => {
  assert.equal(hasOfferTimes('09:15 to 11:05 · Cabin bag £28', '09:15', '11:05'), true)
  assert.equal(hasOfferTimes('7:45 a.m. to 2:05 PM', '07:45', '14:05'), true)
  assert.equal(hasOfferTimes('7:45 PM to 2:05 PM', '07:45', '14:05'), false)
  assert.equal(hasOfferTimes('17:45 to 2:05 PM', '07:45', '14:05'), false)
  assert.equal(hasOfferTimes('easyJet · Cabin bag £28', '09:15', '11:05'), false)
})

test('selects local sites by departure and samples the requested dates together', () => {
  assert.deepEqual(flightSources('London'), flightSources('LHR'))
  assert.deepEqual(flightSources('SFO'), flightSources('New York'))
  assert.ok(flightSources('London Heathrow (LHR)').some(({ id }) => id === 'travelsupermarket'))
  assert.ok(flightSources('SFO').some(({ id }) => id === 'priceline'))
  assert.ok(flightSources('Sydney').some(({ id }) => id === 'webjet'))
  const dates = flightDateSamples({ ...emptyFlightRequest, departure: '2027-01-03', returnDate: '2027-01-10', flexDays: 2 }, '2027-01-02')
  assert.deepEqual(dates.map(({ departure, returnDate }) => [departure, returnDate]), [
    ['2027-01-03', '2027-01-10'], ['2027-01-02', '2027-01-09'],
    ['2027-01-04', '2027-01-11'], ['2027-01-05', '2027-01-12'],
  ])
  const source = flightSources('SFO').find(({ id }) => id === 'kayak')!
  assert.equal(isFlightSourcePage(source, 'https://kayak.com/flights/SFO-SYD/2027-01-03'), true)
  assert.equal(isFlightSourcePage(source, 'https://kayak.com.example.org/flights'), false)
})

test('a linked trip reads the exact page and verifies its displayed currency without searching other sites', async (context) => {
  const flightUrl = 'https://www.google.com/travel/flights/s/share-token'
  const quote = 'Example Air 09:15 to 11:05 US$280'
  const calls: { url: string; method?: string }[] = []
  let updates = 0
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, method: init?.method })
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      assert.equal(body.overrides['agent.environments[kind=web].start_url'], flightUrl)
      assert.equal(body.queue, true)
      return Response.json({ id: 'link-only' })
    }
    if (url.includes('/changes?')) {
      if (updates++ === 0) return Response.json({ status: 'queued' })
      return Response.json({ status: 'completed', new_events: [{ type: 'AgentEvent', timestamp: '2026-11-28T10:00:00Z',
        data: { kind: 'observation_event', metadata: { url: flightUrl, text: quote } } }] })
    }
    return Response.json({ latest_answer: { fares: [{
      airline: 'Example Air', origin: 'London', destination: 'San Francisco', amountMinor: 28_000,
      currency: 'USD', quote, departureTime: '09:15', arrivalTime: '11:05', duration: '9h 50m',
      departureDate: '2027-02-08', returnDate: '', stops: 0, layoverMinutes: 0,
    }] } })
  })

  const events: FlightSearchEvent[] = []
  await searchLiveFlights({ ...emptyFlightRequest, flightUrl }, 'test-key', (event) => events.push(event), new AbortController().signal)
  assert.equal(calls.length, 4)
  assert.ok(calls.every(({ url }) => !url.includes('skiplagged')))
  const option = events.find((event) => event.type === 'option')
  assert.equal(option?.option.currency, 'USD')
  assert.equal(option?.option.origin, 'London')
  assert.ok(events.some((event) => event.type === 'agent' && event.status === 'queued'))
  assert.equal(events.at(-1)?.type, 'complete')
})

test('verifies a Google price against one displayed row when the agent reorders its text', async (context) => {
  const flightUrl = 'https://www.google.com/travel/flights/search'
  const fare = {
    airline: 'Tap Air Portugal', origin: 'LHR', destination: 'SFO', amountMinor: 31_000,
    currency: 'GBP', quote: 'Tap Air Portugal 06:00 – 14:25 16 hrs 25 min LHR SFO £310',
    departureTime: '06:00', arrivalTime: '14:25', duration: '16h 25m',
    departureDate: '2027-02-08', returnDate: '', stops: 1, layoverMinutes: 50,
  }
  const observation = [
    '06:00', '14:25', 'Tap Air Portugal', '16 hrs 25 min', 'LHR', 'SFO', '1 stop', 'LIS', '£310',
    '10:05', '13:20', 'United', '11 hrs 15 min', 'LHR', 'SFO', 'Non-stop', '£403',
  ].join('\n')
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init?.method === 'POST') return Response.json({ id: 'google' })
    if (url.includes('/changes?')) return Response.json({
      status: 'completed',
      new_events: [{ type: 'AgentEvent', timestamp: '2026-11-28T13:00:00Z', data: {
        kind: 'observation_event', metadata: { url: flightUrl, text: observation },
      } }],
    })
    return Response.json({ latest_answer: { outcome: 'fares_found', fares: [
      { ...fare, amountMinor: 40_300, quote: fare.quote.replace('£310', '£403') },
      fare,
    ] } })
  })
  const events: FlightSearchEvent[] = []
  await searchLiveFlights({ ...emptyFlightRequest, flightUrl }, 'h-key', (event) => events.push(event), new AbortController().signal)
  const expenses = events.filter((event) => event.type === 'expense')
  assert.deepEqual(expenses.map(({ expense }) => expense.amountMinor), [31_000])
  assert.match(events.find((event) => event.type === 'option')?.option.evidence?.fare.excerpt ?? '', /^06:00 14:25 Tap Air Portugal.*£310$/)
})

test('a typed trip searches its departure-market sites and ranks verified offers across sources', async (context) => {
  const sessions = new Map<string, URL>()
  const departureDate = '2099-02-08'
  const quotes = new Map([['www.skyscanner.net', 29_000], ['www.kayak.co.uk', 25_000], ['www.expedia.co.uk', 10_000]])
  const providerDates: string[] = []
  let inFlight = 0
  let highestConcurrency = 0
  context.mock.method(globalThis, 'fetch', async (value: string, init: RequestInit) => {
    const url = new URL(value)
    if (url.hostname === 'mcp.skiplagged.com') {
      const rpc = JSON.parse(String(init.body))
      if (rpc.method === 'notifications/initialized') return new Response(null, { status: 202 })
      if (rpc.method === 'initialize') return Response.json({ id: 1, result: {} })
      providerDates.push(rpc.params.arguments.departureDate)
      return Response.json({ id: 1, result: { structuredContent: { flights: [] } } })
    }
    if (url.pathname.endsWith('/sessions/quota')) return Response.json({ limit: 10, available: 6 })
    if (init?.method === 'POST') {
      const id = `session-${sessions.size}`
      const request = JSON.parse(String(init.body))
      assert.equal(request.queue, true)
      inFlight++
      highestConcurrency = Math.max(highestConcurrency, inFlight)
      sessions.set(id, new URL(request.overrides['agent.environments[kind=web].start_url']))
      return Response.json({ id })
    }
    const id = url.pathname.split('/').find((part) => part.startsWith('session-'))!
    const source = sessions.get(id)!
    const amountMinor = quotes.get(source.hostname)
    const quote = `Example Air 09:15 to 11:05 £${(amountMinor ?? 0) / 100}`
    if (url.pathname.endsWith('/changes')) {
      const observed = source.hostname === 'www.expedia.co.uk' ? 'https://unrelated.com/results' : source.href
      return Response.json({ status: 'completed', new_events: [{ type: 'AgentEvent', timestamp: '2026-11-28T10:00:00Z',
        data: { kind: 'observation_event', metadata: { url: observed, text: quote } } }] })
    }
    inFlight--
    return Response.json({ latest_answer: { fares: amountMinor ? [{
      airline: 'Example Air', amountMinor, quote, departureTime: '09:15', arrivalTime: '11:05', duration: '9h 50m',
      departureDate, returnDate: '', stops: 0, layoverMinutes: 0,
    }] : [] } })
  })
  const events: FlightSearchEvent[] = []
  await searchLiveFlights({
    ...emptyFlightRequest, origin: 'LHR', destination: 'SFO', departure: departureDate,
    trip: 'one-way', flexDays: 2,
  }, 'test-key', (event) => events.push(event), new AbortController().signal)

  assert.equal(sessions.size, flightSources('LHR').length)
  assert.equal(highestConcurrency, 6)
  assert.ok([...sessions.values()].some(({ hostname }) => hostname === 'www.travelsupermarket.com'))
  assert.deepEqual(providerDates.sort(), ['2099-02-06', '2099-02-07', '2099-02-08', '2099-02-09', '2099-02-10'])
  const shortlist = events.findLast((event) => event.type === 'shortlist')
  assert.deepEqual(shortlist?.options.map(({ sourceName }) => sourceName), ['KAYAK', 'Skyscanner'])
  assert.equal(events.at(-1)?.type, 'complete')
})

test('live searches distinguish an unavailable provider from a search with no matching flights', async (context) => {
  let available = false
  context.mock.method(globalThis, 'fetch', async () => {
    if (!available) return new Response(null, { status: 503 })
    return Response.json({ id: 1, result: { structuredContent: { flights: [] } } })
  })

  const request = { ...emptyFlightRequest, origin: 'London', destination: 'San Francisco',
    trip: 'one-way' as const, departure: '2099-02-08', extras: { bike: true, checkedBags: 2 } }
  for (available of [false, true]) {
    const events: FlightSearchEvent[] = []
    await searchLiveFlights(request, undefined, (event) => events.push(event), new AbortController().signal)
    assert.deepEqual(events.map((event) => event.type), ['agent', 'agent', 'error'])
    const error = events.find((event) => event.type === 'error')
    assert.match(error?.message ?? '', available ? /No matching fares/ : /reach live fares/)
  }
})

test('keeps distinct return times, marks starting prices, and never invents charges for requested extras', async (context) => {
  const outbound = {
    airlines: 'Example Air', duration: '9h', layovers: 0, attributes: ['standard'],
    departure: { airport: 'JFK', dateTime: '2099-06-08T22:00:00-04:00' },
    arrival: { airport: 'LHR', dateTime: '2099-06-09T12:00:00+01:00' },
    price: { amount: 423.45, currency: 'GBP' }, deepLink: 'https://skiplagged.com/flights/view/start',
  }
  const returning = {
    airlines: 'Example Air', duration: '8h', layovers: 0, attributes: ['standard'],
    departure: { airport: 'LHR', dateTime: '2099-06-15T10:00:00+01:00' },
    arrival: { airport: 'JFK', dateTime: '2099-06-15T13:00:00-04:00' },
  }
  const complete = { ...outbound, returnFlight: returning, priceBasis: 'separate_tickets' }
  const calls: string[] = []
  context.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const rpc = JSON.parse(String(init.body))
    calls.push(rpc.method)
    if (rpc.method === 'notifications/initialized') return new Response(null, { status: 202 })
    if (rpc.method === 'initialize') return Response.json({ id: 1, result: {} })
    assert.equal(rpc.params.arguments.origin, 'JFK')
    assert.deepEqual(rpc.params.arguments.departureAirports, ['JFK'])
    assert.deepEqual(rpc.params.arguments.arrivalAirports, ['LHR'])
    assert.equal(rpc.params.arguments.returnDate, '2099-06-15')
    return Response.json({ id: 1, result: { structuredContent: { flights: [
      { ...outbound, priceBasis: 'from', price: { amount: 225, currency: 'GBP' } },
      complete,
      { ...complete, returnFlight: { ...returning,
        departure: { airport: 'LHR', dateTime: '2099-06-15T11:00:00+01:00' } } },
      { ...complete, departure: { ...outbound.departure, airport: 'EWR' } },
      { ...complete, returnFlight: { ...returning, attributes: ['standard', 'hidden-city'] } },
      { ...outbound, priceBasis: 'round_trip' },
    ] } } })
  })

  const events: FlightSearchEvent[] = []
  await searchLiveFlights({
    ...emptyFlightRequest, origin: 'New York (JFK)', destination: 'LHR', departure: '2099-06-08',
    returnDate: '2099-06-15', baggage: 'Cabin bag', seat: 'Window', extras: { insurance: true },
  }, undefined, (event) => events.push(event), new AbortController().signal)
  assert.deepEqual(calls, ['initialize', 'notifications/initialized', 'tools/call'])
  assert.equal(events.at(-1)?.type, 'complete')
  const fares = events.findLast((event) => event.type === 'shortlist')!.options
  assert.deepEqual(fares.map((option) => option.inbound?.departureTime), ['10:00', '11:00', undefined])
  assert.ok(fares.every((option) => option.arrivalDayOffset === 1 && option.expenses.length === 1))
  assert.equal(fares[0].expenses[0].amountMinor, 42_345)
  assert.equal(fares[0].separateTickets, true)
  assert.equal(fares[2].startingPrice, true)
  assert.match(fares[2].evidence?.fare.excerpt ?? '', /From £225/)
  assert.doesNotMatch(fares[2].evidence?.fare.annotation ?? '', /USD/)
  assert.equal(fares[2].checkoutOffer, undefined)
})
