import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { flightDeparturePeriods, flightOptions, formatFlightMoney, maxFlightFlexDays, sampleFlightItinerary, sampleFlightOptions, type FlightOption, type FlightRequest } from '../../../features/flights/flight-data'
import { flightRequestErrors } from '../../../features/flights/flight-request'
import type { FlightSearchEvent } from '../../../features/flights/flight-search'
import { addDemoLayers, capturedDemoFares, recordedProviderFares } from '../../../lib/server/flight-captures'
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

const replayChecks = [
  { id: 'fare', start: 0, quotes: [2600, 2770, 2930], message: 'Matching flights across the sample checkouts.' },
  { id: 'taxes', start: 540, quotes: [3240, 3120, 3520], message: 'Separating taxes and carrier fees from the fare.' },
  { id: 'bag', start: 850, quotes: [3650, 3810, 4010], message: 'Checking the cabin bag allowance for each fare.' },
  { id: 'seat', start: 1190, quotes: [4060, 4020, 4470], message: 'Opening the seat maps to price a window seat.' },
  { id: 'checked-bags', start: 1390, quotes: [4780, 4350, 4980], message: 'Adding two large suitcases to each quote.' },
  { id: 'bike', start: 1690, quotes: [6040, 5480, 6520], message: 'Finding the bicycle rate under sports equipment.' },
  { id: 'insurance', start: 2010, quotes: [4850, 5120, 4540], message: 'Reading each checkout’s insurance offer.' },
]

async function replayIllustrations(request: FlightRequest, options: readonly FlightOption[], leg: number, emit: Emit, signal: AbortSignal) {
  const checks = replayChecks.flatMap((check) => {
    const label = options[0].expenses.find(({ id }) => id === check.id)?.label
    return label ? [{ ...check, label }] : []
  })
  for (const { id, label } of checks) {
    emit({ type: 'agent', id, label, status: id === 'fare' ? 'working' : 'queued',
      message: id === 'fare' ? 'Opening the sample fare results.' : '' })
  }
  await delay(780, undefined, { signal })
  for (const option of options) {
    const evidence = leg < 0 ? undefined : Object.fromEntries(option.expenses.map((expense) => [
      expense.id, { excerpt: `${option.airline} · ${request.origin} → ${request.destination} · ${expense.label} ${formatFlightMoney(expense.amountMinor)}` },
    ]))
    emit({ type: 'option', option: { ...option, sourceName: option.airline, evidence, expenses: [] } })
  }
  const pace = leg === 1 ? .92 : 1
  await Promise.all(checks.map(async ({ id, label, start, quotes, message }) => {
    if (start) await delay(start * pace, undefined, { signal })
    emit({ type: 'agent', id, label, status: 'working', message })
    let latestQuote = message
    await Promise.all(options.map(async (option, index) => {
      const expense = option.expenses.find((charge) => charge.id === id)
      if (!expense) return
      const quoteAt = quotes[(index + Math.max(leg, 0)) % quotes.length]
      await delay((quoteAt - start) * pace, undefined, { signal })
      latestQuote = `${option.airline} · ${formatFlightMoney(expense.amountMinor)}`
      emit({ type: 'expense', optionId: option.id, expense, agentId: id })
      emit({ type: 'agent', id, label, status: 'working', message: latestQuote })
    }))
    emit({ type: 'agent', id, label, status: 'complete', message: latestQuote })
  }))
}

async function replay(request: FlightRequest, emit: Emit, signal: AbortSignal) {
  const leg = sampleFlightItinerary.requests.findIndex(({ origin, destination }) => request.origin === origin && request.destination === destination)
  const options = sampleFlightOptions[leg] ?? flightOptions
  const sampleRequest = sampleFlightItinerary.requests[leg]
  const matchesCapture = sampleRequest?.departure === request.departure && sampleRequest.trip === request.trip
    && sampleRequest.fareClass === request.fareClass && sampleRequest.travellers === request.travellers
  const captures = matchesCapture ? capturedDemoFares(leg) : []
  const capturedLondon = leg === 0 && captures.length > 0
  if (!capturedLondon) await replayIllustrations(request, options, leg, emit, signal)
  if (captures.length) {
    const provider = capturedLondon ? [] : recordedProviderFares(leg, request.departure)
    const recorded = [...captures, ...provider]
    const offers = recorded.toSorted((a, b) => a.expenses[0].amountMinor - b.expenses[0].amountMinor)
    let target: { id: string; token: string } | undefined
    for (const option of offers) {
      const publicResults = captures.find((capture) => capture.airline.replace(/ air /i, ' ').toLowerCase()
        === option.airline.replace(/ air /i, ' ').toLowerCase() && capture.departureTime === option.departureTime
        && capture.arrivalTime.replace(/ \+\d+$/, '') === option.arrivalTime.replace(/ \+\d+$/, ''))
      const token = checkoutOffer({ ...option, sourceUrl: publicResults?.sourceUrl ?? option.sourceUrl }, request, 'demo')
      if (token) {
        target = { id: option.id, token }
        break
      }
    }
    const estimates = capturedLondon ? undefined : { id: 'demo-estimates', label: 'Demo add-ons' }
    if (estimates) emit({ type: 'agent', ...estimates, status: 'working', message: 'Building the illustrative add-on layers.' })
    let sampleIndex = 0
    for (const { group, id, label } of [{ group: captures, id: 'google', label: capturedLondon ? 'Google Flights and TAP' : 'Google Flights' },
      { group: provider, id: 'skiplagged', label: 'Skiplagged' }]) {
      if (!group.length) continue
      emit({ type: 'agent', id, label, status: 'working', message: 'Reading recorded fares for this date.' })
      for (const option of group) {
        await delay(145, undefined, { signal })
        const layered = estimates ? addDemoLayers(option, options[sampleIndex++ % options.length]) : option
        emit({ type: 'option', option: { ...layered, expenses: [], checkoutOffer: option.id === target?.id ? target.token : undefined } })
        for (const expense of layered.expenses) {
          emit({ type: 'expense', optionId: option.id, expense, agentId: expense.removable && estimates ? estimates.id : id })
        }
      }
      emit({ type: 'agent', id, label, status: 'complete', message: `${group.length} recorded fares for this date.` })
    }
    if (estimates) emit({ type: 'agent', ...estimates, status: 'complete', message: 'Demo add-on layers ready.' })
  }
  await delay(420, undefined, { signal })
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
    || (request.trip === 'return' && !request.returnDate))) return message('Check the route and dates.', 422)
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
        if (signal.aborted) return
        if (event.type === 'shortlist') {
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
      const work = mode === 'live' ? searchLiveFlights(request, key, emit, signal, scanFlightCheckouts) : replay(request, emit, signal)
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
