import { z } from 'zod'

const idSchema = z.string().min(1)
const timeSchema = z.iso.datetime()
const minorUnitsSchema = z.int()
const currencies = new Set(Intl.supportedValuesOf('currency'))

function uniqueIds(ids: readonly string[]) {
  return new Set(ids).size === ids.length
}

const idListSchema = z.array(idSchema).refine(uniqueIds, 'IDs must be unique')
const removeIdsSchema = idListSchema.min(1)
const sourceSchema = z.enum(['live', 'sandbox', 'replay'])
const stageSchema = z.enum([
  'observing', 'ready', 'applying', 'verifying', 'verified', 'unverified', 'failed',
])
const expenseKindSchema = z.enum([
  'item', 'tax', 'delivery', 'add_on', 'fee', 'discount', 'rounding',
])

export const expenseSchema = z.strictObject({
  id: idSchema,
  label: z.string().min(1),
  kind: expenseKindSchema,
  amountMinor: minorUnitsSchema,
  removable: z.boolean(),
  evidenceIds: idListSchema,
}).refine(
  ({ removable, amountMinor, evidenceIds }) => !removable || (amountMinor > 0 && evidenceIds.length > 0),
  { path: ['removable'], message: 'A removable expense needs a positive amount and evidence' },
)

export const evidenceSchema = z.strictObject({
  id: idSchema,
  phase: z.enum(['observe', 'verify']),
  capturedAt: timeSchema,
  excerpt: z.string().min(1),
  imagePath: z.string().regex(/^\/api\/sessions\/[\w-]+\/evidence\/[\w-]+$/).optional(),
})

const evidenceListSchema = z.array(evidenceSchema).refine(
  (entries) => uniqueIds(entries.map(({ id }) => id)),
  'Evidence IDs must be unique',
)

export const snapshotSchema = z.strictObject({
  currency: z.string().refine((currency) => currencies.has(currency), 'Unknown ISO 4217 currency'),
  totalMinor: minorUnitsSchema.nonnegative(),
  lines: z.array(expenseSchema),
  capturedAt: timeSchema,
  totalEvidenceId: idSchema,
}).refine(
  ({ lines }) => uniqueIds(lines.map(({ id }) => id)),
  { path: ['lines'], message: 'Expense IDs must be unique' },
).refine(({ lines, totalMinor }) => {
  // Validate in exact arithmetic before the UI and API calculate with numbers.
  if (!Number.isSafeInteger(totalMinor)) return false
  const zero = BigInt(0)
  let total = zero
  let charges = zero
  for (const { amountMinor } of lines) {
    if (!Number.isSafeInteger(amountMinor)) return false
    const amount = BigInt(amountMinor)
    total += amount
    if (amount > zero) charges += amount
  }
  return total === BigInt(totalMinor) && charges <= BigInt(Number.MAX_SAFE_INTEGER)
}, { path: ['totalMinor'], message: 'The itemized amounts must reconcile without overflow' })

export const applyRequestSchema = z.strictObject({
  revision: z.int().nonnegative(),
  removeIds: removeIdsSchema,
  operationId: idSchema,
})

export const createSessionRequestSchema = z.union([
  z.strictObject({ checkoutUrl: z.url({ protocol: /^https$/ }) }),
  z.strictObject({ demo: z.enum(['sandbox', 'replay']) }),
])

const sessionErrorSchema = z.strictObject({
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean(),
})

export const checkoutResultSchema = z.strictObject({
  status: z.enum(['verified', 'unverified']),
  observed: snapshotSchema.nullable(),
  verifiedSavingsMinor: minorUnitsSchema.positive().nullable(),
  reason: z.enum([
    'different_total', 'cart_changed', 'option_remains', 'currency_changed',
    'unreconciled_total', 'evidence_missing', 'provider_error',
  ]).optional(),
}).refine(({ status, observed, verifiedSavingsMinor, reason }) => (
  status === 'verified'
    ? observed !== null && verifiedSavingsMinor !== null && reason === undefined
    : verifiedSavingsMinor === null
), 'Only a verified observation can have verified savings')

export const checkoutSessionSchema = z.strictObject({
  id: idSchema,
  revision: z.int().nonnegative(),
  source: sourceSchema,
  merchant: z.string().min(1),
  stage: stageSchema,
  baseline: snapshotSchema.nullable(),
  approved: z.strictObject({ removeIds: removeIdsSchema, projectedTotalMinor: minorUnitsSchema }).nullable(),
  result: checkoutResultSchema.nullable(),
  evidence: evidenceListSchema,
  error: sessionErrorSchema.nullable(),
}).superRefine(({ id, baseline, approved, result, evidence }, context) => {
  if ((baseline && !coversSnapshot(baseline, evidence, 'observe'))
      || (result?.observed && !coversSnapshot(result.observed, evidence, 'verify'))
      || evidence.some((entry) => entry.imagePath && entry.imagePath !== `/api/sessions/${id}/evidence/${entry.id}`)) {
    context.addIssue({ code: 'custom', path: ['evidence'], message: 'Evidence must match the checkout and snapshot' })
  }
  if (approved) {
    const removals = baseline?.lines.filter(({ id, removable }) => removable && approved.removeIds.includes(id)) ?? []
    const removedMinor = removals.reduce((total, line) => total + line.amountMinor, 0)
    if (!baseline || removals.length !== approved.removeIds.length
        || approved.projectedTotalMinor !== baseline.totalMinor - removedMinor) {
      context.addIssue({ code: 'custom', path: ['approved'], message: 'The projection must remove only the approved optional expenses' })
    }
  }
  if (result?.status === 'verified') {
    const { observed, verifiedSavingsMinor } = result
    if (!baseline || !approved || !observed || observed.currency !== baseline.currency
        || observed.totalMinor !== approved.projectedTotalMinor
        || Date.parse(observed.capturedAt) <= Date.parse(baseline.capturedAt)
        || observed.lines.some(({ id }) => approved.removeIds.includes(id))
        || verifiedSavingsMinor !== baseline.totalMinor - observed.totalMinor) {
      context.addIssue({ code: 'custom', path: ['result'], message: 'Verified savings must match the approved cart change' })
    }
  }
})

const progressEventSchema = z.strictObject({
  seq: z.int().positive(),
  at: timeSchema,
  type: z.enum([
    'merchant_hint', 'cart_opened', 'summary_read', 'change_started', 'change_applied',
    'verification_started', 'verification_finished', 'run_failed',
  ]),
  message: z.string().min(1),
  evidenceIds: idListSchema.optional(),
})

export const sessionEnvelopeSchema = z.strictObject({
  session: checkoutSessionSchema,
  events: z.array(progressEventSchema),
  cursor: z.int().nonnegative(),
}).refine(({ events, cursor }) => events.every(({ seq }, i) => (
  seq > (events[i - 1]?.seq ?? 0) && seq <= cursor
)), { path: ['events'], message: 'Events must be ordered up to the cursor' })

export type Source = z.infer<typeof sourceSchema>
export type Stage = z.infer<typeof stageSchema>
export type ExpenseKind = z.infer<typeof expenseKindSchema>
export type Expense = z.infer<typeof expenseSchema>
export type Evidence = z.infer<typeof evidenceSchema>
export type Snapshot = z.infer<typeof snapshotSchema>
export type ApplyRequest = z.infer<typeof applyRequestSchema>
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>
export type SessionError = z.infer<typeof sessionErrorSchema>
export type CheckoutResult = z.infer<typeof checkoutResultSchema>
export type CheckoutSession = z.infer<typeof checkoutSessionSchema>
export type ProgressEvent = z.infer<typeof progressEventSchema>
export type SessionEnvelope = z.infer<typeof sessionEnvelopeSchema>

export type SceneView = 'stack' | 'treemap'
export type CheckoutSceneProps = {
  expenses: readonly Expense[]
  selectedId: string | null
  removeIds: readonly string[]
  view: SceneView
  canEdit: boolean
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onViewSettled: (view: SceneView) => void
}

function coversSnapshot(snapshot: Snapshot, evidence: Evidence[], phase: Evidence['phase']) {
  const ids = new Set(evidence.filter((entry) => entry.phase === phase).map(({ id }) => id))
  return ids.has(snapshot.totalEvidenceId)
    && snapshot.lines.every(({ evidenceIds }) => evidenceIds.every((id) => ids.has(id)))
}

export const runHandleSchema = z.strictObject({
  id: idSchema,
  phase: z.enum(['observe', 'apply', 'verify']),
})

const agentProgressSchema = progressEventSchema.omit({ seq: true }).extend({ key: idSchema })
const cartReadSchema = z.strictObject({
  cartKey: idSchema,
  requiredItems: z.array(z.strictObject({ itemKey: idSchema, quantity: z.int().positive() })),
  snapshot: snapshotSchema,
  evidence: evidenceListSchema,
}).refine(
  ({ requiredItems }) => uniqueIds(requiredItems.map(({ itemKey }) => itemKey)),
  { path: ['requiredItems'], message: 'Required item keys must be unique' },
)

const agentResultSchema = z.discriminatedUnion('phase', [
  z.strictObject({ phase: z.literal('observe'), cart: cartReadSchema, cartRef: idSchema, baselineRef: idSchema }),
  z.strictObject({ phase: z.literal('apply'), appliedAt: timeSchema }),
  z.strictObject({ phase: z.literal('verify'), cart: cartReadSchema }),
]).refine(
  (result) => result.phase === 'apply' || coversSnapshot(result.cart.snapshot, result.cart.evidence, result.phase),
  { path: ['cart', 'evidence'], message: 'Evidence must match the observed snapshot and phase' },
)

const progressSchema = z.array(agentProgressSchema)
export const agentUpdateSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pending'), progress: progressSchema }),
  z.strictObject({ status: z.literal('completed'), progress: progressSchema, result: agentResultSchema }),
  z.strictObject({ status: z.literal('failed'), progress: progressSchema, error: sessionErrorSchema }),
])

export type RunHandle = z.infer<typeof runHandleSchema>
export type AgentPhase = RunHandle['phase']
export type AgentProgress = z.infer<typeof agentProgressSchema>
export type CartRead = z.infer<typeof cartReadSchema>
export type AgentResult = z.infer<typeof agentResultSchema>
export type AgentUpdate = z.infer<typeof agentUpdateSchema>

export type CheckoutAgent = {
  startObserve: (input: { url: string; hints: string[] }) => Promise<RunHandle>
  startApply: (input: { cartRef: string; baselineRef: string; removeIds: string[]; operationId: string }) => Promise<RunHandle>
  startVerify: (input: { cartRef: string }) => Promise<RunHandle>
  read: (handle: RunHandle) => Promise<AgentUpdate>
}
