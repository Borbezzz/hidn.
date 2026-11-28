import type { Expense } from '../../lib/contracts'
import type { FlightOption } from './flight-data'

const stackPixels = 268
const labelSpacing = 56
const faceOffset = { left: 7, right: 11 }
export const flightStackDepth = faceOffset.left + faceOffset.right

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
  return Math.max(stackPixels + flightStackDepth + 24, Math.ceil(layerCount / 2) * labelSpacing + 12)
}

export function layoutFlightStack(expenses: readonly Expense[], scale: number, frame: number, removed: readonly string[] = []) {
  let bottom = 0
  let thinCount = 0
  const nextLabel = { left: labelSpacing / 2, right: labelSpacing / 2 }
  const layers = expenses.flatMap((expense) => {
    const height = Math.max(0, expense.amountMinor) * stackPixels / scale
    const hasCallout = height < (expense.label.length > 16 ? 84 : 56)
    const side = thinCount % 2 ? 'left' : 'right'
    if (hasCallout) thinCount++
    if (removed.includes(expense.id)) return []
    const anchor = bottom + height / 2 + faceOffset[side]
    const callout: { side: 'left' | 'right'; anchor: number; position: number } | null = hasCallout
      ? { side, anchor, position: Math.max(nextLabel[side], anchor) } : null
    if (callout) nextLabel[side] = callout.position + labelSpacing
    const layer = { expense, bottom, height, callout }
    bottom += height
    return [layer]
  })
  nextLabel.left = nextLabel.right = frame - labelSpacing / 2
  for (let index = layers.length - 1; index >= 0; index--) {
    const { callout } = layers[index]
    if (!callout) continue
    callout.position = Math.min(callout.position, nextLabel[callout.side])
    nextLabel[callout.side] = callout.position - labelSpacing
  }
  return { layers, height: bottom }
}

export type FlightStackLayer = ReturnType<typeof layoutFlightStack>['layers'][number]
