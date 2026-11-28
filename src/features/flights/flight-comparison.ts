import type { Expense } from '../../lib/contracts'

export function flightLayerKey({ id, kind, label }: Expense) {
  const name = label.toLowerCase()
  if (kind === 'item' || kind === 'tax' || kind === 'discount') return kind
  if (id === 'bag' || /\b(bag|bags|baggage|luggage)\b/.test(name)) {
    return /checked|hold/.test(name) ? 'checked-bag' : 'cabin-bag'
  }
  if (id === 'seat' || /\bseat\b/.test(name)) return 'seat'
  return name.trim()
}

export function flightTotal(expenses: readonly Expense[], removed: readonly string[] = []) {
  return expenses.reduce((total, expense) => removed.includes(expense.id) ? total : total + expense.amountMinor, 0)
}
