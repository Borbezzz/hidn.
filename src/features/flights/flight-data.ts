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
  separateTickets?: boolean
  startingPrice?: boolean
  inbound?: { departureTime: string; arrivalTime: string; arrivalDayOffset: number; duration: string }
  arrivalDayOffset?: number
  checkoutOffer?: string
  checkoutPrepared?: boolean
  checkoutPricing?: { status: 'verified' | 'partial' | 'unavailable'; note: string }
  stops?: number
  routeLegs?: readonly { origin: string; destination: string; stops?: number }[]
  layoverMinutes?: number
  evidence?: Record<string, FlightChargeEvidence>
}

const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function formatFlightMoney(minor: number, currency = 'GBP') {
  const money = currency === 'GBP' ? format : new Intl.NumberFormat('en-GB', { style: 'currency', currency })
  return money.format(minor / 10 ** (money.resolvedOptions().maximumFractionDigits ?? 2))
}

export function flightChargeTone(expense: Expense) {
  if (!expense.removable) return 'required'
  return expense.id === 'seat' || /insurance|protection|priority|meal/i.test(expense.label) ? 'extra' : 'addon'
}
