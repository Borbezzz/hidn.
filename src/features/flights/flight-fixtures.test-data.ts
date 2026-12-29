// Test data for price layout, ranking and route-map geometry. Never imported by the app.
import { emptyFlightRequest } from './flight-request.ts'
import type { Expense } from '../../lib/contracts.ts'
import type { FlightItinerary, FlightOption, FlightRequest } from './flight-data.ts'

const sampleOutbound: FlightRequest = {
  ...emptyFlightRequest, trip: 'one-way', origin: 'London', destination: 'San Francisco', departure: '2027-02-08',
}

export const sampleFlightItinerary: FlightItinerary = {
  prompt: '',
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

function offer(id: string, expenses: readonly Expense[]): FlightOption {
  return { id, airline: id, departureTime: '07:15', arrivalTime: '10:05', duration: '2h 50m', agentNote: '', expenses }
}

export const flightOptions = [
  offer('aster', flightCharges(6_500, 2_400, 2_800, 1_200)),
  offer('daylight', flightCharges(7_900, 2_100, 1_200, 800)),
  offer('northline', flightCharges(9_000, 2_300, 800, 500)),
]

export const sampleFlightOptions = [
  [
    offer('a', flightCharges(31_500, 12_400, 2_800, 1_200, { checkedBags: 14_000, bike: 9_500, insurance: 3_600 })),
    offer('b', flightCharges(32_000, 11_100, 1_200, 800, { checkedBags: 16_000, bike: 5_500, insurance: 2_300 })),
    offer('c', flightCharges(34_600, 12_300, 800, 500, { checkedBags: 11_000, bike: 8_000, insurance: 2_900 })),
  ],
  [
    offer('d', flightCharges(43_000, 9_600, 2_800, 1_200, { checkedBags: 15_000, bike: 10_500, insurance: 4_200 })),
    offer('e', flightCharges(43_500, 8_300, 1_200, 800, { checkedBags: 17_000, bike: 6_500, insurance: 2_600 })),
    offer('f', flightCharges(46_000, 8_100, 800, 500, { checkedBags: 13_000, bike: 9_200, insurance: 3_400 })),
  ],
]
