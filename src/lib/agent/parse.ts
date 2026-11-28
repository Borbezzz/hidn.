import { createHash } from 'node:crypto'
import { z } from 'zod'
import { evidenceSchema, snapshotSchema } from '../contracts.ts'
import type { CartRead, Evidence, Expense } from '../contracts.ts'
import {
  evidenceSlug, isSupportedCurrency, normalizeKind, parseMoneyToMinor, redactExcerpt,
} from './money.ts'

const rawLineSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.string().min(1),
  amount: z.union([z.string().min(1), z.number()]),
  removable: z.boolean(),
  evidence: z.string().optional(),
})

export const rawCartAnswerSchema = z.object({
  turn: z.string().min(1),
  cartKey: z.string().min(1),
  currency: z.string().min(1),
  total: z.union([z.string().min(1), z.number()]),
  lines: z.array(rawLineSchema).min(1),
  totalEvidence: z.string().optional(),
  requiredItems: z.array(z.object({
    itemKey: z.string().min(1),
    quantity: z.int().positive(),
  })).optional(),
  pageUrl: z.string().optional(),
})

export type RawCartAnswer = z.infer<typeof rawCartAnswerSchema>

export type ParsedCart =
  | { ok: true; cart: CartRead }
  | { ok: false; message: string }

/**
 * Turns the agent's displayed values into the shared CartRead contract.
 * The adapter, not the model, decides minor units, IDs, evidence, and reconciliation.
 */
export function cartReadFromAnswer(
  answer: unknown,
  phase: Evidence['phase'],
  capturedAt: string,
): ParsedCart {
  const parsed = rawCartAnswerSchema.safeParse(answer)
  if (!parsed.success) return { ok: false, message: 'The browser agent returned an unreadable order summary.' }
  const raw = parsed.data

  const currency = raw.currency.trim().toUpperCase()
  if (!isSupportedCurrency(currency)) return { ok: false, message: `Unknown currency "${raw.currency}".` }

  const totalMinor = parseMoneyToMinor(raw.total, currency)
  if (totalMinor === null || totalMinor < 0) return { ok: false, message: 'The order total could not be read.' }

  const seen = new Set<string>()
  const evidence: Evidence[] = []
  const lines: Expense[] = []

  for (const [index, line] of raw.lines.entries()) {
    const kind = normalizeKind(line.kind)
    if (!kind) return { ok: false, message: `Unknown expense kind "${line.kind}".` }
    let amountMinor = parseMoneyToMinor(line.amount, currency)
    if (amountMinor === null) return { ok: false, message: `The amount for "${line.label}" could not be read.` }
    // A merchant may show a discount as a positive amount; the contract uses signed amounts.
    if (kind === 'discount' && amountMinor > 0) amountMinor = -amountMinor

    let id = line.id.trim()
    if (seen.has(id)) id = `${id}-${index + 1}`
    seen.add(id)

    const evidenceId = `${phase}-line-${evidenceSlug(id)}-${index + 1}`
    const excerpt = redactExcerpt(line.evidence || `${line.label} ${line.amount}`)
    evidence.push({ id: evidenceId, phase, capturedAt, excerpt })
    lines.push({
      id,
      label: line.label.trim(),
      kind,
      amountMinor,
      removable: line.removable && amountMinor > 0,
      evidenceIds: [evidenceId],
    })
  }

  const totalEvidenceId = `${phase}-total`
  evidence.push({
    id: totalEvidenceId,
    phase,
    capturedAt,
    excerpt: redactExcerpt(raw.totalEvidence || `Order total ${raw.total}`),
  })

  const requiredItems = raw.requiredItems?.length
    ? raw.requiredItems.map(({ itemKey, quantity }) => ({ itemKey: itemKey.trim(), quantity }))
    : lines.filter(({ kind }) => kind === 'item').map(({ id }) => ({ itemKey: id, quantity: 1 }))
  if (new Set(requiredItems.map(({ itemKey }) => itemKey)).size !== requiredItems.length) {
    return { ok: false, message: 'The required item list contains duplicate keys.' }
  }

  const snapshot = {
    currency,
    totalMinor,
    lines,
    capturedAt,
    totalEvidenceId,
  }

  const checked = snapshotSchema.safeParse(snapshot)
  if (!checked.success) {
    return { ok: false, message: 'The itemized amounts do not reconcile with the displayed total.' }
  }
  for (const entry of evidence) {
    if (!evidenceSchema.safeParse(entry).success) return { ok: false, message: 'The captured evidence is not usable.' }
  }

  return {
    ok: true,
    cart: { cartKey: raw.cartKey.trim(), requiredItems, snapshot, evidence },
  }
}

const cartRefSchema = z.object({
  v: z.literal(1),
  cartKey: z.string().min(1),
  verifyUrl: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  answerHash: z.string().min(1).optional(),
  removable: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    amountMinor: z.int(),
  })).optional(),
})

export type CartRefPayload = z.infer<typeof cartRefSchema>

export function encodeCartRef(payload: Omit<CartRefPayload, 'v'>): string {
  return `cartref.${Buffer.from(JSON.stringify({ v: 1, ...payload })).toString('base64url')}`
}

export function decodeCartRef(value: string): CartRefPayload | null {
  if (!value.startsWith('cartref.')) return null
  try {
    const parsed = cartRefSchema.safeParse(JSON.parse(Buffer.from(value.slice('cartref.'.length), 'base64url').toString('utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const handleSchema = z.discriminatedUnion('phase', [
  z.object({
    v: z.literal(1), phase: z.literal('observe'), sessionId: z.string().min(1), startedAt: z.string().min(1),
    turn: z.string().min(1),
  }),
  z.object({
    v: z.literal(1), phase: z.literal('apply'), sessionId: z.string().min(1), cartRef: z.string().min(1),
    baselineRef: z.string().min(1), removeIds: z.array(z.string().min(1)).min(1), startedAt: z.string().min(1),
    turn: z.string().min(1), previousAnswerHash: z.string().min(1).optional(),
    removeLabels: z.array(z.string().min(1)).optional(),
  }),
  z.object({
    v: z.literal(1), phase: z.literal('verify'), sessionId: z.string().min(1), cartRef: z.string().min(1),
    startedAt: z.string().min(1), turn: z.string().min(1),
  }),
])

export type HHandleState = z.infer<typeof handleSchema>

export type HHandleInput =
  | { phase: 'observe'; sessionId: string; startedAt: string; turn: string }
  | {
      phase: 'apply'; sessionId: string; cartRef: string; baselineRef: string; removeIds: string[]
      startedAt: string; turn: string; previousAnswerHash?: string; removeLabels?: string[]
    }
  | { phase: 'verify'; sessionId: string; cartRef: string; startedAt: string; turn: string }

export function encodeHandle(state: HHandleInput): string {
  return `h.${Buffer.from(JSON.stringify({ v: 1, ...state })).toString('base64url')}`
}

export function decodeHandle(id: string): HHandleState | null {
  if (!id.startsWith('h.')) return null
  try {
    const parsed = handleSchema.safeParse(JSON.parse(Buffer.from(id.slice(2), 'base64url').toString('utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function baselineRefFor(cart: {
  cartKey: string
  snapshot: Pick<CartRead['snapshot'], 'currency' | 'totalMinor'> & {
    lines: readonly Pick<CartRead['snapshot']['lines'][number], 'id' | 'label' | 'kind' | 'amountMinor'>[]
  }
}): string {
  const canonical = {
    cartKey: cart.cartKey,
    currency: cart.snapshot.currency,
    totalMinor: cart.snapshot.totalMinor,
    lines: [...cart.snapshot.lines]
      .map(({ id, label, kind, amountMinor }) => [id, label, kind, amountMinor])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  }
  return `baseline.${createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 32)}`
}
