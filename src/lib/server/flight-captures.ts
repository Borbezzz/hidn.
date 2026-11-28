import { formatFlightMoney, type FlightOption } from '../../features/flights/flight-data.ts'
import providerRecords from './flight-recorded-provider.json' with { type: 'json' }
import { datedGoogleFlightsUrl } from './flight-sources.ts'

type Capture = [
  row: number, airline: string, departure: string, arrival: string,
  duration: string, price: number, stops: number, layoverMinutes?: number, airport?: string,
]

const london: Capture[] = [
  [0, 'Tap Air Portugal', '06:00', '14:25', '16h 25m', 370, 1, 50],
  [1, 'United', '10:05', '13:20', '11h 15m', 482, 0],
  [2, 'British Airways', '11:45', '14:55', '11h 10m', 536, 0],
  [3, 'SWISS', '08:35', '16:30', '15h 55m', 437, 1, 115, 'LGW'],
  [4, 'SWISS', '09:00', '16:30', '15h 30m', 442, 1, 80],
  [5, 'SWISS', '09:15', '16:30', '15h 15m', 449, 1, 85, 'LCY'],
]
const sydney: Capture[] = [
  [0, 'United', '23:00', '09:20 +2', '15h 20m', 734, 0],
  [1, 'American, Qantas', '19:25', '09:00 +2', '18h 35m', 735, 1, 106],
  [2, 'United', '19:55', '09:05 +2', '18h 10m', 737, 1, 66],
  [3, 'Delta', '20:05', '08:30 +2', '17h 25m', 738, 1, 45],
  [4, 'Alaska', '07:10', '19:45 +1', '17h 35m', 741, 1, 56],
  [5, 'Alaska', '21:13', '19:45 +3', '51h 32m', 620, 2],
  [7, 'Alaska, Fiji Airways', '18:24', '12:35 +2', '23h 11m', 625, 2],
  [8, 'Alaska, Air Tahiti Nui, Qantas', '21:13', '17:40 +3', '49h 27m', 729, 3],
  [9, 'Alaska, American, Qantas', '17:24', '09:00 +2', '20h 36m', 735, 1, 231],
  [10, 'Alaska, American, Qantas', '18:24', '09:00 +2', '19h 36m', 766, 1, 171],
]

const tapExtras = [
  { id: 'seat', label: 'Seat selection (from)', amountMinor: 1_600, image: 'tap-seat.png', estimated: true,
    annotation: 'Starting price shown in the seat map. This itinerary has two flight segments, with a seat choice on each.' },
  { id: 'checked-bags', label: 'Checked baggage offer', amountMinor: 5_175, image: 'tap-seat.png', estimated: true,
    annotation: 'Promotional baggage price shown by TAP. The capture does not show a price for two suitcases.' },
  { id: 'insurance', label: 'Comprehensive travel insurance', amountMinor: 4_757, image: 'tap-insurance.png', estimated: false,
    annotation: 'TAP listed this comprehensive policy at €47.57 per passenger.' },
] as const

export function capturedDemoFares(leg: number): FlightOption[] {
  if (leg !== 0 && leg !== 1) return []
  const first = leg === 0
  const [defaultOrigin, destination, departureDate] = first ? ['LHR', 'SFO', '2027-02-08'] : ['SFO', 'SYD', '2027-02-15']
  const currency = first ? 'EUR' : 'GBP'
  const annotation = 'Public one-way economy fare for one adult, including required taxes and fees. Optional charges may apply.'
  return (first ? london : sydney).map(([row, airline, departureTime, arrivalTime, duration, price, stops, layoverMinutes, origin = defaultOrigin]) => {
    const amountMinor = price * 100
    const sourceUrl = datedGoogleFlightsUrl(origin, destination, departureDate, currency)
    const fare: FlightOption = {
      id: `capture-${row}`, airline, departureTime, arrivalTime, duration, origin, destination, departureDate, stops, layoverMinutes, currency,
      sourceName: 'Google Flights', sourceAgentId: 'google', sourceUrl, capturedFare: true, agentNote: annotation,
      expenses: [{ id: 'fare', label: 'Displayed fare', kind: 'item', amountMinor, removable: false, evidenceIds: ['fare'] }],
      evidence: { fare: { sourceName: 'Google Flights', sourceUrl, annotation,
        capturedAt: first ? undefined : '2026-11-28T13:16:52Z',
        excerpt: `${airline} · ${origin} → ${destination} · ${departureTime} – ${arrivalTime} · ${formatFlightMoney(amountMinor, currency)}`,
        imageUrl: first ? '/flight-evidence/google/london-feb-8.png' : `/flight-evidence/google/sydney-${row}.webp`,
      } },
    }
    if (!first || row !== 0) return fare
    return {
      ...fare,
      expenses: [...fare.expenses, ...tapExtras.map(({ id, label, amountMinor }) => ({
        id, label, amountMinor, kind: 'add_on' as const, removable: true, evidenceIds: [id],
      }))],
      evidence: { ...fare.evidence, ...Object.fromEntries(tapExtras.map(({ id, label, amountMinor, image, annotation, estimated }) => [id, {
        sourceName: 'TAP Air Portugal', imageUrl: `/flight-evidence/${image}`, estimated, annotation,
        excerpt: `${label} · ${formatFlightMoney(amountMinor, currency)}`,
      }])) },
    }
  })
}

export function recordedProviderFares(leg: number, departureDate: string): FlightOption[] {
  return (providerRecords[leg] ?? []).map((row) => ({
    id: row.id, airline: row.airline, departureTime: row.departureTime, arrivalTime: row.arrivalTime,
    duration: row.duration, stops: row.stops, currency: row.currency, departureDate,
    origin: row.route.origin, destination: row.route.destination, routeLegs: [row.route],
    capturedFare: true, sourceAgentId: 'skiplagged', sourceName: 'Skiplagged', sourceUrl: row.sourceUrl,
    agentNote: 'Recorded standard fare from Skiplagged’s public quote feed.',
    expenses: [{ id: 'fare', label: 'Quoted fare', kind: 'item', amountMinor: row.amountMinor, removable: false, evidenceIds: ['fare'] }],
    evidence: { fare: {
      sourceName: 'Skiplagged', sourceUrl: row.sourceUrl, capturedAt: row.capturedAt,
      excerpt: `${row.airline} · ${row.route.origin} → ${row.route.destination} · ${formatFlightMoney(row.amountMinor, row.currency)}`,
      annotation: 'Recorded provider quote for this trip. The selling site sets the final price.',
    } },
  }))
}


export function addDemoLayers(recorded: FlightOption, sample: FlightOption): FlightOption {
  const addOns = sample.expenses.filter(({ removable }) => removable)
  return {
    ...recorded,
    expenses: [...recorded.expenses, ...addOns],
    evidence: {
      ...recorded.evidence,
      ...Object.fromEntries(addOns.map(({ id, label, amountMinor }) => [id, {
        estimated: true,
        excerpt: `${label} · ${formatFlightMoney(amountMinor, recorded.currency)}`,
        annotation: 'Illustrative price used in the demo.',
      }])),
    },
  }
}
