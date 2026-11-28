// Price projection and reconciliation. Pure functions: the server, never the agent, decides "verified".
import { snapshotSchema } from '../contracts.ts'
import type { CartRead, CheckoutResult, CheckoutSession, Snapshot } from '../contracts.ts'

const isUtcDate = (value: string) => !Number.isNaN(Date.parse(value))

export type Projection = { ok: true; projectedTotalMinor: number } | { ok: false; message: string }

export function projectTotal(baseline: Snapshot, removeIds: string[]): Projection {
  if (removeIds.length === 0) return { ok: false, message: 'Choose at least one optional expense.' }
  if (new Set(removeIds).size !== removeIds.length) return { ok: false, message: 'An expense was listed twice.' }
  let projectedTotalMinor = baseline.totalMinor
  for (const id of removeIds) {
    const line = baseline.lines.find((l) => l.id === id)
    if (!line?.removable || line.amountMinor <= 0) return { ok: false, message: `Expense "${id}" cannot be removed.` }
    projectedTotalMinor -= line.amountMinor
  }
  return { ok: true, projectedTotalMinor }
}

type VerifyInput = {
  baseline: CartRead
  approved: NonNullable<CheckoutSession['approved']>
  fresh: CartRead
  appliedAt: string
}

const itemsKey = (items: CartRead['requiredItems']) =>
  JSON.stringify(items.map((i) => [i.itemKey, i.quantity]).sort())

function hasFreshEvidence({ snapshot, evidence }: CartRead, appliedAt: string): boolean {
  const after = (date: string) => isUtcDate(date) && Date.parse(date) >= Date.parse(appliedAt)
  const usable = new Set(
    evidence.filter((e) => e.phase === 'verify' && after(e.capturedAt)).map((e) => e.id),
  )
  return (
    after(snapshot.capturedAt) &&
    usable.has(snapshot.totalEvidenceId) &&
    snapshot.lines.every((l) => l.evidenceIds.length > 0 && l.evidenceIds.every((id) => usable.has(id)))
  )
}

export function verifyCheckout({ baseline, approved, fresh, appliedAt }: VerifyInput): CheckoutResult {
  const observed = fresh.snapshot
  // The shared contract only allows `observed` amounts that reconcile and carry fresh evidence.
  let shown: Snapshot | null = null
  const unverified = (reason: NonNullable<CheckoutResult['reason']>): CheckoutResult =>
    ({ status: 'unverified', observed: shown, verifiedSavingsMinor: null, reason })

  if (!snapshotSchema.safeParse(observed).success) return unverified('unreconciled_total')
  if (hasFreshEvidence(fresh, appliedAt)) shown = observed
  if (observed.currency !== baseline.snapshot.currency) return unverified('currency_changed')
  if (fresh.cartKey !== baseline.cartKey || itemsKey(fresh.requiredItems) !== itemsKey(baseline.requiredItems))
    return unverified('cart_changed')
  if (!shown) return unverified('evidence_missing')

  // A fresh read may re-issue IDs, so also match removed lines by kind and label.
  const removed = baseline.snapshot.lines.filter((l) => approved.removeIds.includes(l.id))
  const remains = observed.lines.some((line) =>
    removed.some((r) => r.id === line.id || (r.kind === line.kind && r.label === line.label)),
  )
  if (remains) return unverified('option_remains')
  if (observed.totalMinor !== approved.projectedTotalMinor) return unverified('different_total')

  return { status: 'verified', observed, verifiedSavingsMinor: baseline.snapshot.totalMinor - observed.totalMinor }
}
