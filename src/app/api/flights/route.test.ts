import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyFlightRequest } from '../../../features/flights/flight-request.ts'
import { POST } from './route.ts'

const trip = { ...emptyFlightRequest, trip: 'one-way', origin: 'London', destination: 'San Francisco', departure: '2099-02-08' }
const post = (body: object) => POST(new Request('https://hidn.test/api/flights', { method: 'POST', body: JSON.stringify(body) }))

test('the flight API refuses recorded searches and validates dates before calling any provider', async (context) => {
  const calls = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  assert.equal((await post({ request: trip, mode: 'demo' })).status, 422)
  assert.equal((await post({ request: { ...trip, departure: '2000-01-01' } })).status, 422)
  assert.equal((await post({ request: { ...trip, destination: trip.origin } })).status, 422)
  assert.equal(calls.mock.callCount(), 0)
})

test('a pasted link needs a browser provider and a plain route always uses live search', async (context) => {
  const env = process.env
  process.env = { ...env, HAI_API_KEY: '' }
  context.after(() => { process.env = env })
  const calls = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  const flightUrl = 'https://www.google.com/travel/flights'
  assert.equal((await post({ request: { ...emptyFlightRequest, flightUrl } })).status, 503)
  assert.equal(calls.mock.callCount(), 0)
  const response = await post({ request: trip })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /ndjson/)
  const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(calls.mock.callCount(), 1)
  assert.deepEqual(events.map((event) => event.type), ['agent', 'agent', 'error'])
})
