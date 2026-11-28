// Price projection and reconciliation. Pure functions: the server, never the agent, decides "verified".
import type { CartRead, CheckoutResult, CheckoutSession, Snapshot } from './contracts'

const CURRENCIES = new Set(Intl.supportedValuesOf('currency'))
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

const isUtcDate = (value: string) => ISO_UTC.test(value) && !Number.isNaN(Date.parse(value))

/** Why a snapshot cannot be trusted, or null if it accounts for its total to the minor unit. */
export function snapshotProblem({ currency, totalMinor, lines, capturedAt }: Snapshot): string | null {
  if (!CURRENCIES.has(currency)) return 'unknown currency'
  if (!isUtcDate(capturedAt)) return 'capture date is not ISO 8601 UTC'
  if (!Number.isSafeInteger(totalMinor)) return 'total is not a safe integer'
  if (new Set(lines.map((l) => l.id)).size !== lines.length) return 'duplicate line IDs'
  let sum = 0
  for (const { amountMinor } of lines) {
    sum += amountMinor
    if (!Number.isSafeInteger(amountMinor) || !Number.isSafeInteger(sum)) return 'amount is not a safe integer'
  }
  return sum === totalMinor ? null : 'lines do not add up to the total'
}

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
    snapshot.lines.every((l) => l.evidenceIds.some((id) => usable.has(id)))
  )
}

export function verifyCheckout({ baseline, approved, fresh, appliedAt }: VerifyInput): CheckoutResult {
  const observed = fresh.snapshot
  const unverified = (reason: NonNullable<CheckoutResult['reason']>): CheckoutResult =>
    ({ status: 'unverified', observed, verifiedSavingsMinor: null, reason })

  if (snapshotProblem(observed)) return unverified('unreconciled_total')
  if (observed.currency !== baseline.snapshot.currency) return unverified('currency_changed')
  if (fresh.cartKey !== baseline.cartKey || itemsKey(fresh.requiredItems) !== itemsKey(baseline.requiredItems))
    return unverified('cart_changed')
  if (!hasFreshEvidence(fresh, appliedAt)) return unverified('evidence_missing')

  // A fresh read may re-issue IDs, so also match removed lines by kind and label.
  const removed = baseline.snapshot.lines.filter((l) => approved.removeIds.includes(l.id))
  const remains = observed.lines.some((line) =>
    removed.some((r) => r.id === line.id || (r.kind === line.kind && r.label === line.label)),
  )
  if (remains) return unverified('option_remains')
  if (observed.totalMinor !== approved.projectedTotalMinor) return unverified('different_total')

  return { status: 'verified', observed, verifiedSavingsMinor: baseline.snapshot.totalMinor - observed.totalMinor }
}
