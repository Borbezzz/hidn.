import assert from 'node:assert/strict'
import test from 'node:test'
import { findProviderFares } from './flight-provider.ts'

test('provider search verifies card scope and forwards the exact trip filters', async (context) => {
  const calls: Record<string, unknown>[] = []
  const source = 'https://skiplagged.com/flights/LON/LIS/2026-12-04#trip=test'
  const offer = {
    airlines: 'Example Air',
    departure: { airport: 'LHR', dateTime: '2026-12-04T09:00:00+00:00' },
    arrival: { airport: 'LIS', dateTime: '2026-12-04T11:30:00+00:00' },
    duration: '2h 30m', layovers: 0, attributes: ['standard', 'nonstop'],
    price: { amount: 123.45, currency: 'GBP', usdAmount: 150 }, deepLink: source,
  }
  context.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body))
    calls.push(request)
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 })
    if (request.method === 'initialize') return Response.json({ id: 1, result: {} })
    const payload = {
      id: 1,
      result: { structuredContent: { pricing: { currency: 'GBP', rate: 0.823, rateAsOf: '2026-10-24T11:00:00Z' }, flights: [
        ...Array.from({ length: 12 }, () => ({ ...offer, attributes: ['virtual-interline'] })),
        offer,
        { ...offer, departure: { airport: 'LHR', dateTime: '2026-12-04T12:00:00+00:00' } },
        { ...offer, deepLink: 'https://skiplagged.com.example/flights/LHR/LIS' },
        { ...offer, attributes: ['hidden-city'] },
      ] } },
    }
    return new Response(`event: message\ndata: ${JSON.stringify(payload)}\n\n`, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  })

  const results = await findProviderFares({
    origin: 'London', destination: 'Lisbon', departure: '2026-12-04', returnDate: '',
    trip: 'one-way', fareClass: 'Premium economy', travellers: 2, seat: 'Any seat',
    baggage: 'Cabin bag', departurePeriod: 'Morning', maxStops: '1', maxLayoverHours: 2.5,
  }, new AbortController().signal)

  const search = calls.at(-1)?.params as { arguments: Record<string, unknown> }
  assert.equal(search.arguments.maxStops, 'one')
  assert.equal(search.arguments.departureTimeEarliest, 360)
  assert.equal(search.arguments.departureTimeLatest, 719)
  assert.equal(search.arguments.maxLayoverDuration, 150)
  assert.equal(search.arguments.fareClass, 'premium')
  assert.equal(search.arguments.adults, 2)
  assert.equal(search.arguments.includeHiddenCity, false)
  assert.equal(search.arguments.includeVirtualInterlining, false)
  assert.ok(Number(search.arguments.limit) > 12)
  assert.equal(results.length, 1)
  assert.equal(results[0].departureTime, '09:00')
  assert.equal(results[0].expenses[0].amountMinor, 12_345)
  assert.equal(results[0].evidence?.fare.sourceUrl, source)
  assert.match(results[0].evidence?.fare.annotation ?? '', /US\$150\.00 at £0\.823 per USD \(24 Oct 2026, 11:00 UTC\)/)
})
