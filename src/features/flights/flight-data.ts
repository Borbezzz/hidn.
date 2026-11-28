import type { Expense } from '../../lib/contracts'

export const maxFlightFlexDays = 30
export const flightDeparturePeriods = ['Overnight', 'Morning', 'Afternoon', 'Evening'] as const

export type FlightRequest = {
  origin: string
  destination: string
  departure: string
  returnDate: string
  trip: 'return' | 'one-way'
  flexDays?: number
  departurePeriod?: typeof flightDeparturePeriods[number]
  fareClass: 'Economy' | 'Premium economy' | 'Business' | 'First'
  travellers: number
  seat: 'Any seat' | 'Window' | 'Aisle'
  baggage: 'Personal item' | 'Cabin bag' | 'Checked bag'
  extras?: { checkedBags?: number; bike?: boolean; stroller?: boolean; insurance?: boolean }
  maxStops?: 'any' | '0' | '1'
  maxLayoverHours?: number
  timeValuePerHour?: number
  flightUrl?: string
}

export type FlightItinerary = { prompt: string; requests: FlightRequest[] }

export type FlightChargeEvidence = {
  sourceUrl?: string
  sourceName?: string
  excerpt: string
  capturedAt?: string
  imageUrl?: string
  annotation?: string
  illustrative?: boolean
}

export type FlightCheckoutUpdate = {
  token: string
  expenses: Expense[]
  evidence: Record<string, FlightChargeEvidence>
  currency: string
  link?: string
  note: string
  missing: string[]
}

export type FlightOption = {
  id: string
  airline: string
  departureTime: string
  arrivalTime: string
  duration: string
  origin?: string
  destination?: string
  departureDate?: string
  returnDate?: string
  agentNote: string
  expenses: readonly Expense[]
  currency?: string
  sourceUrl?: string
  sourceName?: string
  sourceAgentId?: string
  capturedFare?: boolean
  checkoutOffer?: string
  checkoutPrepared?: boolean
  checkoutPricing?: { status: 'verified' | 'partial' | 'unavailable'; note: string }
  stops?: number
  routeLegs?: readonly { origin: string; destination: string; stops?: number }[]
  layoverMinutes?: number
  evidence?: Record<string, FlightChargeEvidence>
}

const sampleOutbound: FlightRequest = {
  origin: 'London',
  destination: 'San Francisco',
  departure: '2027-02-08',
  returnDate: '',
  trip: 'one-way',
  fareClass: 'Economy',
  travellers: 1,
  seat: 'Window',
  baggage: 'Cabin bag',
  extras: { checkedBags: 2, bike: true, insurance: true },
}

export const sampleFlightItinerary: FlightItinerary = {
  prompt: 'One-way London to San Francisco on 8 February 2027, then San Francisco to Sydney on 15 February 2027. Economy with two large checked suitcases, one cabin bag, a window seat, bike check-in and travel insurance on both flights.',
  requests: [sampleOutbound, { ...sampleOutbound, origin: 'San Francisco', destination: 'Sydney', departure: '2027-02-15' }],
}

function flightCharges(fare: number, taxes: number, bag: number, seat: number,
  extras?: { checkedBags: number; bike: number; insurance: number }): readonly Expense[] {
  const charges: Expense[] = [
    { id: 'fare', label: 'Flight fare', kind: 'item', amountMinor: fare, removable: false, evidenceIds: ['fare'] },
    { id: 'taxes', label: 'Taxes and fees', kind: 'tax', amountMinor: taxes, removable: false, evidenceIds: ['taxes'] },
    { id: 'bag', label: 'Cabin bag', kind: 'add_on', amountMinor: bag, removable: true, evidenceIds: ['bag'] },
    { id: 'seat', label: 'Seat selection', kind: 'add_on', amountMinor: seat, removable: true, evidenceIds: ['seat'] },
  ]
  if (extras) {
    charges.push(
      { id: 'checked-bags', label: '2 large checked suitcases', kind: 'add_on', amountMinor: extras.checkedBags, removable: true, evidenceIds: ['checked-bags'] },
      { id: 'bike', label: 'Bike check-in', kind: 'add_on', amountMinor: extras.bike, removable: true, evidenceIds: ['bike'] },
      { id: 'insurance', label: 'Travel insurance', kind: 'add_on', amountMinor: extras.insurance, removable: true, evidenceIds: ['insurance'] },
    )
  }
  return charges
}

export const flightOptions: readonly FlightOption[] = [
  {
    id: 'aster', airline: 'Aster Air', departureTime: '07:15', arrivalTime: '10:05', duration: '2h 50m',
    agentNote: 'The lowest base fare adds £40 for a cabin bag and seat selection.',
    expenses: flightCharges(6_500, 2_400, 2_800, 1_200),
  },
  {
    id: 'daylight', airline: 'Daylight', departureTime: '11:40', arrivalTime: '14:30', duration: '2h 50m',
    agentNote: 'Lowest sample price with both a cabin bag and seat selection.',
    expenses: flightCharges(7_900, 2_100, 1_200, 800),
  },
  {
    id: 'northline', airline: 'Northline', departureTime: '18:10', arrivalTime: '21:05', duration: '2h 55m',
    agentNote: 'The cabin bag and seat selection together add £13.',
    expenses: flightCharges(9_000, 2_300, 800, 500),
  },
]

export const sampleFlightOptions: readonly (readonly FlightOption[])[] = [
  [
    { ...flightOptions[0], departureTime: '10:15', arrivalTime: '13:25', duration: '11h 10m',
      agentNote: 'Lowest base fare. Bike check-in adds £95.',
      expenses: flightCharges(31_500, 12_400, 2_800, 1_200, { checkedBags: 14_000, bike: 9_500, insurance: 3_600 }) },
    { ...flightOptions[1], departureTime: '11:40', arrivalTime: '14:30', duration: '10h 50m',
      agentNote: 'Lowest total with all requested extras.',
      expenses: flightCharges(32_000, 11_100, 1_200, 800, { checkedBags: 16_000, bike: 5_500, insurance: 2_300 }) },
    { ...flightOptions[2], departureTime: '14:10', arrivalTime: '17:40', duration: '11h 30m',
      agentNote: 'Lowest price for the two checked suitcases at £110.',
      expenses: flightCharges(34_600, 12_300, 800, 500, { checkedBags: 11_000, bike: 8_000, insurance: 2_900 }) },
  ],
  [
    { ...flightOptions[0], departureTime: '22:55', arrivalTime: '09:00 +2', duration: '15h 05m',
      agentNote: 'Lowest base fare. Bike check-in adds £105.',
      expenses: flightCharges(43_000, 9_600, 2_800, 1_200, { checkedBags: 15_000, bike: 10_500, insurance: 4_200 }) },
    { ...flightOptions[1], departureTime: '21:40', arrivalTime: '08:00 +2', duration: '15h 20m',
      agentNote: 'Lowest total with all requested extras.',
      expenses: flightCharges(43_500, 8_300, 1_200, 800, { checkedBags: 17_000, bike: 6_500, insurance: 2_600 }) },
    { ...flightOptions[2], departureTime: '23:20', arrivalTime: '09:30 +2', duration: '15h 10m',
      agentNote: 'Lowest price for the two checked suitcases at £130.',
      expenses: flightCharges(46_000, 8_100, 800, 500, { checkedBags: 13_000, bike: 9_200, insurance: 3_400 }) },
  ],
]

const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function formatFlightMoney(minor: number, currency = 'GBP') {
  const money = currency === 'GBP' ? format : new Intl.NumberFormat('en-GB', { style: 'currency', currency })
  return money.format(minor / 10 ** (money.resolvedOptions().maximumFractionDigits ?? 2))
}

export function flightChargeTone(expense: Expense) {
  if (!expense.removable) return 'required'
  return expense.id === 'seat' || /insurance|protection|priority|meal/i.test(expense.label) ? 'extra' : 'addon'
}
