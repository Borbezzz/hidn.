import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { flightOptions, formatFlightMoney, maxFlightFlexDays, sampleFlightItinerary, sampleFlightOptions, type FlightRequest } from '../../../features/flights/flight-data'
import { flightRequestErrors } from '../../../features/flights/flight-request'
import type { FlightSearchEvent } from '../../../features/flights/flight-search'
import { searchLiveFlights } from '../../../lib/server/flight-search'

export const runtime = 'nodejs'
export const maxDuration = 180

const place = z.string().trim().min(1).max(80).regex(/^[\p{L}\p{M}\p{N} .,()'’/&-]+$/u)
const requestSchema = z.strictObject({
  origin: z.union([place, z.literal('')]),
  destination: z.union([place, z.literal('')]),
  departure: z.union([z.iso.date(), z.literal('')]),
  returnDate: z.union([z.iso.date(), z.literal('')]),
  trip: z.enum(['one-way', 'return']),
  flexDays: z.int().min(0).max(maxFlightFlexDays).optional(),
  fareClass: z.enum(['Economy', 'Premium economy', 'Business', 'First']),
  travellers: z.int().min(1).max(9),
  seat: z.enum(['Any seat', 'Window', 'Aisle']),
  baggage: z.enum(['Personal item', 'Cabin bag', 'Checked bag']),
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

async function replay(request: FlightRequest, emit: Emit, signal: AbortSignal) {
  const leg = sampleFlightItinerary.requests.findIndex(({ origin, destination }) => request.origin === origin && request.destination === destination)
  const options = sampleFlightOptions[leg] ?? flightOptions
  emit({ type: 'agent', id: 'fares', label: 'Fare search', status: 'working', message: 'Opening the sample fare results.' })
  await delay(420, undefined, { signal })
  for (const option of options) {
    const evidence = leg < 0 ? undefined : Object.fromEntries(option.expenses.map((expense) => [
      expense.id, { excerpt: `${option.airline} · ${request.origin} → ${request.destination} · ${expense.label} ${formatFlightMoney(expense.amountMinor)}` },
    ]))
    emit({ type: 'option', option: { ...option, sourceName: option.airline, evidence, expenses: [] } })
  }
  const layers = [
    { id: 'fares', label: 'Fare search', activity: 'Reading the displayed fares.' },
    { id: 'taxes', label: 'Taxes and fees', activity: 'Checking the charges included with each ticket.' },
    { id: 'bags', label: 'Baggage', activity: 'Checking the cabin bag option on each checkout.' },
    { id: 'seats', label: 'Seat selection', activity: 'Checking the price of advance seat selection.' },
  ]
  for (const [index, agent] of layers.entries()) {
    emit({ type: 'agent', id: agent.id, label: agent.label, status: 'working', message: agent.activity })
    for (const option of options) {
      await delay(170, undefined, { signal })
      const expense = option.expenses[index]
      emit({ type: 'expense', optionId: option.id, expense })
      emit({ type: 'agent', id: agent.id, label: agent.label, status: 'working',
        message: `${option.airline} · ${expense.label} ${formatFlightMoney(expense.amountMinor)}` })
    }
    emit({ type: 'agent', id: agent.id, label: agent.label, status: 'complete', message: 'Read all three sample checkouts.' })
  }
  emit({ type: 'complete' })
}

const message = (error: string, status: number) => Response.json({ error }, { status })
let activeLiveSearches = 0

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
    || (request.trip === 'return' && !request.returnDate))) return message('Check the demo route and dates.', 422)
  const key = process.env.HAI_API_KEY
  if (mode === 'live') {
    const today = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/London' }).format(new Date())
    const errors = flightRequestErrors(request, today)
    const firstError = Object.values(errors)[0]
    if (firstError) return message(firstError, 422)
    // shortcut: Limit paid searches per instance; use a shared quota before wider public traffic.
    if (activeLiveSearches >= 2) return message('Live search is busy. Try again in a moment.', 429)
    activeLiveSearches++
  }

  const cancellation = new AbortController()
  const signal = AbortSignal.any([incoming.signal, cancellation.signal])
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: Emit = (event) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      }
      const work = mode === 'live' ? searchLiveFlights(request, key, emit, signal) : replay(request, emit, signal)
      void work.catch(() => emit({ type: 'error', message: 'Flight search was interrupted. Please try again.' }))
        .finally(() => {
          if (mode === 'live') activeLiveSearches--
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
