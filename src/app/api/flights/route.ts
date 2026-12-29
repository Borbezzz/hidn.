import { z } from 'zod'
import { flightDeparturePeriods, maxFlightFlexDays } from '../../../features/flights/flight-data.ts'
import { flightRequestErrors } from '../../../features/flights/flight-request.ts'
import type { FlightSearchEvent } from '../../../features/flights/flight-search.ts'
import { checkoutOffer, scanFlightCheckouts } from '../../../lib/server/flight-checkout.ts'
import { searchLiveFlights } from '../../../lib/server/flight-search.ts'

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
  mode: z.literal('live').optional(),
})

type Emit = (event: FlightSearchEvent) => void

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

  const { request } = parsed.data
  const today = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/London' }).format(new Date())
  const firstError = Object.values(flightRequestErrors(request, today))[0]
  if (firstError) return message(firstError, 422)
  const key = process.env.HAI_API_KEY?.trim()
  if (request.flightUrl && !key) return message('This search needs a route and dates. Reading links requires the browser provider.', 503)
  if (activeSearches >= 2) return message('Flight search is busy. Try again in a moment.', 429)
  activeSearches++

  const cancellation = new AbortController()
  const signal = AbortSignal.any([incoming.signal, cancellation.signal])
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: Emit = (event) => {
        if (signal.aborted) return
        if (key && event.type === 'shortlist') {
          let issued = false
          event = { ...event, options: event.options.map((option) => {
            const token = !issued && checkoutOffer(option, request)
            if (!token) return option
            issued = true
            return { ...option, checkoutOffer: token }
          }) }
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      const work = searchLiveFlights(request, key, emit, signal, scanFlightCheckouts)
      void work.catch(() => emit({ type: 'error', message: 'Flight search was interrupted. Please try again.' }))
        .finally(() => {
          activeSearches--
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
