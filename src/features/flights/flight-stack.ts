import type { Expense } from '../../lib/contracts'
import type { FlightOption } from './flight-data'

const stackPixels = 268
const labelSpacing = 56
const faceOffset = 14

export function flightStackTotal(expenses: readonly Expense[]) {
  return expenses.reduce((total, expense) => total + Math.max(0, expense.amountMinor), 0)
}

export function flightStackScale(options: readonly FlightOption[], option: FlightOption) {
  return Math.max(1, ...options
    .filter((other) => (other.currency ?? 'GBP') === (option.currency ?? 'GBP')
      && Boolean(other.capturedFare) === Boolean(option.capturedFare))
    .map(({ expenses }) => flightStackTotal(expenses)))
}

export function flightStackFrame(layerCount: number) {
  return Math.max(stackPixels + 34, layerCount * labelSpacing + 12)
}

export function layoutFlightStack(expenses: readonly Expense[], scale: number, frame: number) {
  let bottom = 0
  let nextLabel = labelSpacing / 2
  const layers = expenses.map((expense) => {
    const height = Math.max(0, expense.amountMinor) * stackPixels / scale
    const anchor = bottom + height / 2 + faceOffset
    const callout = height < (expense.label.length > 16 ? 62 : 50) ? Math.max(nextLabel, anchor) : null
    const layer = { expense, bottom, height, anchor, callout }
    if (callout !== null) nextLabel = callout + labelSpacing
    bottom += height
    return layer
  })
  nextLabel = frame - labelSpacing / 2
  for (const layer of [...layers].reverse()) {
    if (layer.callout === null) continue
    layer.callout = Math.min(layer.callout, nextLabel)
    nextLabel = layer.callout - labelSpacing
  }
  return { layers, height: bottom }
}

export type FlightStackLayer = ReturnType<typeof layoutFlightStack>['layers'][number]
