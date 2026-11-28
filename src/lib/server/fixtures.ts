// TEMPORARY fixture data matching the PRD's shared example. Replaced by src/lib/fixtures.ts.
import type { CartRead, Evidence, Expense } from './contracts'

export const BASELINE_AT = '2026-11-28T10:00:00.000Z'
export const APPLIED_AT = '2026-11-28T10:01:00.000Z'
export const VERIFIED_AT = '2026-11-28T10:02:00.000Z'

type Options = { phase: Evidence['phase']; at: string; cover?: boolean; deliveryMinor?: number }

export function cartRead({ phase, at, cover = true, deliveryMinor = 800 }: Options): CartRead {
  const evidenceId = `ev-${phase}`
  const line = (id: string, label: string, kind: Expense['kind'], amountMinor: number, removable = false): Expense =>
    ({ id, label, kind, amountMinor, removable, evidenceIds: [evidenceId] })
  const lines = [
    line('item-headphones', 'Headphones', 'item', 10000),
    line('tax', 'Tax', 'tax', 2000),
    line('delivery', 'Delivery', 'delivery', deliveryMinor),
    ...(cover ? [line('cover', 'Protection cover', 'add_on', 1200, true)] : []),
  ]
  const totalMinor = lines.reduce((sum, l) => sum + l.amountMinor, 0)
  return {
    cartKey: 'demo-cart',
    requiredItems: [{ itemKey: 'headphones', quantity: 1 }],
    snapshot: { currency: 'GBP', totalMinor, lines, capturedAt: at, totalEvidenceId: evidenceId },
    evidence: [{ id: evidenceId, phase, capturedAt: at, excerpt: `Order total £${(totalMinor / 100).toFixed(2)}` }],
  }
}
