import type { SessionEnvelope } from '../../lib/contracts.ts'

export const steps = [
  { id: 'open', label: 'Open checkout', note: 'Merchant page', x: 15, y: 50 },
  { id: 'items', label: 'Read items', note: 'Products and delivery', x: 48, y: 24 },
  { id: 'options', label: 'Find extras', note: 'Optional charges', x: 48, y: 76 },
  { id: 'total', label: 'Read total', note: 'Order summary', x: 83, y: 50 },
] as const

export type Step = (typeof steps)[number]
export type CheckoutInput = { kind: 'sample' } | { kind: 'merchant'; url: string } | { kind: 'invalid' }

export function checkoutInput(value: string): CheckoutInput {
  const link = value.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  if (!link) return /\b(?:sample|demo)\b/i.test(value) ? { kind: 'sample' } : { kind: 'invalid' }

  try {
    const url = new URL(link === value.trim() ? link : link.replace(/[),.!]+$/, ''))
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return { kind: 'merchant', url: url.href }
    }
  } catch {
    return { kind: 'invalid' }
  }
  return { kind: 'invalid' }
}

export function observedSteps(run: SessionEnvelope) {
  if (run.session.baseline) return steps.length
  return run.events.some((event) => event.type === 'cart_opened') ? 1 : 0
}

export function checkoutFrame(run: SessionEnvelope | null, step: Step) {
  const snapshot = run?.session.baseline
  const lines = snapshot?.lines.filter((line) => {
    if (step.id === 'items') return !line.removable
    if (step.id === 'options') return line.removable
    return step.id === 'total'
  }) ?? []
  const evidenceId = step.id === 'total' ? snapshot?.totalEvidenceId : lines[0]?.evidenceIds[0]
  const evidence = run?.session.evidence.find((entry) => entry.id === evidenceId)
  const event = run?.events.find((entry) => entry.type === (step.id === 'open' ? 'cart_opened' : 'summary_read'))

  return { snapshot, lines, evidence, event }
}

export function displayMoney(minor: number, currency: string) {
  const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(minor / 10 ** digits)
}
