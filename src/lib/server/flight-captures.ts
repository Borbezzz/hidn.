import { formatFlightMoney, type FlightOption } from '../../features/flights/flight-data.ts'
import providerRecords from './flight-recorded-provider.json' with { type: 'json' }
import { datedGoogleFlightsUrl } from './flight-sources.ts'

type Capture = [
  row: number, airline: string, departure: string, arrival: string,
  duration: string, pounds: number, stops: number, layoverMinutes?: number,
]

const london: Capture[] = [
  [0, 'Tap Air Portugal', '06:00', '14:25', '16h 25m', 310, 1, 50],
  [1, 'United', '10:05', '13:20', '11h 15m', 403, 0],
  [2, 'United', '13:45', '16:55', '11h 10m', 403, 0],
  [3, 'British Airways', '11:45', '14:55', '11h 10m', 448, 0],
  [4, 'British Airways', '15:20', '18:45', '11h 25m', 448, 0],
  [5, 'SWISS', '09:00', '16:30', '15h 30m', 369, 1, 80],
  [6, 'Lufthansa, United', '09:30', '16:05', '14h 35m', 375, 1, 85],
  [9, 'Air Canada', '14:30', '23:01', '16h 31m', 403, 1, 255],
  [11, 'Alaska', '14:45', '21:50', '15h 5m', 416, 1, 169],
  [12, 'Virgin Atlantic', '11:50', '14:50', '11h', 734, 0],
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

export function capturedDemoFares(leg: number): FlightOption[] {
  if (leg !== 0 && leg !== 1) return []
  const first = leg === 0
  const [origin, destination, departureDate] = first ? ['LHR', 'SFO', '2027-02-08'] : ['SFO', 'SYD', '2027-02-15']
  const capturedAt = first ? '2026-11-28T13:17:49Z' : '2026-11-28T13:16:52Z'
  const sourceUrl = datedGoogleFlightsUrl(origin, destination, departureDate)
  const annotation = 'Public one-way economy fare for one adult, including required taxes and fees. Optional charges may apply.'
  return (first ? london : sydney).map(([row, airline, departureTime, arrivalTime, duration, pounds, stops, layoverMinutes]) => {
    const amountMinor = pounds * 100
    return {
      id: `capture-${row}`, airline, departureTime, arrivalTime, duration, origin, destination, departureDate, stops, layoverMinutes,
      sourceName: 'Google Flights', sourceAgentId: 'google', sourceUrl, capturedFare: true, agentNote: annotation,
      expenses: [{ id: 'fare', label: 'Displayed fare', kind: 'item', amountMinor, removable: false, evidenceIds: ['fare'] }],
      evidence: { fare: { sourceName: 'Google Flights', sourceUrl, capturedAt, annotation,
        excerpt: `${airline} · ${origin} → ${destination} · ${departureTime} – ${arrivalTime} · ${formatFlightMoney(amountMinor)}`,
        imageUrl: `/flight-evidence/google/${first ? 'london' : 'sydney'}-${row}.webp`,
      } },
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
