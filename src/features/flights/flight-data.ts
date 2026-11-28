import type { Expense } from '../../lib/contracts'

export type FlightRequest = {
  origin: string
  destination: string
  departure: string
  returnDate: string
  trip: 'return' | 'one-way'
  fareClass: 'Economy' | 'Premium economy' | 'Business' | 'First'
  travellers: number
  seat: 'Any seat' | 'Window' | 'Aisle'
  baggage: 'Personal item' | 'Cabin bag' | 'Checked bag'
}

export type FlightOption = {
  id: string
  airline: string
  departureTime: string
  arrivalTime: string
  duration: string
  agentNote: string
  expenses: readonly Expense[]
}

export const sampleFlightRequest: FlightRequest = {
  origin: 'London',
  destination: 'Lisbon',
  departure: '2026-12-04',
  returnDate: '2026-12-07',
  trip: 'return',
  fareClass: 'Economy',
  travellers: 1,
  seat: 'Window',
  baggage: 'Cabin bag',
}

function flightCharges(fare: number, taxes: number, bag: number, seat: number): readonly Expense[] {
  return [
    { id: 'fare', label: 'Flight fare', kind: 'item', amountMinor: fare, removable: false, evidenceIds: ['fare'] },
    { id: 'taxes', label: 'Taxes and fees', kind: 'tax', amountMinor: taxes, removable: false, evidenceIds: ['taxes'] },
    { id: 'bag', label: 'Cabin bag', kind: 'add_on', amountMinor: bag, removable: true, evidenceIds: ['bag'] },
    { id: 'seat', label: 'Seat selection', kind: 'add_on', amountMinor: seat, removable: true, evidenceIds: ['seat'] },
  ]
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

const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function formatFlightMoney(minor: number) {
  return format.format(minor / 100)
}
