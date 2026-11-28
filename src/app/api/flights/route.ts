import { z } from 'zod'
import { flightDeparturePeriods, maxFlightFlexDays, sampleFlightItinerary, sampleFlightOptions, type FlightOption, type FlightRequest } from '../../../features/flights/flight-data'
import { flightRequestErrors } from '../../../features/flights/flight-request'
import type { FlightSearchEvent } from '../../../features/flights/flight-search'
import { capturedDemoFares, fillIllustrativeAddOns, recordedProviderFares } from '../../../lib/server/flight-captures'
import { checkoutOffer, scanFlightCheckouts } from '../../../lib/server/flight-checkout'
import { searchLiveFlights } from '../../../lib/server/flight-search'

export const runtime = 'nodejs'
export const maxDuration = 240

const place = z.string().trim().min(1).max(80).regex(/^[\p{L}\p{M}\p{N} .,()'’/&-]+$/u)
const requestSchema = z.strictObject({
  origin: z.union([place, z.literal('')]),
  destination: z.union([place, z.literal('')]),
  departure: z.union([z.iso.date(), z.literal('')]),
  returnDate: z.union([z.iso.date(), z.literal('')]),
  trip: z.enum(['one-way', 'return']),
  flexDays: z.int().min(0).max(maxFlightFlexDays).optional(),
  departurePeriod: z.enum(flightDeparturePeriods).optional(),
  fareClass: z.enum(['Economy', 'Premium economy', 'Business', 'First']),
  travellers: z.int().min(1).max(9),
  seat: z.enum(['Any seat', 'Window', 'Aisle']),
  baggage: z.enum(['Personal item', 'Cabin bag', 'Checked bag']),
  extras: z.strictObject({ checkedBags: z.int().min(1).max(4).optional(), bike: z.boolean().optional(), stroller: z.boolean().optional(), insurance: z.boolean().optional() }).optional(),
  maxStops: z.enum(['any', '0', '1']).optional(),
  maxLayoverHours: z.number().min(0).max(24).optional(),
  timeValuePerHour: z.number().min(0).max(9999).optional(),
  flightUrl: z.string().trim().min(1).max(1800).optional(),
  googleFlightsUrl: z.string().trim().min(1).max(1800).optional(),
}).transform(({ googleFlightsUrl, ...request }) => ({ ...request, flightUrl: request.flightUrl ?? googleFlightsUrl }))
const bodySchema = z.strictObject({
  request: requestSchema,
  mode: z.enum(['live', 'demo']),
})

type Emit = (event: FlightSearchEvent) => void

async function replay(request: FlightRequest, key: string | undefined, emit: Emit, signal: AbortSignal) {
  const leg = sampleFlightItinerary.requests.findIndex((sample) =>
    request.origin === sample.origin && request.destination === sample.destination
    && request.departure === sample.departure && request.trip === sample.trip
    && request.fareClass === sample.fareClass && request.travellers === sample.travellers)
  if (leg < 0 || request.flightUrl) {
    emit({ type: 'error', message: 'No recorded fares match this itinerary.' })
    return
  }

  const sample = sampleFlightItinerary.requests[leg]
  const examples = sampleFlightOptions[leg]
  const useExamples = request.seat === sample.seat && request.baggage === sample.baggage
    && request.extras?.checkedBags === sample.extras?.checkedBags && request.extras?.bike === sample.extras?.bike
    && request.extras?.insurance === sample.extras?.insurance
    && Object.keys(request.extras ?? {}).length === Object.keys(sample.extras ?? {}).length
  const fill = (fare: FlightOption, index: number) =>
    useExamples ? fillIllustrativeAddOns(fare, examples[index % examples.length]) : fare

  const captures = capturedDemoFares(leg)
  const provider = leg === 0 ? [] : recordedProviderFares(leg, request.departure)
  const recorded = [...captures, ...provider].sort((a, b) => a.expenses[0].amountMinor - b.expenses[0].amountMinor)
  const cheapest = recorded[0]
  const checkout = checkoutOffer(cheapest, request, 'demo')
  const options = recorded.map((option) => option.id === cheapest.id ? { ...option, checkoutOffer: checkout } : option)
  emit({ type: 'agent', id: 'google', label: 'Google Flights', status: 'complete', message: `${captures.length} recorded fares.` })
  if (provider.length) emit({ type: 'agent', id: 'skiplagged', label: 'Skiplagged', status: 'complete',
    message: `${provider.length} recorded fares.` })
  emit({ type: 'shortlist', options: options.map(fill) })

  if (key) {
    // shortcut: Check only the cheapest listed itinerary per demo leg to keep browser time bounded.
    await scanFlightCheckouts([options[0]], request, key, emit, signal, (updated) => {
      emit({ type: 'shortlist', options: [updated, ...options.slice(1)].map(fill) })
    })
  }
  emit({ type: 'complete' })
}

const message = (error: string, status: number) => Response.json({ error }, { status })
let activeSearches = 0

export async function POST(incoming: Request) {
  if (Number(incoming.headers.get('Content-Length')) > 4096) {
    return message('Flight search requests must be under 4 KB.', 413)
  }
  const body = await incoming.text()
  if (body.length > 4096) return message('Flight search requests must be under 4 KB.', 413)

  let json: unknown
  try { json = JSON.parse(body) } catch { return message('Enter a valid trip to start searching.', 400) }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) return message('Check your route, dates and preferences.', 422)

  const { request, mode } = parsed.data
  if (mode === 'demo' && (!request.origin || !request.destination || !request.departure
    || (request.trip === 'return' && !request.returnDate))) return message('Check the route and dates.', 422)
  const key = process.env.HAI_API_KEY
  if (mode === 'live') {
    const today = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/London' }).format(new Date())
    const errors = flightRequestErrors(request, today)
    const firstError = Object.values(errors)[0]
    if (firstError) return message(firstError, 422)
  }
  const usesSearchSlot = mode === 'live' || Boolean(key)
  // shortcut: Limit paid searches per instance; use a shared quota before wider public traffic.
  if (usesSearchSlot && activeSearches >= 2) return message('Flight search is busy. Try again in a moment.', 429)
  if (usesSearchSlot) activeSearches++

  const cancellation = new AbortController()
  const signal = AbortSignal.any([incoming.signal, cancellation.signal])
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: Emit = (event) => {
        if (signal.aborted) return
        if (mode === 'live' && event.type === 'shortlist') {
          let issued = false
          event = { ...event, options: event.options.map((option) => {
            const token = !issued && checkoutOffer(option, request, 'live')
            if (!token) return option
            issued = true
            return { ...option, checkoutOffer: token }
          }) }
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      const work = mode === 'live' ? searchLiveFlights(request, key, emit, signal, scanFlightCheckouts) : replay(request, key, emit, signal)
      void work.catch(() => emit({ type: 'error', message: 'Flight search was interrupted. Please try again.' }))
        .finally(() => {
          if (usesSearchSlot) activeSearches--
          if (!cancellation.signal.aborted) controller.close()
        })
    },
    cancel() {
      cancellation.abort()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
