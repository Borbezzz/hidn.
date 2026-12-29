import type { Expense } from '../../lib/contracts'
import type { FlightOption } from './flight-data'

export const maxFlightComparisonTowers = 3

export function flightLayerKey({ id, kind, label }: Expense) {
  const name = label.toLowerCase()
  if (kind === 'item' || kind === 'tax' || kind === 'discount') return kind
  if (id === 'bag' || /\b(bags?|baggage|luggage|suitcases?)\b/.test(name)) {
    return /checked|hold/.test(name) ? 'checked-bag' : 'cabin-bag'
  }
  if (id === 'seat' || /\bseat\b/.test(name)) return 'seat'
  return name.trim()
}

export function flightTotal(expenses: readonly Expense[], removed: readonly string[] = []) {
  return expenses.reduce((total, expense) => removed.includes(expense.id) ? total : total + expense.amountMinor, 0)
}

export function liveFlightPriceLabel(option: FlightOption, removed: readonly string[] = []) {
  if (removed.length && !option.checkoutPrepared) return 'Your estimate'
  if (option.startingPrice) return 'Starting price'
  if (option.checkoutPricing?.status === 'verified') return 'Airline-verified total'
  if (option.checkoutPricing?.status === 'partial') return 'Partial airline total'
  if (option.checkoutPrepared) return 'Airline checkout'
  return 'Listed fare'
}

const checkoutOrder = { verified: 0, partial: 1, unavailable: 2 }

export function rankFlightOptions(options: readonly FlightOption[], drafts: Record<string, readonly string[]> = {}) {
  return options.map((option) => ({ option, total: flightTotal(option.expenses, drafts[option.id]) }))
    .sort((left, right) => {
      const currencyOrder = (left.option.currency ?? 'GBP').localeCompare(right.option.currency ?? 'GBP')
      const priceOrder = checkoutOrder[left.option.checkoutPricing?.status ?? 'unavailable']
        - checkoutOrder[right.option.checkoutPricing?.status ?? 'unavailable']
      const incomplete = Number(Boolean(left.option.startingPrice)) - Number(Boolean(right.option.startingPrice))
      return currencyOrder || incomplete || priceOrder || left.total - right.total
    })
}

export function toggleComparedFare(current: readonly string[], id: string) {
  if (current.includes(id)) return current.filter((existing) => existing !== id)
  return current.length < maxFlightComparisonTowers ? [...current, id] : current
}
