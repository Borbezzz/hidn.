import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { formatFlightMoney, type FlightOption, type FlightRequest } from '../../features/flights/flight-data.ts'
import { matchesFlightDeparture } from '../../features/flights/flight-request.ts'
import { parseMoneyToMinor } from '../agent/money.ts'

const endpoint = 'https://mcp.skiplagged.com/mcp'
const protocol = '2025-06-18'
const resultLimit = 8
const cabinClass = {
  Economy: 'economy', 'Premium economy': 'premium', Business: 'business', First: 'first',
} as const

const stationSchema = z.object({
  airport: z.string().regex(/^[A-Z]{3}$/),
  dateTime: z.iso.datetime({ offset: true }),
})
const itinerarySchema = z.object({
  airlines: z.string().trim().min(1).max(150),
  departure: stationSchema,
  arrival: stationSchema,
  duration: z.string().trim().min(1).max(50),
  layovers: z.int().nonnegative().max(8).optional(),
  attributes: z.array(z.string()).default([]),
})
const cardSchema = itinerarySchema.extend({
  price: z.object({ amount: z.number().positive().max(250_000), currency: z.literal('GBP'), usdAmount: z.number().positive().optional() }),
  deepLink: z.url({ protocol: /^https$/, hostname: /^(www\.)?skiplagged\.com$/ }).refine((value) => {
    const url = new URL(value)
    return !url.username && !url.password && !url.port && url.pathname.startsWith('/flights/')
  }),
  returnFlight: itinerarySchema.optional(),
})
const resultSchema = z.object({
  id: z.literal(1),
  result: z.object({
    isError: z.boolean().optional(),
    structuredContent: z.object({ flights: z.array(z.unknown()).max(12) }),
  }),
})

async function readRpc(response: Response) {
  if (!response.headers.get('Content-Type')?.includes('text/event-stream')) return response.json() as Promise<unknown>
  if (!response.body) return null
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let received = 0
  try {
    while (received < 256_000) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > 256_000) break
      buffer += decoder.decode(value, { stream: true })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop() ?? ''
      for (const frame of frames) {
        const data = frame.split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n')
        if (!data) continue
        const payload: unknown = JSON.parse(data)
        if (typeof payload === 'object' && payload !== null && 'id' in payload && payload.id === 1) return payload
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined)
  }
  return null
}

function showTime(dateTime: string) {
  return dateTime.slice(11, 16)
}

export async function findProviderFares(request: FlightRequest, signal: AbortSignal): Promise<FlightOption[]> {
  const headers = new Headers({
    Accept: 'application/json, text/event-stream',
    'Content-Type': 'application/json',
    'MCP-Protocol-Version': protocol,
  })
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(24000)])
  async function rpc(method: string, params?: object) {
    const send = () => fetch(endpoint, {
      method: 'POST', headers, cache: 'no-store', signal: timeout,
      body: JSON.stringify({ jsonrpc: '2.0', ...(method.startsWith('notifications/') ? {} : { id: 1 }), method, params }),
    })
    let response = await send()
    const retryAfter = response.headers.get('Retry-After')
    if (response.status === 429 && retryAfter && /^\d+$/.test(retryAfter) && Number(retryAfter) <= 3) {
      await response.body?.cancel()
      await delay(Number(retryAfter) * 1000, undefined, { signal: timeout })
      response = await send()
    }
    if (!response.ok) throw new Error(`Skiplagged request returned ${response.status}`)
    const session = response.headers.get('Mcp-Session-Id')
    if (session) headers.set('Mcp-Session-Id', session)
    return response.status === 202 || response.status === 204 ? null : readRpc(response)
  }

  await rpc('initialize', { protocolVersion: protocol, capabilities: {}, clientInfo: { name: 'hidn', version: '0.1.0' } })
  await rpc('notifications/initialized')
  const result = resultSchema.parse(await rpc('tools/call', {
    name: 'sk_flights_search',
    arguments: {
      origin: request.origin, destination: request.destination,
      departureDate: request.departure,
      ...(request.trip === 'return' && { returnDate: request.returnDate }),
      fareClass: cabinClass[request.fareClass], adults: request.travellers, currency: 'GBP',
      includeHiddenCity: false, includeVirtualInterlining: false, includeStandard: true,
      ...(request.maxStops === '0' && { maxStops: 'none' }),
      ...(request.maxStops === '1' && { maxStops: 'one' }),
      ...(request.maxLayoverHours !== undefined && { maxLayoverDuration: Math.floor(request.maxLayoverHours * 60) }),
      limit: resultLimit, sort: 'price',
    },
  })).result
  if (result.isError) throw new Error('Skiplagged flight search is unavailable')
  const at = new Date().toISOString()

  const options = result.structuredContent.flights.flatMap((value, index): FlightOption[] => {
    const parsed = cardSchema.safeParse(value)
    if (!parsed.success) return []
    const { price, deepLink, returnFlight, airlines, departure, arrival, duration, attributes, layovers } = parsed.data
    if (departure.dateTime.slice(0, 10) !== request.departure
      || (returnFlight?.departure.dateTime.slice(0, 10) ?? '') !== (request.trip === 'return' ? request.returnDate : '')
      || !attributes.includes('standard')
      || (returnFlight && !returnFlight.attributes.includes('standard'))) return []
    const stops = layovers === undefined || (returnFlight && returnFlight.layovers === undefined)
      ? undefined : Math.max(layovers, returnFlight?.layovers ?? 0)
    if ((request.maxStops === '0' || request.maxStops === '1')
      && (stops === undefined || stops > Number(request.maxStops))) return []
    const amountMinor = parseMoneyToMinor(price.amount, price.currency)
    if (!amountMinor) return []
    const carrier = returnFlight && returnFlight.airlines !== airlines ? `${airlines} / ${returnFlight.airlines}` : airlines
    const route = `${departure.airport} → ${arrival.airport}`
      + (returnFlight ? ` · Return ${returnFlight.departure.airport} → ${returnFlight.arrival.airport}` : '')
    const quote = `${carrier} · ${route} · ${formatFlightMoney(amountMinor)} for ${request.travellers} ${request.travellers === 1 ? 'traveller' : 'travellers'}`
    const unavailable = stops !== 0 && request.timeValuePerHour !== undefined ? ' This source could not confirm the layover length.' : ''
    return [{
      id: `provider-${index + 1}`, airline: carrier, sourceName: 'Skiplagged', sourceUrl: deepLink,
      departureTime: showTime(departure.dateTime), arrivalTime: showTime(arrival.dateTime), duration,
      routeLegs: [
        { origin: departure.airport, destination: arrival.airport, stops: layovers },
        ...(returnFlight ? [{ origin: returnFlight.departure.airport, destination: returnFlight.arrival.airport, stops: returnFlight.layovers }] : []),
      ],
      stops, layoverMinutes: stops === 0 ? 0 : undefined, currency: price.currency,
      agentNote: `${route}. The fare is an indicative GBP conversion. The booking site sets the final price.${unavailable}`,
      expenses: [{ id: 'fare', label: 'Quoted fare', kind: 'item', amountMinor, removable: false, evidenceIds: ['fare'] }],
      evidence: { fare: { sourceName: 'Skiplagged', sourceUrl: deepLink, excerpt: quote, capturedAt: at,
        annotation: 'Provider fare for the whole trip. GBP is indicative and optional extras may cost more.' } },
    }]
  }).filter(({ departureTime }) => matchesFlightDeparture(departureTime, request.departurePeriod)).sort((left, right) => left.expenses[0].amountMinor - right.expenses[0].amountMinor)
  return options.slice(0, resultLimit)
}
