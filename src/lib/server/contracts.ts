// TEMPORARY stand-in for src/lib/contracts.ts (owned by the shared starter).
// Copied from PRD.md. Delete and re-point imports once the starter lands.

export type Source = 'live' | 'sandbox' | 'replay'
export type Stage = 'observing' | 'ready' | 'applying' | 'verifying' | 'verified'
  | 'unverified' | 'failed'
export type ExpenseKind = 'item' | 'tax' | 'delivery' | 'add_on' | 'fee'
  | 'discount' | 'rounding'

export type Expense = {
  id: string
  label: string
  kind: ExpenseKind
  amountMinor: number
  removable: boolean
  evidenceIds: string[]
}

export type Evidence = {
  id: string
  phase: 'observe' | 'verify'
  capturedAt: string
  excerpt: string
  imagePath?: string
}

export type Snapshot = {
  currency: string
  totalMinor: number
  lines: Expense[]
  capturedAt: string
  totalEvidenceId: string
}

export type ApplyRequest = { revision: number; removeIds: string[]; operationId: string }
export type SessionError = { code: string; message: string; retryable: boolean }
export type CheckoutResult = {
  status: 'verified' | 'unverified'
  observed: Snapshot | null
  verifiedSavingsMinor: number | null
  reason?: 'different_total' | 'cart_changed' | 'option_remains'
    | 'currency_changed' | 'unreconciled_total' | 'evidence_missing' | 'provider_error'
}

export type CheckoutSession = {
  id: string
  revision: number
  source: Source
  merchant: string
  stage: Stage
  baseline: Snapshot | null
  approved: { removeIds: string[]; projectedTotalMinor: number } | null
  result: CheckoutResult | null
  evidence: Evidence[]
  error: SessionError | null
}

export type ProgressEvent = {
  seq: number
  at: string
  type: 'cart_opened' | 'summary_read' | 'change_started' | 'change_applied'
    | 'verification_started' | 'verification_finished' | 'run_failed'
  message: string
  evidenceIds?: string[]
}

export type SessionEnvelope = {
  session: CheckoutSession
  events: ProgressEvent[]
  cursor: number
}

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

export type AgentPhase = 'observe' | 'apply' | 'verify'
export type RunHandle = { id: string; phase: AgentPhase }
export type AgentProgress = Omit<ProgressEvent, 'seq'> & { key: string }
export type CartRead = {
  cartKey: string
  requiredItems: { itemKey: string; quantity: number }[]
  snapshot: Snapshot
  evidence: Evidence[]
}
export type AgentResult =
  | { phase: 'observe'; cart: CartRead; cartRef: string; baselineRef: string }
  | { phase: 'apply'; appliedAt: string }
  | { phase: 'verify'; cart: CartRead }
export type AgentUpdate = { progress: AgentProgress[] } & (
  | { status: 'pending' }
  | { status: 'completed'; result: AgentResult }
  | { status: 'failed'; error: SessionError }
)

export type CheckoutAgent = {
  startObserve: (input: { url: string; hints: string[] }) => Promise<RunHandle>
  startApply: (input: { cartRef: string; baselineRef: string; removeIds: string[]; operationId: string }) => Promise<RunHandle>
  startVerify: (input: { cartRef: string }) => Promise<RunHandle>
  read: (handle: RunHandle) => Promise<AgentUpdate>
}

