import { sessionEnvelopeSchema } from './contracts.ts'
import type { ApplyRequest, Evidence, Expense, ProgressEvent, Snapshot } from './contracts.ts'

const baselineAt = '2026-11-28T10:00:00Z'
const verifiedAt = '2026-11-28T10:00:15Z'
const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

const cover = { id: 'cover', label: 'Protection cover', kind: 'add_on', amountMinor: 1_200, removable: true } as const
const baselineLines = [
  { id: 'item-headphones', label: 'Headphones', kind: 'item', amountMinor: 10_000, removable: false },
  { id: 'tax', label: 'Tax', kind: 'tax', amountMinor: 2_000, removable: false },
  { id: 'delivery', label: 'Delivery', kind: 'delivery', amountMinor: 800, removable: false },
  cover,
] satisfies Omit<Expense, 'evidenceIds'>[]

function readCart(
  input: readonly Omit<Expense, 'evidenceIds'>[],
  phase: Evidence['phase'],
  capturedAt: string,
): { snapshot: Snapshot; evidence: Evidence[] } {
  const lines = input.map((line) => ({ ...line, evidenceIds: [`${phase}-${line.id}`] }))
  const totalMinor = lines.reduce((total, line) => total + line.amountMinor, 0)
  const totalEvidenceId = `${phase}-total`
  return {
    snapshot: { currency: 'GBP', totalMinor, lines, capturedAt, totalEvidenceId },
    evidence: [
      ...lines.map((line) => ({
        id: line.evidenceIds[0], phase, capturedAt,
        excerpt: `${line.label} ${format.format(line.amountMinor / 100)}`,
      })),
      { id: totalEvidenceId, phase, capturedAt, excerpt: `Order total ${format.format(totalMinor / 100)}` },
    ],
  }
}

const baseline = readCart(baselineLines, 'observe', baselineAt)
const events: ProgressEvent[] = [
  { seq: 1, at: '2026-11-28T09:59:58Z', type: 'cart_opened', message: 'Opened the sample cart' },
  { seq: 2, at: baselineAt, type: 'summary_read', message: 'Read the £140.00 order summary', evidenceIds: ['observe-total'] },
]

const ready = sessionEnvelopeSchema.parse({
  session: {
    id: 'demo-checkout', revision: 1, source: 'replay', merchant: 'Sample checkout', stage: 'ready',
    baseline: baseline.snapshot, approved: null, result: null, evidence: baseline.evidence, error: null,
  },
  events,
  cursor: 2,
})

const apply = { revision: ready.session.revision, removeIds: [cover.id], operationId: 'demo-remove-cover' } satisfies ApplyRequest
const projectedTotalMinor = baseline.snapshot.totalMinor - cover.amountMinor

function afterRemoval(deliveryMinor: number) {
  const observed = readCart(
    baselineLines.filter(({ id }) => id !== cover.id).map((line) => (
      line.id === 'delivery' ? { ...line, amountMinor: deliveryMinor } : line
    )),
    'verify',
    verifiedAt,
  )
  const matches = observed.snapshot.totalMinor === projectedTotalMinor
  return sessionEnvelopeSchema.parse({
    session: {
      ...ready.session,
      revision: 4,
      stage: matches ? 'verified' : 'unverified',
      approved: { removeIds: apply.removeIds, projectedTotalMinor },
      result: {
        status: matches ? 'verified' : 'unverified',
        observed: observed.snapshot,
        verifiedSavingsMinor: matches ? cover.amountMinor : null,
        ...(matches ? {} : { reason: 'different_total' }),
      },
      evidence: [...baseline.evidence, ...observed.evidence],
    },
    events: [
      ...events,
      { seq: 3, at: '2026-11-28T10:00:05Z', type: 'change_started', message: 'Removing protection cover' },
      { seq: 4, at: '2026-11-28T10:00:08Z', type: 'change_applied', message: 'Protection cover removed' },
      { seq: 5, at: '2026-11-28T10:00:09Z', type: 'verification_started', message: 'Reading the updated order summary' },
      {
        seq: 6, at: verifiedAt, type: 'verification_finished',
        message: `Observed ${format.format(observed.snapshot.totalMinor / 100)} after removal`,
        evidenceIds: ['verify-total'],
      },
    ],
    cursor: 6,
  })
}

export const checkoutFixtures = {
  ready,
  verified: afterRemoval(800),
  mismatch: afterRemoval(1_300),
  failed: sessionEnvelopeSchema.parse({
    session: {
      ...ready.session, stage: 'failed', baseline: null, evidence: [],
      error: { code: 'observation_failed', message: 'The order total could not be read.', retryable: true },
    },
    events: [events[0], { seq: 2, at: baselineAt, type: 'run_failed', message: 'Could not read the order summary' }],
    cursor: 2,
  }),
}

export const checkoutRequestFixtures = {
  apply,
  unsupportedCheckout: { checkoutUrl: 'https://unsupported.example/checkout' },
  lockedRemoval: { ...apply, removeIds: ['tax'] },
  staleRevision: { ...apply, revision: 0 },
  duplicateApply: [apply, apply],
}
